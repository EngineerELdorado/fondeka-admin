const rawBase = process.env.NEXT_PUBLIC_ADMIN_API_BASE || '';
const normalizedBase = rawBase.replace(/\/+$/, '');
const ADMIN_API = normalizedBase.endsWith('/admin-api')
  ? normalizedBase
  : `${normalizedBase}/admin-api`;

let authToken = null;
let forbiddenLogoutTriggered = false;
const FORBIDDEN_LOGOUT_EVENT = 'fondeka:auth-forbidden';

const toUrl = (path) => `${path}`.replace(/(?<!:)\/{2,}/g, '/');

const normalizePath = (path) => {
  const withLeadingSlash = path.startsWith('/') ? path : `/${path}`;
  if (withLeadingSlash.startsWith('/admin-api')) {
    const trimmed = withLeadingSlash.replace(/^\/admin-api/, '');
    return trimmed || '/';
  }
  return withLeadingSlash;
};

const withQuery = (base, query) => {
  if (!query) return base;
  if (query instanceof URLSearchParams) return `${base}?${query.toString()}`;
  return `${base}?${new URLSearchParams(query).toString()}`;
};

const toBody = (payload) => {
  if (payload === undefined || payload === null) return undefined;
  return typeof payload === 'string' ? payload : JSON.stringify(payload);
};

const retryAfter = value => {
  if (!value) return null;
  const seconds = Number(value);
  return Number.isFinite(seconds) ? Math.max(0, seconds) : Math.max(0, (Date.parse(value) - Date.now()) / 1000) || null;
};

async function request(path, init, { logoutOnForbidden = true, parseJson = null, responseType = null } = {}) {
  const target = path.startsWith('http') ? path : `${ADMIN_API}${path}`;
  const isFormData = typeof FormData !== 'undefined' && init?.body instanceof FormData;
  const res = await fetch(toUrl(target), {
    ...init,
    headers: {
      ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
      'ngrok-skip-browser-warning': '69420',
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      ...(init?.headers || {})
    },
    cache: 'no-store'
  });

  if (res.status === 403 && logoutOnForbidden && typeof window !== 'undefined' && !forbiddenLogoutTriggered) {
    forbiddenLogoutTriggered = true;
    window.dispatchEvent(new CustomEvent(FORBIDDEN_LOGOUT_EVENT));
  }

  if (!res.ok) {
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      let data = null;
      try {
        data = await res.json();
      } catch (_parseErr) {
        data = null;
      }
      const message = data?.message || data?.error || data?.detail;
      const err = new Error(message ? String(message) : `Request failed with status ${res.status}`);
      err.status = res.status;
      err.data = data;
      err.retryAfterSeconds = retryAfter(res.headers.get('retry-after'));
      throw err;
    }

    const text = await res.text().catch(() => '');
    const err = new Error(text || `Request failed with status ${res.status}`);
    err.status = res.status;
    err.retryAfterSeconds = retryAfter(res.headers.get('retry-after'));
    throw err;
  }

  if (res.status === 204) {
    return null;
  }

  if (responseType === 'response') return res;
  if (responseType === 'blob') return res.blob();

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    return parseJson ? parseJson(await res.text(), res) : res.json();
  }
  return res.text();
}

const requestWithTimeout = async (path, init, timeoutMs = 60000) => {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await request(path, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeoutId);
  }
};

const deploymentRequest = async (path, init, accepted = false) => {
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await request('/deployments' + path, { ...init, signal: controller.signal }, { logoutOnForbidden: false, ...(accepted ? { responseType: 'response' } : path.includes('/events') ? { parseJson: source => parseDecimalJson(source, new Set(['seq'])) } : {}) });
    if (!accepted) return response;
    if (response.status !== 202) throw Object.assign(new Error(), { code: 'unconfirmed' });
    return response.json();
  } finally { clearTimeout(timer); }
};
const deployments = {
  status: () => deploymentRequest('/status'),
  list: query => deploymentRequest(withQuery('', query)),
  get: id => deploymentRequest(`/${encodeURIComponent(id)}`),
  events: (id, after = '0') => deploymentRequest(`/${encodeURIComponent(id)}/events?after=${encodeURIComponent(after)}`),
  trigger: (id, reason) => deploymentRequest('', { method: 'POST', headers: { 'Idempotency-Key': id }, body: toBody({ reason }) }, true)
};

const call = (method, path, { query, body, headers } = {}) => {
  const normalized = normalizePath(path);
  const target = withQuery(normalized, query);
  return request(target, {
    method,
    ...(body !== undefined ? { body: toBody(body) } : {}),
    headers
  });
};

const crud = (resource, options) => ({
  list: (query) => request(withQuery(`/${resource}`, query), undefined, options),
  get: (id) => request(`/${resource}/${id}`, undefined, options),
  create: (payload) => request(`/${resource}`, { method: 'POST', body: toBody(payload) }, options),
  update: (id, payload) => request(`/${resource}/${id}`, { method: 'PUT', body: toBody(payload) }, options),
  remove: (id) => request(`/${resource}/${id}`, { method: 'DELETE' }, options)
});

// Selectors need the complete catalog. Keep list() paginated for directory tables.
const pendingCatalogPages = new Map();
const allCatalogPages = (resource, query, options) => {
  const params = new URLSearchParams(query);
  params.delete('page'); params.delete('size');
  const key = `${authToken || ''}:${resource}?${params}:${options?.parseJson?.name || 'json'}`;
  if (pendingCatalogPages.has(key)) return pendingCatalogPages.get(key);
  const token = authToken;
  const pending = (async () => {
    const rows = [], ids = new Set();
    for (let page = 0; ; page += 1) {
      if (authToken !== token) throw new Error('The session changed. Refresh the available options.');
      params.set('page', String(page)); params.set('size', '200');
      const response = await request(withQuery(`/${resource}`, params), undefined, options);
      if (authToken !== token) throw new Error('The session changed. Refresh the available options.');
      const items = Array.isArray(response) ? response : response?.content;
      if (!Array.isArray(items)) throw new Error('Unable to read the available options. Please refresh.');
      let added = 0;
      for (const item of items) {
        const id = item.id == null ? JSON.stringify(item) : String(item.id);
        if (!ids.has(id)) { ids.add(id); rows.push(item); added += 1; }
      }
      const metadata = response.page || response;
      if (Array.isArray(response) || !items.length || metadata.last === true
        || (Number.isInteger(metadata.totalPages) && page + 1 >= metadata.totalPages)
        || (Number.isFinite(metadata.totalElements) && rows.length >= metadata.totalElements)
        || (metadata.totalPages == null && metadata.last == null && items.length < (metadata.size || 200))) break;
      if (page > 0 && !added) throw new Error('The catalog could not be fully loaded. Please refresh.');
    }
    return rows;
  })();
  pendingCatalogPages.set(key, pending);
  pending.finally(() => { if (pendingCatalogPages.get(key) === pending) pendingCatalogPages.delete(key); }).catch(() => {});
  return pending;
};
const catalogCrud = (resource, entityResource) => ({
  ...crud(resource),
  options: async (query) => {
    const token = authToken;
    const [rows, countries, entities] = await Promise.all([
      allCatalogPages(resource, query),
      allCatalogPages('countries').catch(() => []),
      entityResource ? allCatalogPages(entityResource) : Promise.resolve([])
    ]);
    if (authToken !== token) throw new Error('The session changed. Refresh the available options.');
    const byId = new Map(entities.map((entity) => [String(entity.id), entity]));
    return rows.map((row) => {
      const entity = entityResource ? byId.get(String(row.paymentMethodId ?? row.billProductId)) : row;
      const source = entity || row;
      const ids = [source.countryId, source.paymentMethodCountryId, ...(source.countryIds || []), ...(source.countries || []).map((country) => country.id)].filter((id) => id != null).map(String);
      const codes = [source.countryCode, source.paymentMethodCountryCode, ...(source.countryCodes || [])].filter(Boolean).map((code) => String(code).toUpperCase());
      return { ...row, ...(entityResource && entity ? { __catalogEntity: entity } : {}), __catalogCountries: countries.filter((country) => ids.includes(String(country.id)) || codes.includes(String(country.alpha2Code || country.code).toUpperCase())) };
    });
  }
});

const accounts = {
  contactExports: {
    fields: () => request('/accounts/exports/contacts/fields', undefined, { logoutOnForbidden: false }),
    create: (payload) => request('/accounts/exports/contacts', { method: 'POST', body: toBody(payload) }, { logoutOnForbidden: false }),
    get: (jobId) => request(`/accounts/exports/contacts/${encodeURIComponent(jobId)}`, undefined, { logoutOnForbidden: false })
  },
  list: (query) => request(withQuery('/accounts', query)),
  listWithCustomFees: (query) => request(withQuery('/accounts/with-custom-fees', query)),
  get: (id) => request(`/accounts/${id}`),
  update: (id, payload) => request(`/accounts/${id}`, { method: 'PATCH', body: toBody(payload) }),
  updateAuthEnforcement: (accountId, payload) => request(`/accounts/${accountId}/auth-enforcement`, { method: 'PATCH', body: toBody(payload) }),
  updateCountry: (accountId, payload) => request(`/accounts/${accountId}/country`, { method: 'PATCH', body: toBody(payload) }),
  updatePhone: (accountId, payload) => request(`/accounts/${accountId}/phone`, { method: 'PATCH', body: toBody(payload) }),
  updatePhoneVerification: (accountId, payload) =>
    request(`/accounts/${accountId}/phone-verification`, { method: 'PATCH', body: toBody(payload) }),
  setAppVersionOverride: (accountId, payload) =>
    request(`/accounts/${accountId}/app-version`, { method: 'PATCH', body: toBody(payload) }),
  getLoanEligibility: (id) => request(`/accounts/${id}/loan-eligibility`),
  getFiatWallets: (id) => request(`/accounts/${id}/fiat-wallets`),
  loanServiceRestrictions: {
    list: (query) => request(withQuery('/accounts/loan-service-restrictions', query))
  },
  getEffectiveCaps: (id) => request(`/accounts/${id}/effective-caps`),
  updateLegacyLoanEligibilityAmount: (accountId, payload) =>
    request(`/accounts/${accountId}/loan-eligibility/legacy-amount`, { method: 'PATCH', body: toBody(payload) }),
  checkAml: (id) => request(`/accounts/check-aml/${id}`),
  getCustomPricing: (id) => request(`/accounts/${id}/custom-kyc-caps`),
  updateCustomPricing: (id, payload) => request(`/accounts/${id}/custom-kyc-caps`, { method: 'PUT', body: toBody(payload) }),
  removeCustomPricing: (id) => request(`/accounts/${id}/custom-kyc-caps`, { method: 'DELETE' }),
  creditWallet: (accountId, payload) => request(`/accounts/${accountId}/wallet/credit`, { method: 'POST', body: toBody(payload) }),
  debitWallet: (accountId, payload) => request(`/accounts/${accountId}/wallet/debit`, { method: 'POST', body: toBody(payload) }),
  walletActions: {
    get: (accountId) => request(`/accounts/${accountId}/wallet-actions`),
    update: (accountId, payload) => request(`/accounts/${accountId}/wallet-actions`, { method: 'PUT', body: toBody(payload) }),
    remove: (accountId) => request(`/accounts/${accountId}/wallet-actions`, { method: 'DELETE' })
  },
  blacklist: (accountId, payload) => request(`/accounts/${accountId}/blacklist`, { method: 'POST', body: toBody(payload) }),
  removeFromBlacklist: (accountId) => request(`/accounts/${accountId}/blacklist`, { method: 'DELETE' }),
  notifications: {
    list: (accountId, query) => request(withQuery(`/accounts/${accountId}/notifications`, query))
  },
  guideVideoSettings: {
    get: (accountId) => request(`/accounts/${accountId}/guide-videos/settings`),
    update: (accountId, payload) => request(`/accounts/${accountId}/guide-videos/settings`, { method: 'PUT', body: toBody(payload) }),
    remove: (accountId) => request(`/accounts/${accountId}/guide-videos/settings`, { method: 'DELETE' }),
    getByEmail: (accountId, email) => request(`/accounts/${accountId}/guide-videos/settings/by-email/${encodeURIComponent(email)}`),
    updateByEmail: (accountId, email, payload) =>
      request(`/accounts/${accountId}/guide-videos/settings/by-email/${encodeURIComponent(email)}`, { method: 'PUT', body: toBody(payload) }),
    removeByEmail: (accountId, email) => request(`/accounts/${accountId}/guide-videos/settings/by-email/${encodeURIComponent(email)}`, { method: 'DELETE' })
  },
  feeConfigs: {
    list: (accountId) => request(`/accounts/${accountId}/custom-fees`),
    create: (accountId, payload) => request(`/accounts/${accountId}/custom-fees`, { method: 'POST', body: toBody(payload) }),
    update: (accountId, feeId, payload) => request(`/accounts/${accountId}/custom-fees/${feeId}`, { method: 'PUT', body: toBody(payload) }),
    remove: (accountId, feeId) => request(`/accounts/${accountId}/custom-fees/${feeId}`, { method: 'DELETE' })
  },
  billProductOverrides: {
    list: (accountId) => request(`/accounts/${accountId}/bill-product-overrides`),
    upsert: (accountId, billProductId, payload) =>
      request(`/accounts/${accountId}/bill-product-overrides/${billProductId}`, { method: 'PUT', body: toBody(payload) }),
    remove: (accountId, billProductId) =>
      request(`/accounts/${accountId}/bill-product-overrides/${billProductId}`, { method: 'DELETE' })
  },
  providerRouting: {
    list: (accountId) => request(`/accounts/${accountId}/provider-routing`),
    create: (accountId, payload) => request(`/accounts/${accountId}/provider-routing`, { method: 'POST', body: toBody(payload) }),
    update: (accountId, routingId, payload) => request(`/accounts/${accountId}/provider-routing/${routingId}`, { method: 'PUT', body: toBody(payload) }),
    remove: (accountId, routingId) => request(`/accounts/${accountId}/provider-routing/${routingId}`, { method: 'DELETE' })
  },
  cardPrices: {
    list: (accountId) => request(`/accounts/${accountId}/custom-card-prices`),
    create: (accountId, payload) => request(`/accounts/${accountId}/custom-card-prices`, { method: 'POST', body: toBody(payload) }),
    update: (accountId, id, payload) => request(`/accounts/${accountId}/custom-card-prices/${id}`, { method: 'PUT', body: toBody(payload) }),
    remove: (accountId, id) => request(`/accounts/${accountId}/custom-card-prices/${id}`, { method: 'DELETE' })
  },
  cardProviderStatusOverrides: {
    list: (accountId) => request(`/accounts/${accountId}/card-provider-status-overrides`),
    create: (accountId, payload) => request(`/accounts/${accountId}/card-provider-status-overrides`, { method: 'POST', body: toBody(payload) }),
    update: (accountId, id, payload) => request(`/accounts/${accountId}/card-provider-status-overrides/${id}`, { method: 'PUT', body: toBody(payload) }),
    remove: (accountId, id) => request(`/accounts/${accountId}/card-provider-status-overrides/${id}`, { method: 'DELETE' })
  },
  loanRates: {
    list: (accountId) => request(`/accounts/${accountId}/custom-loan-rates`),
    create: (accountId, payload) => request(`/accounts/${accountId}/custom-loan-rates`, { method: 'POST', body: toBody(payload) }),
    update: (accountId, id, payload) => request(`/accounts/${accountId}/custom-loan-rates/${id}`, { method: 'PUT', body: toBody(payload) }),
    remove: (accountId, id) => request(`/accounts/${accountId}/custom-loan-rates/${id}`, { method: 'DELETE' })
  },
  cryptoRates: {
    list: (accountId) => request(`/accounts/${accountId}/custom-crypto-rates`),
    upsert: (accountId, payload) => request(`/accounts/${accountId}/custom-crypto-rates`, { method: 'PUT', body: toBody(payload) }),
    remove: (accountId, id) => request(`/accounts/${accountId}/custom-crypto-rates/${id}`, { method: 'DELETE' })
  },
  cryptoLimits: {
    list: (accountId) => request(`/accounts/${accountId}/custom-crypto-limits`),
    upsert: (accountId, payload) => request(`/accounts/${accountId}/custom-crypto-limits`, { method: 'POST', body: toBody(payload) }),
    remove: (accountId, id) => request(`/accounts/${accountId}/custom-crypto-limits/${id}`, { method: 'DELETE' })
  }
};

const cardProviderStatusOverrides = {
  list: (query) => request(withQuery('/card-provider-status-overrides', query)),
  create: (payload) => request('/card-provider-status-overrides', { method: 'POST', body: toBody(payload) }),
  update: (id, payload) => request(`/card-provider-status-overrides/${id}`, { method: 'PUT', body: toBody(payload) }),
  remove: (id) => request(`/card-provider-status-overrides/${id}`, { method: 'DELETE' })
};

const admins = {
  setReportAccess: (id, payload) => request(`/admins/${encodeURIComponent(id)}/report-access`, { method: 'PUT', body: toBody(payload) }, { logoutOnForbidden: false }),
  me: () => request('/admins/me'),
  setRegulatorMode: (id, enabled) => request(`/admins/${encodeURIComponent(id)}/regulator-mode`, { method: 'PUT', body: toBody({ enabled }) }, { logoutOnForbidden: false }),
  resetRegulatorMode: (id) => request(`/admins/${encodeURIComponent(id)}/regulator-mode`, { method: 'DELETE' }, { logoutOnForbidden: false }),
  setRegulatorModeByEmail: (email, enabled) => request(withQuery('/admins/regulator-mode/by-email', new URLSearchParams({ email: String(email || '').trim() })), { method: 'PUT', body: toBody({ enabled }) }, { logoutOnForbidden: false }),
  resetRegulatorModeByEmail: (email) => request(withQuery('/admins/regulator-mode/by-email', new URLSearchParams({ email: String(email || '').trim() })), { method: 'DELETE' }, { logoutOnForbidden: false }),
  list: (query) => request(withQuery('/admins', query)),
  get: (id) => request(`/admins/${id}`),
  create: (payload) => request('/admins', { method: 'POST', body: toBody(payload) }),
  update: (id, payload) => request(`/admins/${id}`, { method: 'PUT', body: toBody(payload) }),
  remove: (id) => request(`/admins/${id}`, { method: 'DELETE' }),
  resetPassword: (id) => request(`/admins/${id}/reset-password`, { method: 'GET' }),
  changeMyPassword: (payload) => request('/admins/change-my-password', { method: 'PATCH', body: toBody(payload) })
};

const kycs = {
  list: (query) => request(withQuery('/kycs', query)),
  get: (id) => request(`/kycs/${id}`),
  update: (id, payload) => request(`/kycs/${id}`, { method: 'PUT', body: toBody(payload) }),
  updateStatus: (id, payload) => request(`/kycs/${id}/status`, { method: 'PATCH', body: toBody(payload) }),
  updateLevel: (id, payload) => request(`/kycs/${id}/level`, { method: 'PATCH', body: toBody(payload) }),
  uploadBackupDocuments: (id, files = {}) => {
    const formData = new FormData();
    if (files.docFront) formData.append('docFront', files.docFront);
    if (files.docBack) formData.append('docBack', files.docBack);
    if (files.selfie) formData.append('selfie', files.selfie);
    return request(`/kycs/${id}/backup-documents`, { method: 'POST', body: formData });
  },
  refreshSmileIdResult: (id) => request(`/kycs/${id}/smileid-result`, { method: 'POST' }),
  smileIdReenroll: (id) => request(`/kycs/${id}/smileid/reenroll`, { method: 'POST' }),
  smileIdDelete: (id) => request(`/kycs/${id}/smileid/delete`, { method: 'POST' }),
  syncUserNames: (id) => request(`/kycs/${id}/sync-user-names`, { method: 'POST' }),
  syncSmileIdImages: (id) => request(`/kycs/${id}/sync-smileid-images`, { method: 'POST' })
};

const kycDocumentTypes = {
  list: (query) => request(withQuery('/kyc/document-types', query)),
  get: (id) => request(`/kyc/document-types/${id}`),
  create: (payload) => request('/kyc/document-types', { method: 'POST', body: toBody(payload) }),
  update: (id, payload) => request(`/kyc/document-types/${id}`, { method: 'PUT', body: toBody(payload) }),
  remove: (id) => request(`/kyc/document-types/${id}`, { method: 'DELETE' }),
  smileIdPreview: (query) => request(withQuery('/kyc/document-types/smileid/preview', query)),
  smileIdSync: (payload) => request('/kyc/document-types/smileid/sync', { method: 'POST', body: toBody(payload) })
};

const enhancedKycVerifications = {
  list: (query) => request(withQuery('/enhanced-kyc-verifications', query)),
  get: (id) => request(`/enhanced-kyc-verifications/${id}`),
  createWithTarget: (path, payload, files = {}) => {
    const presentFiles = Object.entries(files).filter(([, file]) => Boolean(file));
    if (presentFiles.length > 0) {
      const formData = new FormData();
      formData.append('data', new Blob([JSON.stringify(payload)], { type: 'application/json' }));
      presentFiles.forEach(([key, file]) => formData.append(key, file));
      return request(path, { method: 'POST', body: formData });
    }
    return request(path, { method: 'POST', body: toBody(payload) });
  },
  createForAccount: (accountId, payload, files = {}) => {
    return enhancedKycVerifications.createWithTarget(`/enhanced-kyc-verifications/accounts/${accountId}`, payload, files);
  },
  createForEmail: (email, payload, files = {}) => {
    const params = new URLSearchParams({ email: String(email || '').trim() });
    return enhancedKycVerifications.createWithTarget(withQuery('/enhanced-kyc-verifications/accounts/by-email', params), payload, files);
  },
  review: (id, payload) => request(`/enhanced-kyc-verifications/${id}/review`, { method: 'PATCH', body: toBody(payload) }),
  remove: (id) => request(`/enhanced-kyc-verifications/${id}`, { method: 'DELETE' })
};

const enhancedKycDocumentRequirements = {
  replaceForEmail: (email, payload) => request(withQuery('/kyc/enhanced-verification/document-requirements/accounts/by-email', { email: String(email || '').trim() }), { method: 'PUT', body: toBody(payload) }),
  replaceForAccount: (accountId, payload) => request(`/kyc/enhanced-verification/document-requirements/accounts/${accountId}`, { method: 'PUT', body: toBody(payload) }),
  list: (query) => request(withQuery('/kyc/enhanced-verification/document-requirements', query)),
  get: (id) => request(`/kyc/enhanced-verification/document-requirements/${id}`),
  create: (payload) => request('/kyc/enhanced-verification/document-requirements', { method: 'POST', body: toBody(payload) }),
  update: (id, payload) => request(`/kyc/enhanced-verification/document-requirements/${id}`, { method: 'PUT', body: toBody(payload) }),
  remove: (id) => request(`/kyc/enhanced-verification/document-requirements/${id}`, { method: 'DELETE' })
};

const transactions = {
  list: (query) => request(withQuery('/transactions', query), undefined, { parseJson: parseAdminCardFeeJson }),
  get: (transactionId) => request(`/transactions/${transactionId}`, undefined, { parseJson: parseAdminCardFeeJson }),
  timeline: (transactionId) => request(`/transactions/${transactionId}/timeline`, undefined, { parseJson: parseAdminCardFeeJson }),
  fundedStuckReport: (query) => request(withQuery('/transactions/funded-stuck-report', query)),
  fundedStuckItems: (query) => request(withQuery('/transactions/funded-stuck-items', query)),
  manualReconciliationEligibility: (transactionId) => request(`/transactions/${transactionId}/manual-reconciliation/eligibility`, undefined, { logoutOnForbidden: false }),
  publishManualReconciliationHash: (transactionId, payload) =>
    request(`/transactions/${transactionId}/manual-reconciliation/hash`, { method: 'POST', body: toBody(payload) }),
  completeManualReconciliation: (transactionId, payload) =>
    request(`/transactions/${transactionId}/manual-reconciliation/complete`, { method: 'POST', ...(payload ? { body: toBody(payload) } : {}) }, { logoutOnForbidden: false }),
  failManualReconciliation: (transactionId, payload) =>
    request(`/transactions/${transactionId}/manual-reconciliation/fail`, { method: 'POST', ...(payload ? { body: toBody(payload) } : {}) }, { logoutOnForbidden: false }),
  cancelManualReconciliation: (transactionId, payload) =>
    request(`/transactions/${transactionId}/manual-reconciliation/cancel`, { method: 'POST', ...(payload ? { body: toBody(payload) } : {}) }, { logoutOnForbidden: false }),
  updateStatus: (transactionId, payload) => request(`/transactions/${transactionId}/status`, { method: 'PATCH', body: toBody(payload) }),
  approve: (id, payload) => request(`/transactions/${id}/approve`, { method: 'PATCH', body: toBody(payload) }),
  reject: (id, payload) => request(`/transactions/${id}/reject`, { method: 'PATCH', body: toBody(payload) }),
  completeBankPayout: (transactionId, payload) =>
    request(`/transactions/${transactionId}/bank-payout/complete`, { method: 'POST', ...(payload ? { body: toBody(payload) } : {}) }),
  momoStatus: (transactionId) => request(`/transactions/${transactionId}/momo-status`),
  refundToWallet: (transactionId, payload) =>
    request(`/transactions/${transactionId}/refund-to-wallet`, { method: 'POST', ...(payload ? { body: toBody(payload) } : {}) }),
  refundPawapayDeposit: (transactionId, payload) =>
    request(`/transactions/${transactionId}/pawapay-deposit-refund`, { method: 'POST', ...(payload ? { body: toBody(payload) } : {}) }),
  refundLookupByInternalReference: (internalReference) =>
    request(withQuery('/transactions/refunds/by-internal-reference', { internalReference })),
  refundLookupByTransactionId: (transactionId) => request(`/transactions/${transactionId}/refunds/lookup`),
  replayLoanFulfillment: (transactionId, railLabel) =>
    request(withQuery(`/transactions/${transactionId}/loan-fulfillment/replay`, railLabel ? { railLabel } : {}), { method: 'POST' }),
  retryPostWebhook: (transactionId, payload) =>
    request(`/transactions/${transactionId}/post-webhook/retry`, { method: 'POST', ...(payload ? { body: toBody(payload) } : {}) }),
  refetchBillStatus: (transactionId) => request(`/transactions/${transactionId}/bill-status/refetch`, { method: 'POST' }),
  getReceipt: (transactionId) => request(`/transactions/${transactionId}/receipt`, undefined, { parseJson: source => parseDecimalJson(source, new Set(['authorizedAmount', 'settledAmount', 'recoveryTransactionId', 'accountingTransactionId'])) }),
  upsertReceipt: (transactionId, payload) => request(`/transactions/${transactionId}/receipt`, { method: 'PUT', body: toBody(payload) }),
  deleteReceipt: (transactionId) => request(`/transactions/${transactionId}/receipt`, { method: 'DELETE' })
};

const caches = {
  list: (query) => request(withQuery('/caches', query)),
  evict: (payload) => request('/caches/evict', { method: 'POST', body: toBody(payload) })
};

const mobileMaintenance = {
  get: () => request('/mobile-maintenance', undefined, { logoutOnForbidden: false }),
  lookupAccount: (query) => request(withQuery('/mobile-maintenance/accounts/lookup', query), undefined, { logoutOnForbidden: false }),
  accounts: (accountIds) => request(withQuery('/mobile-maintenance/accounts', { accountIds: accountIds.join(',') }), undefined, { logoutOnForbidden: false }),
  update: (policy) => request('/mobile-maintenance', { method: 'PUT', body: toBody(policy) }, { logoutOnForbidden: false })
};

const failoverRequest = (path, init) => request(`/payout-failover${path}`, init, { logoutOnForbidden: false });
const providerInvestigationRequest = (path, init, binary = false) => request(`/provider-investigations${path}`, init, { logoutOnForbidden: false, ...(binary ? { responseType: 'blob' } : {}) });
const providerInvestigations = {
  options: (provider) => providerInvestigationRequest(withQuery('/options', provider ? { provider } : null)),
  transactions: (query) => providerInvestigationRequest(withQuery('/transactions', query)),
  preview: (payload) => providerInvestigationRequest('/preview', { method: 'POST', body: toBody(payload) }),
  pdf: (payload) => providerInvestigationRequest('/pdf', { method: 'POST', body: toBody(payload) }, true),
  evidence: (payload) => providerInvestigationRequest('/evidence', { method: 'POST', body: toBody(payload) }, true)
};

const payoutRefundAuditRequest = (path, init) => request(`/payout-refund-audits${path}`, init, { logoutOnForbidden: false });
const payoutRefundAudits = {
  list: (query) => payoutRefundAuditRequest(withQuery('', query)),
  start: (scope) => payoutRefundAuditRequest('', { method: 'POST', body: toBody(scope) }),
  report: (id) => payoutRefundAuditRequest(`/${encodeURIComponent(id)}`),
  accounts: (id, query) => payoutRefundAuditRequest(withQuery(`/${encodeURIComponent(id)}/accounts`, query)),
  transactions: (id, query) => payoutRefundAuditRequest(withQuery(`/${encodeURIComponent(id)}/transactions`, query)),
  transaction: (id, transactionId) => payoutRefundAuditRequest(`/${encodeURIComponent(id)}/transactions/${encodeURIComponent(transactionId)}`),
  cancel: (id) => payoutRefundAuditRequest(`/${encodeURIComponent(id)}/cancel`, { method: 'POST' }),
  export: (id, query) => payoutRefundAuditRequest(withQuery(`/${encodeURIComponent(id)}/export`, query)),
  restrictionPreview: (id) => payoutRefundAuditRequest(`/${encodeURIComponent(id)}/restrictions/preview`, { method: 'POST' }),
  applyRestrictions: (id, payload) => payoutRefundAuditRequest(`/${encodeURIComponent(id)}/restrictions`, { method: 'POST', body: toBody(payload) }),
  restrictedAccounts: (query) => payoutRefundAuditRequest(withQuery('/restricted-accounts', query)),
  recoveryAccount: (id) => payoutRefundAuditRequest(`/restricted-accounts/${encodeURIComponent(id)}`),
  dismissRecoveryLink: (sourceId, linkedId, matchType, note) => payoutRefundAuditRequest(
    '/restricted-accounts/' + encodeURIComponent(sourceId) + '/links/' + encodeURIComponent(linkedId) + '/dismiss',
    { method: 'POST', body: toBody({ matchType, note }) }
  ),
  releaseRestriction: (id, payload) => payoutRefundAuditRequest(`/restricted-accounts/${encodeURIComponent(id)}/release`, { method: 'POST', body: toBody(payload) })
};

const payoutFailover = {
  capabilities: () => failoverRequest('/capabilities'),
  policy: () => failoverRequest('/policy'),
  defaults: () => failoverRequest('/defaults'),
  publish: (payload) => failoverRequest('/policy', { method: 'PUT', body: toBody(payload) }),
  activate: (payload) => failoverRequest('/policy/activation', { method: 'PATCH', body: toBody(payload) }),
  history: (query) => failoverRequest(withQuery('/policy/history', query)),
  preview: (payload) => failoverRequest('/preview', { method: 'POST', body: toBody(payload) }),
  operations: (query) => failoverRequest(withQuery('/operations', query)),
  operation: (id) => failoverRequest(`/operations/${encodeURIComponent(id)}`),
  statusCheck: (id) => failoverRequest(`/operations/${encodeURIComponent(id)}/status-check`, { method: 'POST' }),
  metrics: (query) => failoverRequest(withQuery('/metrics', query)),
  manualRetryPreview: (id) => failoverRequest(`/transactions/${encodeURIComponent(id)}/manual-retry`),
  manualRetry: (id, payload) => failoverRequest(`/transactions/${encodeURIComponent(id)}/manual-retry`, { method: 'POST', body: toBody(payload) }),
  manualRetryStatus: (id) => failoverRequest(`/manual-retries/${encodeURIComponent(id)}`)
};

// Preserve decimal lexemes before JSON.parse can round product/quote amounts.
// Scan complete JSON string tokens so quoted catalog copy is never rewritten.
const parseDecimalJson = (source, decimals) => {
  let output = '', index = 0;
  while (index < source.length) {
    if (source[index] !== '"') { output += source[index++]; continue; }
    let end = index + 1;
    while (end < source.length) { if (source[end] === '\\') end += 2; else if (source[end++] === '"') break; }
    const token = source.slice(index, end);
    let colon = end; while (/\s/.test(source[colon] || '') && colon < source.length) colon += 1;
    if (source[colon] === ':' && decimals.has(JSON.parse(token))) {
      let start = colon + 1; while (/\s/.test(source[start] || '') && start < source.length) start += 1;
      const number = source.slice(start).match(/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?(?=\s*[,}\]])/);
      if (number) { output += token + source.slice(end, start) + JSON.stringify(number[0]); index = start + number[0].length; continue; }
    }
    output += token; index = end;
  }
  return JSON.parse(output);
};
const parseRechargeJson = source => parseDecimalJson(source, new Set(['amount', 'deliveredAmount', 'maxAdditionalCost', 'grossAmount', 'fees', 'requestAmount', 'billingAmount']));
const parseAdminCardFeeJson = source => parseDecimalJson(source, new Set(['recognizedCardFeeRevenueUsd', 'cardFeeRecognizedAmountUsd', 'cardFeeRecognizedRevenueUsd', 'usdCommissionAmount', 'usdFxMarginAmount', 'usdLoanInterestRevenueAmount', 'consolidatedUsdMarginAmount', 'recoveryTransactionId', 'accountingTransactionId', 'authorizedAmount', 'settledAmount', 'amount', 'grossAmount', 'externalFeeAmount', 'internalFeeAmount', 'usdAmount', 'usdGrossAmount', 'usdExternalFeeAmount', 'usdInternalFeeAmount', 'collectedAmount', 'providerCostAmount', 'fondekaFeeAmount', 'recognizedRevenueAmount', 'fondekaRevenueAmount', 'pendingAmount', 'reviewAmount', 'amountMinor', 'providerCostMinor', 'fondekaRevenueMinor']));
const parseAnchorChargeJson = source => parseDecimalJson(source, new Set(['fixedAmount', 'percentage', 'minimumAmount', 'maximumAmount', 'amountMinor', 'providerCostMinor', 'fondekaRevenueMinor']));
const purchaseRecoveryRequest = async (path, init, accepted = false) => {
  const response = await request('/anchor/purchase-fee-recovery' + path, init, { logoutOnForbidden: false, responseType: 'response' });
  if (response?.status !== (accepted ? 202 : 200)) throw Object.assign(new Error(), { code: 'recoveryUnconfirmed' });
  return parseDecimalJson(await response.text(), new Set(['plannedTotalMinor', 'plannedProviderCostMinor', 'plannedRevenueMinor', 'fundedAtPreviewTotalMinor', 'collectedTotalMinor', 'collectedProviderCostMinor', 'realizedRevenueMinor', 'basisMinor', 'collectedMinor', 'amountMinor', 'providerCostMinor', 'availableMinor', 'billedAmountMinor', 'unmatchedAmountMinor', 'balanceBefore', 'balanceAfter', 'fixedAmount', 'percentage', 'minimumAmount', 'maximumAmount']));
};
const anchorPaymentRequest = (path, init) => request('/anchor/payments' + path, init, {
  logoutOnForbidden: false,
  parseJson: source => parseDecimalJson(source, new Set(['authorized_minor', 'settled_minor', 'refunded_minor', 'reversed_minor', 'card_id', 'account_id', 'activity_transaction_id']))
});
const cardFundingRequest = (id, suffix, init) => request(`/transactions/${encodeURIComponent(id)}/card-funding${suffix}`, init, {
  logoutOnForbidden: false,
  parseJson: source => parseDecimalJson(source, new Set(['expectedAmount', 'amountMinor', 'balanceBefore', 'balanceAfter']))
});
const parseMaintenanceBatchJson = source => parseDecimalJson(source, new Set(['fixedAmount', 'percentage', 'minimumAmount', 'maximumAmount', 'amountMinor', 'providerCostMinor', 'revenueMinor', 'plannedTotalMinor', 'plannedProviderCostMinor', 'plannedRevenueMinor', 'collectedTotalMinor', 'collectedProviderCostMinor', 'realizedRevenueMinor']));
const maintenanceBatchRequest = (path, init) => request('/anchor/maintenance-batches' + path, init, { logoutOnForbidden: false, parseJson: parseMaintenanceBatchJson });
const acceptedMaintenanceRequest = async (path, body) => {
  const response = await request('/anchor/maintenance-batches' + path, { method: 'POST', body: toBody(body) }, { logoutOnForbidden: false, responseType: 'response' });
  if (response?.status !== 202) throw Object.assign(new Error('The saved batch request could not be confirmed.'), { code: 'batchUnconfirmed' });
  return parseMaintenanceBatchJson(await response.text());
};
const parseCardPurchasePriceJson = source => parseDecimalJson(source, new Set(['monthlyMaintenanceCost', 'monthlyMaintenanceFeeAmount', 'interchangeFeePercentage', 'minInterchangeFeeAmount', 'maxInterchangeFeeAmount', 'providerTransactionFeePercentage', 'minProviderTransactionFeeAmount', 'maxProviderTransactionFeeAmount']));
const anchorChargeRequest = (path, init) => request('/anchor/charges' + path, init, {
  logoutOnForbidden: false,
  parseJson: parseAnchorChargeJson
});
const cardRiskRequest = (path, init) => request('/anchor/card-risk' + path, { cache: 'no-store', ...init }, {
  logoutOnForbidden: false,
  parseJson: source => parseDecimalJson(source, new Set(['advertised_limit', 'own_decline_fee_minor', 'amount_minor', 'provider_cost_minor', 'outstanding_minor', 'unrecovered_cost_minor', 'waived_provider_cost_minor', 'collected_fondeka_fee_minor', 'collectedMinor', 'outstandingMinor']))
});
const feeRecoveryMoneyFields = new Set(['amountMinor', 'providerCostMinor', 'fondekaFeeMinor', 'amount_minor', 'provider_cost_minor', 'expected_fondeka_revenue_minor', 'unknown_outcome_minor', 'collected_minor', 'recovered_provider_cost_minor', 'realized_fondeka_revenue_minor', 'excess_collected_minor', 'outstanding_minor', 'recovered_cost_minor', 'realized_revenue_minor', 'reimbursed_minor', 'outstanding_reimbursement_minor', 'fondeka_revenue_adjustment_minor', 'amount', 'cost']);
const feeRecoveryRequest = async (path, init, expectedStatus = 200) => {
  const response = await request('/cards/fee-recoveries' + path, init, { logoutOnForbidden: false, responseType: 'response' });
  if (response?.status !== expectedStatus) throw Object.assign(new Error(), { code: 'unconfirmed' });
  const body = await response.text();
  return body.trim() ? parseDecimalJson(body, feeRecoveryMoneyFields) : null;
};
const cardRiskAction = async (id, action, reason) => {
  const response = await request(`/anchor/card-risk/debts/${encodeURIComponent(id)}/${action}`, { cache: 'no-store', method: 'POST', body: toBody({ reason }) }, { logoutOnForbidden: false, responseType: 'response' });
  // request() consumes HTTP 204 before its raw-response branch.
  if (action === 'waive' && response === null) return;
  if (response?.status !== (action === 'retry' ? 202 : 204)) throw Object.assign(new Error(), { code: 'riskActionUnknown' });
};
const feeEvidenceRequest = async (path, init, accepted = false) => {
  const response = await request('/anchor/' + path, init, { logoutOnForbidden: false, responseType: 'response' });
  if (response?.status !== (accepted ? 202 : 200)) throw Object.assign(new Error(), { code: 'evidenceUnconfirmed' });
  return parseDecimalJson(await response.text(), new Set(['amount_minor', 'provider_cost_minor', 'providerCostMinor', 'fondekaFeeMinor', 'customerAmountMinor', 'expectedFondekaRevenueMinor', 'ownFeeMinor']));
};
const rechargeBody = (payload) => JSON.stringify(payload, function (key, value) {
  if (!['amount', 'deliveredAmount'].includes(key) || value == null || !this?.provider || !this?.fingerprint) return value;
  // Java Product equality is scale-sensitive. Match the inspector's normalized
  // BigDecimal scale without converting the approval through a JS Number.
  const match = String(value).match(/^(-?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/);
  if (!match) return value;
  let digits = (match[2] + (match[3] || '')).replace(/^0+/, ''), scale = (match[3]?.length || 0) - Number(match[4] || 0);
  if (!Number.isSafeInteger(scale) || Math.abs(scale) > 1000) throw new Error('Approved product decimal is out of range.');
  if (!digits) return '0';
  while (digits.endsWith('0')) { digits = digits.slice(0, -1); scale -= 1; }
  return match[1] + digits[0] + (digits.length > 1 ? '.' + digits.slice(1) : '') + 'e' + (digits.length - 1 - scale);
});
const rechargeFailoverRequest = (path, init) => request('/recharge-failover' + path, init, { logoutOnForbidden: false, parseJson: parseRechargeJson });
const rechargeFailover = {
  capabilities: () => rechargeFailoverRequest('/capabilities'),
  policy: () => rechargeFailoverRequest('/policy'),
  publish: (payload) => rechargeFailoverRequest('/policy', { method: 'PUT', body: rechargeBody(payload) }),
  activate: (payload) => rechargeFailoverRequest('/policy/activation', { method: 'PATCH', body: rechargeBody(payload) }),
  history: (query) => rechargeFailoverRequest(withQuery('/policy/history', query)),
  inspect: (payload) => rechargeFailoverRequest('/products/inspect', { method: 'POST', body: toBody(payload) }),
  preview: (payload) => rechargeFailoverRequest('/preview', { method: 'POST', body: rechargeBody(payload) }),
  operations: (query) => rechargeFailoverRequest(withQuery('/operations', query)),
  operation: (id) => rechargeFailoverRequest('/operations/' + encodeURIComponent(id)),
  metrics: () => rechargeFailoverRequest('/metrics')
};

const isInternationalFlag = key => /^transactions\.cross_border\.(?:enabled|action\.[a-z][a-z0-9_]*\.enabled|destination\.[a-z]{2}\.enabled)$/i.test(String(key).trim());
const isBillProductApiFlag = key => /^business_api\.bill_products\.[a-z][a-z0-9_]{0,127}\.enabled$/.test(String(key));
const featureFlagRequest = (key, path, init) => request(path, init, {
  logoutOnForbidden: key !== 'business_api.live_payments.enabled' && key !== 'enableRegulatorMode' && key !== 'business_tools.reseller.visible' && key !== 'bill_payments.receipt_document.enabled' && !isInternationalFlag(key) && !isBillProductApiFlag(key)
});
// These switches consume only a Boolean, without generic queue/presentation metadata.
const featureFlagBody = (key, payload) => toBody(isInternationalFlag(key) || ['enableRegulatorMode', 'business_tools.reseller.visible', 'bill_payments.receipt_document.enabled'].includes(key) ? { enabled: payload.enabled } : payload);

const featureFlags = {
  list: ({ signal } = {}) => request('/feature-flags', { signal }, { logoutOnForbidden: false }),
  crossBorderActions: () => request('/feature-flags/cross-border-actions', undefined, { logoutOnForbidden: false }),
  crossBorderDestinations: ({ signal } = {}) => request('/feature-flags/cross-border-destinations', { signal }, { logoutOnForbidden: false }),
  accountCrossBorderDestinations: (accountId, { signal } = {}) => {
    const id = String(accountId);
    if (!/^[1-9]\d{0,18}$/.test(id) || BigInt(id) > 9223372036854775807n) throw new Error('A valid account ID is required.');
    return request(`/feature-flags/cross-border-destinations/accounts/${id}`, { signal }, { logoutOnForbidden: false });
  },
  get: (key) => featureFlagRequest(key, `/feature-flags/${encodeURIComponent(key)}`),
  update: (key, payload) => featureFlagRequest(key, `/feature-flags/${encodeURIComponent(key)}`, { method: 'PUT', body: featureFlagBody(key, payload) }),
  remove: (key) => featureFlagRequest(key, `/feature-flags/${encodeURIComponent(key)}`, { method: 'DELETE' }),
  listOverrides: (key) => featureFlagRequest(key, `/feature-flags/${encodeURIComponent(key)}/overrides`),
  listCountryOverrides: (key, { signal } = {}) => featureFlagRequest(key, `/feature-flags/${encodeURIComponent(key)}/country-overrides`, { signal }),
  upsertOverride: (key, accountId, payload) =>
    featureFlagRequest(key, `/feature-flags/${encodeURIComponent(key)}/overrides/${encodeURIComponent(accountId)}`, { method: 'PUT', body: featureFlagBody(key, payload) }),
  upsertCountryOverride: (key, countryCode, payload) =>
    featureFlagRequest(key, `/feature-flags/${encodeURIComponent(key)}/country-overrides/${encodeURIComponent(countryCode)}`, { method: 'PUT', body: featureFlagBody(key, payload) }),
  removeOverride: (key, accountId) =>
    featureFlagRequest(key, `/feature-flags/${encodeURIComponent(key)}/overrides/${encodeURIComponent(accountId)}`, { method: 'DELETE' }),
  removeCountryOverride: (key, countryCode) =>
    featureFlagRequest(key, `/feature-flags/${encodeURIComponent(key)}/country-overrides/${encodeURIComponent(countryCode)}`, { method: 'DELETE' }),
  upsertOverrideByEmail: (key, email, payload) => {
    const params = new URLSearchParams({ email: String(email || '').trim() });
    return featureFlagRequest(key, withQuery(`/feature-flags/${encodeURIComponent(key)}/overrides/by-email`, params), {
      method: 'PUT',
      body: featureFlagBody(key, payload)
    });
  },
  removeOverrideByEmail: (key, email) => {
    const params = new URLSearchParams({ email: String(email || '').trim() });
    return featureFlagRequest(key, withQuery(`/feature-flags/${encodeURIComponent(key)}/overrides/by-email`, params), { method: 'DELETE' });
  }
};

const cronJobs = {
  list: () => request('/cron-jobs'),
  pause: (key) => request(`/cron-jobs/${encodeURIComponent(key)}/pause`, { method: 'PUT' }),
  unpause: (key) => request(`/cron-jobs/${encodeURIComponent(key)}/unpause`, { method: 'PUT' })
};

const currencyCircuitBreaker = {
  get: () => request('/currency-circuit-breaker'),
  update: (payload) => request('/currency-circuit-breaker', { method: 'PUT', body: toBody(payload) })
};

const appVersion = {
  get: () => request('/app-version'),
  update: (payload) => request('/app-version', { method: 'PUT', body: toBody(payload) }),
  listServiceRules: () => request('/app-version/services'),
  getServiceRule: (service) => request(`/app-version/services/${service}`),
  updateServiceRule: (service, payload) => request(`/app-version/services/${service}`, { method: 'PUT', body: toBody(payload) }),
  removeServiceRule: (service) => request(`/app-version/services/${service}`, { method: 'DELETE' })
};

const kycDefaultLevels = {
  getGlobal: () => request('/kyc-default-levels/global'),
  setGlobal: (payload) => request('/kyc-default-levels/global', { method: 'PUT', body: toBody(payload) })
};

const walletPolicyConfig = {
  get: () => request('/wallet-policy-config', undefined, { logoutOnForbidden: false }),
  update: (payload) => request('/wallet-policy-config', { method: 'PUT', body: toBody(payload) }, { logoutOnForbidden: false })
};

const guideVideos = {
  get: () => request('/guide-videos'),
  update: (payload) => request('/guide-videos', { method: 'PUT', body: toBody(payload) }),
  getSettings: () => request('/guide-videos/settings'),
  updateSettings: (payload) => request('/guide-videos/settings', { method: 'PUT', body: toBody(payload) })
};

const loanEligibilityRules = {
  list: (query) => request(withQuery('/loan-eligibility-rules', query)),
  get: (id) => request(`/loan-eligibility-rules/${id}`),
  create: (payload) => request('/loan-eligibility-rules', { method: 'POST', body: toBody(payload) }),
  update: (id, payload) => request(`/loan-eligibility-rules/${id}`, { method: 'PUT', body: toBody(payload) }),
  remove: (id) => request(`/loan-eligibility-rules/${id}`, { method: 'DELETE' }),
  preview: (payload) => request('/loan-eligibility-rules/preview', { method: 'POST', body: toBody(payload) })
};

const groupSavings = {
  list: (query) => request(withQuery('/group-savings', query)),
  get: (id) => request(`/group-savings/${id}`),
  update: (id, payload) => request(`/group-savings/${id}`, { method: 'PUT', body: toBody(payload) }),
  updateLikelembaLoanEligibility: (id, payload) =>
    request(`/group-savings/${id}/likelemba-loan-eligibility`, { method: 'PUT', body: toBody(payload) }),
  activate: (id) => request(`/group-savings/${id}/activate`, { method: 'POST' }),
  restart: (id) => request(`/group-savings/${id}/restart`, { method: 'POST' }),
  restore: (id) => request(`/group-savings/${id}/restore`, { method: 'POST' }),
  pause: (id) => request(`/group-savings/${id}/pause`, { method: 'POST' }),
  resume: (id) => request(`/group-savings/${id}/resume`, { method: 'POST' }),
  remove: (id) => request(`/group-savings/${id}`, { method: 'DELETE' }),
  members: {
    list: (id, query) => request(withQuery(`/group-savings/${id}/members`, query)),
    update: (id, memberId, payload) => request(`/group-savings/${id}/members/${memberId}`, { method: 'PUT', body: toBody(payload) }),
    updateGovernance: (id, memberId, payload) =>
      request(`/group-savings/${id}/members/${memberId}/governance`, { method: 'PUT', body: toBody(payload) }),
    remove: (id, memberId, payload) =>
      request(`/group-savings/${id}/members/${memberId}/remove`, { method: 'POST', ...(payload ? { body: toBody(payload) } : {}) }),
    restore: (id, memberId) => request(`/group-savings/${id}/members/${memberId}/restore`, { method: 'POST' })
  },
  cycles: {
    list: (id, query) => request(withQuery(`/group-savings/${id}/cycles`, query)),
    contributions: (groupId, cycleId, query) => request(withQuery(`/group-savings/${groupId}/cycles/${cycleId}/contributions`, query)),
    releasePayout: (groupId, cycleId) => request(`/group-savings/${groupId}/cycles/${cycleId}/release-payout`, { method: 'POST' }),
    repairReleasePayout: (groupId, cycleId, payload) =>
      request(`/group-savings/${groupId}/cycles/${cycleId}/repair-release-payout`, { method: 'POST', ...(payload ? { body: toBody(payload) } : {}) }),
    forceReleasePayout: (groupId, cycleId, payload) =>
      request(`/group-savings/${groupId}/cycles/${cycleId}/force-release-payout`, { method: 'POST', ...(payload ? { body: toBody(payload) } : {}) }),
    reconcileFunding: (groupId, cycleId, payload) =>
      request(`/group-savings/${groupId}/cycles/${cycleId}/reconcile-funding`, { method: 'POST', ...(payload ? { body: toBody(payload) } : {}) }),
    forceMarkFunded: (groupId, cycleId, payload) =>
      request(`/group-savings/${groupId}/cycles/${cycleId}/force-mark-funded`, { method: 'POST', ...(payload ? { body: toBody(payload) } : {}) }),
    remindMember: (groupId, cycleId, memberId) =>
      request(`/group-savings/${groupId}/cycles/${cycleId}/members/${memberId}/remind`, { method: 'POST' }),
    remindUnpaid: (groupId, cycleId, payload) =>
      request(`/group-savings/${groupId}/cycles/${cycleId}/remind-unpaid`, { method: 'POST', ...(payload ? { body: toBody(payload) } : {}) })
  },
  contributions: {
    list: (id, query) => request(withQuery(`/group-savings/${id}/contributions`, query)),
    completePayment: (groupId, contributionId, payload) =>
      request(`/group-savings/${groupId}/contributions/${contributionId}/complete-payment`, { method: 'POST', ...(payload ? { body: toBody(payload) } : {}) }),
    forceFail: (groupId, contributionId, payload) =>
      request(`/group-savings/${groupId}/contributions/${contributionId}/force-fail`, { method: 'POST', ...(payload ? { body: toBody(payload) } : {}) }),
    forceCancel: (groupId, contributionId, payload) =>
      request(`/group-savings/${groupId}/contributions/${contributionId}/force-cancel`, { method: 'POST', ...(payload ? { body: toBody(payload) } : {}) }),
    reopenForRetry: (groupId, contributionId, payload) =>
      request(`/group-savings/${groupId}/contributions/${contributionId}/reopen-for-retry`, { method: 'POST', ...(payload ? { body: toBody(payload) } : {}) })
  },
  payouts: {
    list: (id, query) => request(withQuery(`/group-savings/${id}/payouts`, query)),
    forceComplete: (groupId, payoutId, payload) =>
      request(`/group-savings/${groupId}/payouts/${payoutId}/force-complete`, { method: 'POST', ...(payload ? { body: toBody(payload) } : {}) }),
    forceFail: (groupId, payoutId, payload) =>
      request(`/group-savings/${groupId}/payouts/${payoutId}/force-fail`, { method: 'POST', ...(payload ? { body: toBody(payload) } : {}) }),
    forceCancel: (groupId, payoutId, payload) =>
      request(`/group-savings/${groupId}/payouts/${payoutId}/force-cancel`, { method: 'POST', ...(payload ? { body: toBody(payload) } : {}) })
  },
  loans: {
    list: (id, query) => request(withQuery(`/group-savings/${id}/loans`, query)),
    get: (groupId, loanId) => request(`/group-savings/${groupId}/loans/${loanId}`),
    repayments: (groupId, loanId, query) => request(withQuery(`/group-savings/${groupId}/loans/${loanId}/repayments`, query)),
    approve: (groupId, loanId) => request(`/group-savings/${groupId}/loans/${loanId}/approve`, { method: 'POST' }),
    forceApprove: (groupId, loanId, payload) =>
      request(`/group-savings/${groupId}/loans/${loanId}/force-approve`, { method: 'POST', ...(payload ? { body: toBody(payload) } : {}) }),
    reject: (groupId, loanId) => request(`/group-savings/${groupId}/loans/${loanId}/reject`, { method: 'POST' }),
    forceReject: (groupId, loanId, payload) =>
      request(`/group-savings/${groupId}/loans/${loanId}/force-reject`, { method: 'POST', ...(payload ? { body: toBody(payload) } : {}) }),
    disburse: (groupId, loanId) => request(`/group-savings/${groupId}/loans/${loanId}/disburse`, { method: 'POST' }),
    forceDisburse: (groupId, loanId, payload) =>
      request(`/group-savings/${groupId}/loans/${loanId}/force-disburse`, { method: 'POST', ...(payload ? { body: toBody(payload) } : {}) }),
    completeRepaymentPayment: (groupId, loanId, repaymentId, payload) =>
      request(`/group-savings/${groupId}/loans/${loanId}/repayments/${repaymentId}/complete-payment`, { method: 'POST', ...(payload ? { body: toBody(payload) } : {}) })
  },
  repayments: {
    list: (id, query) => request(withQuery(`/group-savings/${id}/repayments`, query))
  },
  treasuryWithdrawals: {
    list: (id, query) => request(withQuery(`/group-savings/${id}/treasury/withdrawals`, query)),
    get: (groupId, withdrawalId) => request(`/group-savings/${groupId}/treasury/withdrawals/${withdrawalId}`),
    approve: (groupId, withdrawalId) => request(`/group-savings/${groupId}/treasury/withdrawals/${withdrawalId}/approve`, { method: 'POST' }),
    forceApprove: (groupId, withdrawalId, payload) =>
      request(`/group-savings/${groupId}/treasury/withdrawals/${withdrawalId}/force-approve`, { method: 'POST', ...(payload ? { body: toBody(payload) } : {}) }),
    reject: (groupId, withdrawalId) => request(`/group-savings/${groupId}/treasury/withdrawals/${withdrawalId}/reject`, { method: 'POST' }),
    forceReject: (groupId, withdrawalId, payload) =>
      request(`/group-savings/${groupId}/treasury/withdrawals/${withdrawalId}/force-reject`, { method: 'POST', ...(payload ? { body: toBody(payload) } : {}) }),
    disburse: (groupId, withdrawalId) => request(`/group-savings/${groupId}/treasury/withdrawals/${withdrawalId}/disburse`, { method: 'POST' }),
    forceDisburse: (groupId, withdrawalId, payload) =>
      request(`/group-savings/${groupId}/treasury/withdrawals/${withdrawalId}/force-disburse`, { method: 'POST', ...(payload ? { body: toBody(payload) } : {}) }),
    repairDisbursement: (groupId, withdrawalId, payload) =>
      request(`/group-savings/${groupId}/treasury/withdrawals/${withdrawalId}/repair-disbursement`, { method: 'POST', ...(payload ? { body: toBody(payload) } : {}) })
  },
  treasuryContributions: {
    completePayment: (groupId, transactionId, payload) =>
      request(`/group-savings/${groupId}/treasury/contributions/${transactionId}/complete-payment`, { method: 'POST', ...(payload ? { body: toBody(payload) } : {}) })
  },
  auditEvents: {
    list: (id, query) => request(withQuery(`/group-savings/${id}/audit-events`, query))
  },
  invitations: {
    list: (id, query) => request(withQuery(`/group-savings/${id}/invitations`, query)),
    create: (id, payload) => request(`/group-savings/${id}/invitations`, { method: 'POST', body: toBody(payload) }),
    update: (id, invitationId, payload) => request(`/group-savings/${id}/invitations/${invitationId}`, { method: 'PUT', body: toBody(payload) }),
    approve: (id, invitationId) => request(`/group-savings/${id}/invitations/${invitationId}/approve`, { method: 'POST' })
  },
  joinRequests: {
    list: (id, query) => request(withQuery(`/group-savings/${id}/join-requests`, query)),
    approve: (id, invitationId) => request(`/group-savings/${id}/join-requests/${invitationId}/approve`, { method: 'POST' }),
    reject: (id, invitationId) => request(`/group-savings/${id}/join-requests/${invitationId}/reject`, { method: 'POST' })
  },
  messages: {
    list: (id, query) => request(withQuery(`/group-savings/${id}/messages`, query)),
    create: (id, payload) => request(`/group-savings/${id}/messages`, { method: 'POST', body: toBody(payload) }),
    remove: (id, eventId) => request(`/group-savings/${id}/messages/${eventId}`, { method: 'DELETE' })
  },
  policy: {
    get: (id) => request(`/group-savings/${id}/policy`),
    update: (id, payload) => request(`/group-savings/${id}/policy`, { method: 'PUT', body: toBody(payload) })
  },
  policyChanges: {
    list: (id, query) => request(withQuery(`/group-savings/${id}/policy-changes`, query)),
    cancel: (groupId, policyChangeId, payload) =>
      request(`/group-savings/${groupId}/policy-changes/${policyChangeId}/cancel`, { method: 'POST', ...(payload ? { body: toBody(payload) } : {}) })
  },
  settlements: {
    distribute: (id, payload) => request(`/group-savings/${id}/settlements/distribute`, { method: 'POST', ...(payload ? { body: toBody(payload) } : {}) }),
    forceDistribute: (id, payload) => request(`/group-savings/${id}/settlements/force-distribute`, { method: 'POST', ...(payload ? { body: toBody(payload) } : {}) }),
    closeWithDeficit: (id, payload) => request(`/group-savings/${id}/settlements/close-with-deficit`, { method: 'POST', ...(payload ? { body: toBody(payload) } : {}) }),
    forceCloseWithDeficit: (id, payload) => request(`/group-savings/${id}/settlements/force-close-with-deficit`, { method: 'POST', ...(payload ? { body: toBody(payload) } : {}) })
  }
};

const registrationPolicyConfig = {
  terms: () => request('/registration-policy-config/terms', { cache: 'no-store' }, { logoutOnForbidden: false }),
  publishTerms: payload => request('/registration-policy-config/terms', {
    method: 'PUT', body: toBody(payload)
  }, { logoutOnForbidden: false }),
  get: () => request('/registration-policy-config'),
  update: (payload) => request('/registration-policy-config', { method: 'PUT', body: toBody(payload) })
};

const accountPhoneVerificationPolicyConfig = {
  get: () => request('/account-phone-verification-policy-config'),
  update: (payload) => request('/account-phone-verification-policy-config', { method: 'PUT', body: toBody(payload) })
};

const smileIdFraudBlacklistPolicy = {
  get: () => request('/kyc-smileid-fraud-blacklist-policy'),
  update: (payload) => request('/kyc-smileid-fraud-blacklist-policy', { method: 'PUT', body: toBody(payload) })
};

const rechargeCatalogSync = {
  list: () => request('/recharge-catalog-sync'),
  trigger: (providerName) => request(`/recharge-catalog-sync/${encodeURIComponent(providerName)}/trigger`, { method: 'POST' }),
  clear: (providerName) => request(`/recharge-catalog-sync/${encodeURIComponent(providerName)}/clear`, { method: 'POST' })
};

const rechargeCatalog = {
  list: (query) => request(withQuery('/recharge-catalog', query)),
  get: (offerId) => request(`/recharge-catalog/${encodeURIComponent(offerId)}`),
  getDataBundlePolicy: () => request('/recharge-catalog/data-bundle-policy'),
  updateDataBundlePolicy: (payload) => request('/recharge-catalog/data-bundle-policy', { method: 'PUT', body: toBody(payload) })
};

const rechargeOperatorAvailabilityPolicies = {
  list: (query) => request(withQuery('/recharge-operator-availability-policies', query)),
  create: (payload) => request('/recharge-operator-availability-policies', { method: 'POST', body: toBody(payload) }),
  update: (id, payload) => request(`/recharge-operator-availability-policies/${id}`, { method: 'PUT', body: toBody(payload) }),
  updateActive: (id, active) => request(`/recharge-operator-availability-policies/${id}/active`, { method: 'PATCH', body: toBody({ active: Boolean(active) }) }),
  remove: (id) => request(`/recharge-operator-availability-policies/${id}`, { method: 'DELETE' })
};

const rechargeOperatorProviderRoutes = {
  list: (query) => request(withQuery('/recharge-operator-provider-routes', query)),
  get: (id) => request(`/recharge-operator-provider-routes/${id}`),
  create: (payload) => request('/recharge-operator-provider-routes', { method: 'POST', body: toBody(payload) }),
  update: (id, payload) => request(`/recharge-operator-provider-routes/${id}`, { method: 'PUT', body: toBody(payload) }),
  updateActive: (id, active) => request(`/recharge-operator-provider-routes/${id}/active`, { method: 'PATCH', body: toBody({ active: Boolean(active) }) }),
  remove: (id) => request(`/recharge-operator-provider-routes/${id}`, { method: 'DELETE' })
};

const utilityBillCatalog = {
  list: (query) => request(withQuery('/utility-bill-catalog', query)),
  get: (id) => request(`/utility-bill-catalog/${encodeURIComponent(id)}`)
};

const utilityBillCatalogSync = {
  list: () => request('/utility-bill-catalog-sync'),
  trigger: (providerName) => request(`/utility-bill-catalog-sync/${encodeURIComponent(providerName)}/trigger`, { method: 'POST' })
};

const esimCatalogSync = {
  list: () => request('/esim-catalog-sync'),
  trigger: (providerName) => request(`/esim-catalog-sync/${encodeURIComponent(providerName)}/trigger`, { method: 'POST' })
};

const devices = {
  list: (query) => request(withQuery('/devices', query)),
  get: (deviceId) => request(`/devices/${deviceId}`),
  policy: {
    get: () => request('/devices/policy'),
    update: (payload) => request('/devices/policy', { method: 'PUT', body: toBody(payload) })
  },
  accountPolicy: {
    get: (accountId) => request(`/devices/accounts/${accountId}/policy`),
    update: (accountId, payload) => request(`/devices/accounts/${accountId}/policy`, { method: 'PUT', body: toBody(payload) })
  },
  recovery: {
    getByAccount: (accountId) => request(`/devices/accounts/${accountId}/recovery`),
    historyByAccount: (accountId, query) => request(withQuery(`/devices/accounts/${accountId}/recovery/history`, query)),
    supportApprove: (recoveryId) => request(`/devices/recovery/${recoveryId}/support-approve`, { method: 'POST' }),
    supportReject: (recoveryId, payload) => request(`/devices/recovery/${recoveryId}/support-reject`, { method: 'POST', ...(payload ? { body: toBody(payload) } : {}) })
  },
  replacementRequests: (query) => request(withQuery('/devices/replacement-requests', query)),
  revoke: (deviceId) => request(`/devices/${deviceId}/revoke`, { method: 'POST' }),
  updateLanguage: (deviceId, payload) => request(`/devices/${deviceId}/language`, { method: 'PUT', body: toBody(payload) }),
  remove: (deviceId) => request(`/devices/${deviceId}`, { method: 'DELETE' }),
  removeMany: (deviceIds) => request('/devices', { method: 'DELETE', body: toBody({ deviceIds }) })
};

const cardOrderRetries = {
  list: (query) => request(withQuery('/card-order-retries', query)),
  runNow: (id) => request(`/card-order-retries/${id}/run-now`, { method: 'POST' }),
  forceResumeVerifiedOrder: (transactionId) =>
    request(`/card-order-retries/transactions/${transactionId}/force-resume-verified-order`, { method: 'POST' }),
  markFailed: (id, reason) =>
    request(withQuery(`/card-order-retries/${id}/mark-failed`, reason ? { reason } : {}), { method: 'POST' })
};

const umemeInfrastructure = {
  get: () => request('/umeme-infrastructure', undefined, { logoutOnForbidden: false }),
  update: (payload) => request('/umeme-infrastructure', { method: 'PUT', body: toBody(payload) }, { logoutOnForbidden: false }),
  operation: (id) => request(`/umeme-infrastructure/transactions/${encodeURIComponent(id)}`),
  provider: (resource, { signal } = {}) => {
    if (!['services', 'configuration', 'portefeuille'].includes(resource)) throw new Error('Unsupported Umeme diagnostic.');
    return request(`/umeme-infrastructure/provider/${encodeURIComponent(resource)}`, { signal }, { logoutOnForbidden: false });
  }
};

const tokenSyncPath = (market, version) => {
  if (!['RW', 'CD'].includes(market)) throw new Error('Unsupported OSMOSE market.');
  if (version !== undefined && (!Number.isSafeInteger(version) || version < 0)) throw new Error('Reload browser sync status before continuing.');
  return `/osmose/markets/${encodeURIComponent(market)}/token-sync`;
};
const osmose = {
  markets: () => request('/osmose/markets', undefined, { logoutOnForbidden: false }),
  get: (market) => request(`/osmose/markets/${encodeURIComponent(market)}`, undefined, { logoutOnForbidden: false }),
  update: (market, payload) => request(`/osmose/markets/${encodeURIComponent(market)}`, { method: 'PUT', body: toBody(payload) }, { logoutOnForbidden: false }),
  credentials: (market, payload) => request(`/osmose/markets/${encodeURIComponent(market)}/credentials`, { method: 'PUT', body: toBody(payload) }, { logoutOnForbidden: false }),
  credentialReminders: (market) => request(`/osmose/markets/${encodeURIComponent(market)}/credential-reminders`, undefined, { logoutOnForbidden: false }),
  updateCredentialReminders: (market, payload) => request(`/osmose/markets/${encodeURIComponent(market)}/credential-reminders`, { method: 'PUT', body: toBody(payload) }, { logoutOnForbidden: false }),
  tokenSync: (market, { signal } = {}) => request(tokenSyncPath(market), { signal }, { logoutOnForbidden: false }),
  issueTokenSyncKey: (market, payload, { signal } = {}) => {
    const path = tokenSyncPath(market, payload?.version);
    if (!Number.isSafeInteger(payload?.version) || payload.version < 0) throw new Error('Reload browser sync status before continuing.');
    const subject = payload.expectedSubject;
    if (subject !== undefined && (typeof subject !== 'string' || subject.trim().length > 255 || /[\x00-\x1f\x7f]/.test(subject))) throw new Error('Invalid trusted subject.');
    return request(`${path}/key`, { method: 'POST', body: toBody({ version: payload.version, ...(subject?.trim() ? { expectedSubject: subject.trim() } : {}) }), signal }, { logoutOnForbidden: false });
  },
  revokeTokenSyncKey: (market, version, { signal } = {}) => {
    const path = tokenSyncPath(market, version);
    if (!Number.isSafeInteger(version) || version < 0) throw new Error('Reload browser sync status before continuing.');
    return request(`${path}/key?version=${encodeURIComponent(version)}`, { method: 'DELETE', signal }, { logoutOnForbidden: false });
  },
  check: (market) => request(`/osmose/markets/${encodeURIComponent(market)}/check`, { method: 'POST' }, { logoutOnForbidden: false }),
  mappings: (market) => request(`/osmose/markets/${encodeURIComponent(market)}/mappings`, undefined, { logoutOnForbidden: false }),
  saveMapping: (market, payload) => request(`/osmose/markets/${encodeURIComponent(market)}/mappings`, { method: 'PUT', body: toBody(payload) }, { logoutOnForbidden: false }),
  operation: (id) => request(`/osmose/transactions/${encodeURIComponent(id)}`, undefined, { logoutOnForbidden: false }),
  refetch: (id) => request(`/osmose/transactions/${encodeURIComponent(id)}/refetch`, { method: 'POST' }, { logoutOnForbidden: false })
};

const cardStatusMessages = {
  get: () => request('/card-status-messages', undefined, { logoutOnForbidden: false }),
  publish: payload => request('/card-status-messages', { method: 'PUT', body: toBody(payload) }, { logoutOnForbidden: false }),
  history: before => request('/card-status-messages/history' + (before ? '?before=' + encodeURIComponent(before) : ''), undefined, { logoutOnForbidden: false })
};

const cardPolicyConfig = {
  get: () => request('/card-policy-config'),
  update: (payload) => request('/card-policy-config', { method: 'PUT', body: toBody(payload) })
};

const cardHolderCountryPolicies = {
  list: () => request('/card-holder-country-policies'),
  get: (countryCode) => request(`/card-holder-country-policies/${encodeURIComponent(countryCode)}`),
  update: (countryCode, payload) =>
    request(`/card-holder-country-policies/${encodeURIComponent(countryCode)}`, { method: 'PUT', body: toBody(payload) }),
  remove: (countryCode) => request(`/card-holder-country-policies/${encodeURIComponent(countryCode)}`, { method: 'DELETE' })
};

const receipts = {
  report: () => request('/receipts/report'),
  backfill: ({ dryRun = true, mode } = {}) =>
    request(withQuery('/receipts/backfill', { dryRun: String(Boolean(dryRun)), ...(mode ? { mode } : {}) }), { method: 'POST' })
};

const auditLogs = {
  list: (query) => request(withQuery('/audit-logs', query))
};

const liquibase = {
  listChangelogs: (query) => request(withQuery('/liquibase/changelogs', query))
};

const loans = {
  list: (query) => request(withQuery('/loans', query)),
  get: (id) => request(`/loans/${id}`),
  approve: (id, payload) => request(`/loans/${id}/approve`, { method: 'PUT', body: toBody(payload) }),
  reject: (id, payload) => request(`/loans/${id}/reject`, { method: 'PUT', body: toBody(payload) }),
  directCredit: (payload) => request('/loans/direct-credit', { method: 'POST', body: toBody(payload) }),
  policyConfig: {
    get: () => request('/loan-policy-config'),
    update: (payload) => request('/loan-policy-config', { method: 'PUT', body: toBody(payload) }),
    runDailyPenalties: (query) => request(withQuery('/loan-policy-config/run-daily-penalties', query), { method: 'POST' })
  },
  archivedPending: {
    list: (query) => request(withQuery('/archived-pending-loans', query)),
    upsert: (payload) => request('/archived-pending-loans', { method: 'POST', body: toBody(payload) }),
    upload: (file) => {
      const formData = new FormData();
      formData.append('file', file);
      return request('/archived-pending-loans/upload', {
        method: 'POST',
        body: formData
      });
    },
    remove: (id) => request(`/archived-pending-loans/${id}`, { method: 'DELETE' })
  }
};

const cards = {
  exportActiveCsv: (scope, { signal } = {}) => request(withQuery('/cards/exports/active.csv', { scope }), { method: 'GET', headers: { Accept: 'text/csv' }, signal }, { logoutOnForbidden: false }),
  list: (query) => request(withQuery('/cards', query)),
  get: (id) => request(`/cards/${id}`),
  providerDetails: (id) => request(`/cards/${id}/provider-details`),
  providerTransactions: (id, query) => request(withQuery(`/cards/${id}/provider-transactions`, query)),
  issue: (payload) => request('/cards/issue', { method: 'POST', body: toBody(payload) }),
  reconcile: (payload) => request('/cards/reconcile', { method: 'POST', body: toBody(payload) }),
  fund: (id, payload) => request(`/cards/${id}/fund`, { method: 'POST', body: toBody(payload) }),
  withdraw: (id, payload) => request(`/cards/${id}/withdraw`, { method: 'POST', body: toBody(payload) }),
  create: (payload) => request('/cards', { method: 'POST', body: toBody(payload) }),
  update: (id, payload) => request(`/cards/${id}`, { method: 'PUT', body: toBody(payload) }),
  remove: (id) => request(`/cards/${id}`, { method: 'DELETE' }),
  block: (id) => request(`/cards/${id}/block`, { method: 'POST' }),
  unblock: (id) => request(`/cards/${id}/unblock`, { method: 'POST' })
};

const webhookEvents = {
  ...crud('webhook-events'),
  retry: (id) => request(`/webhook-events/${id}/retry`, { method: 'POST' })
};

const outboxResource = (resource) => ({
  list: (query) => request(withQuery(`/outbox/${resource}`, query)),
  get: (id) => request(`/outbox/${resource}/${id}`),
  retry: (id, payload) => request(`/outbox/${resource}/${id}/retry`, { method: 'POST', ...(payload ? { body: toBody(payload) } : {}) }),
  cancel: (id, payload) => request(`/outbox/${resource}/${id}/cancel`, { method: 'POST', ...(payload ? { body: toBody(payload) } : {}) }),
  markFailed: (id, payload) => request(`/outbox/${resource}/${id}/mark-failed`, { method: 'POST', ...(payload ? { body: toBody(payload) } : {}) })
});

const outbox = {
  events: outboxResource('events'),
  notifications: outboxResource('notifications'),
  webhooks: outboxResource('webhooks')
};

const cardHolders = {
  ...crud('card-holders'),
  registerSync: (payload) => requestWithTimeout('/card-holders/register-sync', { method: 'POST', body: toBody(payload) }, 70000),
  reset: (id) => request(`/card-holders/${id}/reset`, { method: 'POST' }),
  resetProvider: (cardHolderId, cardProviderId) => request(`/card-holders/${cardHolderId}/providers/${cardProviderId}/reset`, { method: 'POST' })
};

const cryptoQuotes = {
  quote: (query) => request(withQuery('/cryptos/quote', query))
};

const maplerad = {
  currencies: () => request('/maplerad/currencies'),
  bankCodes: (query) => request(withQuery('/maplerad/bank-codes', query)),
  syncBankCodes: (query) => request(withQuery('/maplerad/bank-codes/sync', query), { method: 'POST' }),
  creditSandboxWallet: (payload) => request('/maplerad/test-wallet/credit', { method: 'POST', body: toBody(payload) })
};

const apiCrudResources = {
  adminLoanDecisions: crud('admin-loan-decisions'),
  loanInstallments: crud('loan-installments'),
  loanInstallmentPayments: crud('loan-installment-payments'),
  accountBalances: crud('account-balances'),
  accountBalanceActivities: crud('account-balance-activities'),
  fiatWalletActivities: crud('fiat-wallet-activities'),
  accountTransfers: crud('account-transfers'),
  users: crud('users'),
  contacts: crud('contacts'),
  addresses: crud('addresses'),
  paymentMethods: catalogCrud('payment-methods'),
  paymentMethodStatusOverrides: crud('payment-method-status-overrides'),
  paymentProviders: { ...crud('payment-providers'), options: (query) => allCatalogPages('payment-providers', query) },
  paymentMethodPaymentProviders: {
    ...catalogCrud('payment-method-payment-providers', 'payment-methods'),
    coverage: (query) => request(withQuery('/payment-method-payment-providers/coverage', query))
  },
  paymentMethodCryptoNetworks: { ...crud('payment-method-crypto-networks'), options: (query) => allCatalogPages('payment-method-crypto-networks', query) },
  paymentMethodActionConfigs: {
    ...crud('payment-method-action-configs'),
    listAll: (query) => allCatalogPages('payment-method-action-configs', query)
  },
  transactionActions: {
    // This endpoint enumerates every Action, including disabled and inherited settings.
    // Only the codes are relevant when choosing a payment rule.
    options: async () => {
      const settings = await featureFlags.crossBorderActions();
      return settings.filter(item => typeof item?.action === 'string' && /^[A-Z][A-Z0-9_]*$/.test(item.action))
        .map(({ action }) => ({ action }));
    }
  },
  feeConfigs: {
    ...crud('fee-configs'),
    batchUpdateProvider: (paymentProviderId, payload) =>
      request(`/fee-configs/providers/${encodeURIComponent(paymentProviderId)}/batch`, { method: 'PUT', body: toBody(payload) }),
    syncPawapay: (payload) => request('/fee-configs/pawapay/sync', { method: 'POST', body: toBody(payload) })
  },
  serviceFeeConfigs: {
    ...crud('service-fee-configs', { logoutOnForbidden: false }),
    // Old backends may ignore unknown JSON fields. Never send a merchant override to a legacy create route.
    create: (payload) => crud(payload.audience && payload.audience !== 'STANDARD' ? 'service-fee-configs/merchant' : 'service-fee-configs', { logoutOnForbidden: false }).create(payload)
  },
  serviceFeeProducts: {
    options: (type) => {
      if (type === 'BILL_PRODUCT_PROVIDER') return catalogCrud('bill-product-bill-providers', 'bill-products').options();
      if (type === 'BILL_PRODUCT') return catalogCrud('bill-products').options();
      const resources = { CARD_PRODUCT_PROVIDER: 'card-product-card-providers', BILL_PRODUCT_PROVIDER: 'bill-product-bill-providers', BILL_PRODUCT: 'bill-products', BILL_PROVIDER: 'bill-providers', CRYPTO_PRODUCT: 'crypto-products', CRYPTO_PAIR: 'crypto-products', CURRENCY_PAIR: 'currency-products', ESIM_PRODUCT: 'esim-products' };
      if (!resources[type]) return Promise.resolve([]);
      return allCatalogPages(resources[type]);
    }
  },
  kycCaps: crud('kyc-caps'),
  reloadlyOperatorAmounts: crud('reloadly-operator-amounts'),
  billProducts: catalogCrud('bill-products'),
  billProviders: { ...crud('bill-providers'), options: (query) => allCatalogPages('bill-providers', query) },
  umemeInfrastructure,
  osmose,
  billProductBillProviders: {
    ...catalogCrud('bill-product-bill-providers', 'bill-products'),
    listAll: () => allCatalogPages('bill-product-bill-providers'),
    searchZenditGroupedBillers: (query) => request(withQuery('/bill-product-bill-providers/zendit/grouped-billers', query)),
    previewCegawebCatalog: (id, payload) => request(`/bill-product-bill-providers/${encodeURIComponent(id)}/cegaweb-catalog/preview`, { method: 'POST', body: toBody(payload) }),
    syncCegawebCatalog: (id, payload) => request(`/bill-product-bill-providers/${encodeURIComponent(id)}/cegaweb-catalog/sync`, { method: 'POST', body: toBody(payload) })
  },
  billProductBillProviderOptions: crud('bill-product-bill-provider-options'),
  billProductBillProviderOffers: crud('bill-product-bill-provider-offers'),
  billProductBillProviderOfferOptions: crud('bill-product-bill-provider-offer-options'),
  rechargeProviderRouting: crud('recharge-provider-routing'),
  billPaymentIntents: crud('bill-payment-intents', { logoutOnForbidden: false }),
  cardProducts: crud('card-products'),
  cardProviders: {
    ...crud('card-providers'),
    bridgecardIssuingWalletBalance: () => request('/card-providers/bridgecard/issuing-wallet-balance')
  },
  cardProductCardProviders: {
    ...crud('card-product-card-providers', { parseJson: parseCardPurchasePriceJson }),
    options: () => allCatalogPages('card-product-card-providers', undefined, { parseJson: parseCardPurchasePriceJson }),
    metadataDefaults: () => request('/card-product-card-providers/metadata/defaults')
  },
  cardHolders,
  cardActivities: crud('card-activities', { parseJson: parseAdminCardFeeJson }),
  cardPurchaseIntents: crud('card-purchase-intents'),
  paymentRequests: {
    ...crud('payment-requests'),
    recomputeLifecycle: (id) => request(`/payment-requests/${id}/recompute-lifecycle`, { method: 'POST' }),
    walletSettlementPolicy: {
      get: () => request('/payment-requests/wallet-settlement-policy'),
      update: (payload) => request('/payment-requests/wallet-settlement-policy', { method: 'PUT', body: toBody(payload) })
    }
  },
  paymentRequestItems: crud('payment-request-items'),
  paymentRequestPayments: crud('payment-request-payments'),
  countries: { ...crud('countries'), options: () => allCatalogPages('countries') },
  provinces: crud('provinces'),
  territories: crud('territories'),
  municipalities: crud('municipalities'),
  cryptoNetworks: { ...crud('crypto-networks'), options: (query) => allCatalogPages('crypto-networks', query) },
  cryptoProducts: { ...crud('crypto-products'), options: (query) => allCatalogPages('crypto-products', query) },
  cryptoProductCryptoNetworks: { ...crud('crypto-product-crypto-networks'), options: (query) => allCatalogPages('crypto-product-crypto-networks', query) },
  cryptoProviderWalletConfigs: {
    list: (query) => crud('crypto-provider-wallet-configs').list(query),
    get: (id) => crud('crypto-provider-wallet-configs').get(id),
    create: (payload) => crud('crypto-provider-wallet-configs').create(payload),
    update: (id, payload) => crud('crypto-provider-wallet-configs').update(id, payload)
  },
  currencyProducts: {
    ...crud('currency-products'),
    options: (query) => allCatalogPages('currency-products', query),
    walletOptions: () => allCatalogPages('currency-products', { active: true, walletEnabled: true }),
    getDefaultBankAccount: (id) => request(`/currency-products/${id}/bank-account-default`),
    updateDefaultBankAccount: (id, payload) => request(`/currency-products/${id}/bank-account-default`, { method: 'PUT', body: toBody(payload) }),
    removeDefaultBankAccount: (id) => request(`/currency-products/${id}/bank-account-default`, { method: 'DELETE' })
  },
  bankAccounts: {
    create: (payload) => request('/bank-accounts', { method: 'POST', body: toBody(payload) }),
    listOrders: (query) => request(withQuery('/bank-accounts/orders', query)),
    getOrder: (transactionId) => request(`/bank-accounts/orders/${transactionId}`),
    completeOrder: (transactionId, payload) =>
      request(`/bank-accounts/orders/${transactionId}/complete`, { method: 'POST', ...(payload ? { body: toBody(payload) } : {}) }),
    cancelOrder: (transactionId, payload) =>
      request(`/bank-accounts/orders/${transactionId}/cancel`, { method: 'POST', ...(payload ? { body: toBody(payload) } : {}) })
  },
  providerFxPolicies: crud('provider-fx-policies'),
  walletMigrations: {
    legacyUsdLatest: () => request('/wallet-migrations/legacy-usd/latest'),
    legacyUsdOverrides: (query) => request(withQuery('/wallet-migrations/legacy-usd/overrides', query))
  },
  estimatedProcessingTimes: crud('estimated-processing-times'),
  fiatExchangeRates: {
    ...crud('fiat-exchange-rates'),
    syncMaplerad: () => request('/fiat-exchange-rates/sync/maplerad', { method: 'POST' }),
    previewConversion: (payload) => request('/fiat-exchange-rates/preview-conversion', { method: 'POST', body: toBody(payload) })
  },
  cryptoQuotes,
  cryptoWallets: {
    ...crud('crypto-wallets'),
    credit: (walletId, payload) => request(`/crypto-wallets/${walletId}/credit`, { method: 'POST', body: toBody(payload) })
  },
  fiatWallets: {
    ...crud('fiat-wallets'),
    activities: (walletId, query) => request(withQuery(`/fiat-wallets/${walletId}/activities`, query))
  },
  cryptoInvoices: crud('crypto-invoices'),
  cryptoPriceHistory: crud('crypto-price-history'),
  savingProducts: crud('saving-products'),
  savings: {
    ...crud('savings'),
    forceClose: (id, payload) => request(`/savings/${id}/force-close`, { method: 'POST', body: toBody(payload) }),
    reopen: (id, payload) => request(`/savings/${id}/reopen`, { method: 'POST', body: toBody(payload) }),
    approveEarlyWithdrawal: (id, payload) => request(`/savings/${id}/approve-early-withdrawal`, { method: 'POST', body: toBody(payload) }),
    revokeEarlyWithdrawal: (id, payload) => request(`/savings/${id}/revoke-early-withdrawal`, { method: 'POST', body: toBody(payload) })
  },
  savingActivities: crud('saving-activities'),
  blacklist: crud('blacklist'),
  previousDebts: crud('previous-debts'),
  untrustedBorrowers: {
    ...crud('untrusted-borrowers'),
    removeByEmail: (email) => request(`/untrusted-borrowers/by-email/${encodeURIComponent(email)}`, { method: 'DELETE' })
  },
  loanProducts: crud('loan-products'),
  beneficiaries: crud('beneficiaries'),
  beneficiaryPaymentMethods: crud('beneficiary-payment-methods'),
  providerTokens: crud('provider-tokens'),
  cegaWebTokens: crud('cega-web-tokens'),
  cegawebProfiles: crud('cegaweb-profiles'),
  stripeCustomers: crud('stripe-customers'),
  airtimeProviders: crud('airtime-providers'),
  airtimeOperatorFeatureFlagOverrides: crud('airtime-operator-feature-flag-overrides'),
  esimProviders: crud('esim-providers'),
  esimProducts: crud('esim-products'),
  esims: crud('esims'),
  announcements: crud('announcements', { logoutOnForbidden: false }),
  webhookEvents,
  kycJobs: crud('kyc-jobs')
};

const campaignResponse = (text, response) => {
  const body = JSON.parse(text);
  if (!body || typeof body !== 'object' || Array.isArray(body)) return body;
  const location = response.headers.get('Location');
  const retry = response.headers.get('Retry-After');
  const delay = retry == null ? null : /^\d+$/.test(retry.trim()) ? Number(retry) : Math.ceil((Date.parse(retry) - Date.now()) / 1000);
  const id = location?.match(/\/notifications\/push-campaign\/([^/?#]+)$/)?.[1];
  return { ...body, ...(!body.campaignId && id ? { campaignId: decodeURIComponent(id) } : {}), ...(location ? { statusUrl: location } : {}), ...(Number.isFinite(delay) && delay > 0 ? { pollAfterSeconds: delay } : {}) };
};

const notifications = {
  pushTest: (payload) => request('/notifications/push-test', { method: 'POST', body: toBody(payload) }, { logoutOnForbidden: false }),
  emailTest: (payload) => request('/notifications/email-test', { method: 'POST', body: toBody(payload) }),
  createPushCampaign: (payload) => request('/notifications/push-campaign', { method: 'POST', body: toBody(payload) }, { logoutOnForbidden: false, parseJson: campaignResponse }),
  createAnonymousPushCampaign: (payload) => request('/notifications/anonymous-push-campaign', { method: 'POST', body: toBody(payload) }, { logoutOnForbidden: false, parseJson: campaignResponse }),
  getPushCampaign: (campaignId) => request(`/notifications/push-campaign/${encodeURIComponent(campaignId)}`, undefined, { logoutOnForbidden: false }),
  listPushCampaigns: (query) => request(withQuery('/notifications/push-campaigns', query), undefined, { logoutOnForbidden: false }),
  deletePushCampaign: (campaignId, campaignType) => request(withQuery(`/notifications/push-campaigns/${encodeURIComponent(campaignId)}`, new URLSearchParams({ campaignType })), { method: 'DELETE' }, { logoutOnForbidden: false }),
  listAnonymousInstalls: (query) => request(withQuery('/notifications/anonymous-installs', query)),
  getAnnouncementEventPolicy: () => request('/notifications/announcement-event-policy'),
  updateAnnouncementEventPolicy: (payload) => request('/notifications/announcement-event-policy', { method: 'PUT', body: toBody(payload) })
};

const notificationDefaultChannels = {
  list: () => request('/notification-default-channels'),
  update: (payload) => request('/notification-default-channels', { method: 'PUT', body: toBody(payload) })
};

const notificationDeliveryPolicy = {
  get: () => request('/notification-delivery-policy'),
  update: (payload) => request('/notification-delivery-policy', { method: 'PUT', body: toBody(payload) })
};

const serviceVisibilityPolicies = {
  list: () => request('/service-visibility-policies', undefined, { logoutOnForbidden: false }),
  update: (key, payload) => request('/service-visibility-policies/' + encodeURIComponent(key), { method: 'PUT', body: toBody(payload) }, { logoutOnForbidden: false }),
  listOverrides: (key, query) => request(withQuery('/service-visibility-policies/' + encodeURIComponent(key) + '/overrides', query), undefined, { logoutOnForbidden: false }),
  getOverride: (key, accountId) => request('/service-visibility-policies/' + encodeURIComponent(key) + '/overrides/' + encodeURIComponent(accountId), undefined, { logoutOnForbidden: false }),
  getOverrideByEmail: (key, email) => request(withQuery('/service-visibility-policies/' + encodeURIComponent(key) + '/overrides/by-email', { email }), undefined, { logoutOnForbidden: false }),
  saveOverride: (key, accountId, payload) => request('/service-visibility-policies/' + encodeURIComponent(key) + '/overrides/' + encodeURIComponent(accountId), { method: 'PUT', body: toBody(payload) }, { logoutOnForbidden: false }),
  removeOverride: (key, accountId, version) => request(withQuery('/service-visibility-policies/' + encodeURIComponent(key) + '/overrides/' + encodeURIComponent(accountId), { version }), { method: 'DELETE' }, { logoutOnForbidden: false })
};

const customerServiceVisibilityPolicy = {
  get: () => request('/customer-service-visibility-policy', undefined, { logoutOnForbidden: false }),
  update: (payload) => request('/customer-service-visibility-policy', { method: 'PUT', body: toBody(payload) }, { logoutOnForbidden: false })
};

const whatsappTemplateCatalog = {
  list: (query) => request(withQuery('/whatsapp-template-catalog', query)),
  get: (id) => request(`/whatsapp-template-catalog/${encodeURIComponent(id)}`),
  create: (payload) => request('/whatsapp-template-catalog', { method: 'POST', body: toBody(payload) }),
  update: (id, payload) => request(`/whatsapp-template-catalog/${encodeURIComponent(id)}`, { method: 'PUT', body: toBody(payload) }),
  submitToMeta: (id) => request(`/whatsapp-template-catalog/${encodeURIComponent(id)}/meta-submit`, { method: 'POST' }),
  updateInMeta: (id) => request(`/whatsapp-template-catalog/${encodeURIComponent(id)}/meta-update`, { method: 'POST' }),
  submitBatchToMeta: (payload) => request('/whatsapp-template-catalog/meta-submit-batch', { method: 'POST', body: toBody(payload) }),
  updateBatchInMeta: (payload) => request('/whatsapp-template-catalog/meta-update-batch', { method: 'POST', body: toBody(payload) }),
  remove: (id) => request(`/whatsapp-template-catalog/${encodeURIComponent(id)}`, { method: 'DELETE' })
};

const whatsappTemplatePolicy = {
  get: () => request('/whatsapp-template-policy'),
  update: (payload) => request('/whatsapp-template-policy', { method: 'PUT', body: toBody(payload) })
};

const whatsappMessageDeliveries = {
  list: (query) => request(withQuery('/whatsapp-message-deliveries', query)),
  get: (id) => request(`/whatsapp-message-deliveries/${encodeURIComponent(id)}`)
};

const walletCurrencyAudit = {
  violations: (query) => request(withQuery('/wallet-currency-audit/violations', query)),
  reviewViolation: (transactionId, payload) =>
    request(`/wallet-currency-audit/violations/${encodeURIComponent(transactionId)}/review`, { method: 'PUT', body: toBody(payload) }),
  clearViolationReview: (transactionId) =>
    request(`/wallet-currency-audit/violations/${encodeURIComponent(transactionId)}/review`, { method: 'DELETE' })
};

const paymentRequestTypeSettings = {
  list: () => request('/payment-request-type-settings'),
  update: (type, payload) => request(`/payment-request-type-settings/${type}`, { method: 'PUT', body: toBody(payload) })
};

const notificationProviders = {
  list: () => request('/notification-providers'),
  setActive: (payload) => request('/notification-providers/active', { method: 'PUT', body: toBody(payload) }),
  create: (payload) => request('/notification-providers', { method: 'POST', body: toBody(payload) })
};

const referralCampaigns = {
  list: (query) => request(withQuery('/referral-campaigns', query)),
  get: (id) => request(`/referral-campaigns/${id}`),
  getReferralPrompt: (id) => request(`/referral-campaigns/${encodeURIComponent(id)}`, undefined, { logoutOnForbidden: false }),
  updateReferralPrompt: (id, payload) => request(`/referral-campaigns/${encodeURIComponent(id)}/referral-prompt`, { method: 'PUT', body: toBody(payload) }, { logoutOnForbidden: false }),
  create: (payload) => request('/referral-campaigns', { method: 'POST', body: toBody(payload) }),
  update: (id, payload) => request(`/referral-campaigns/${id}`, { method: 'PUT', body: toBody(payload) }),
  inviterRules: (campaignId, query) => request(withQuery(`/referral-campaigns/${campaignId}/inviter-rules`, query)),
  getInviterRule: (campaignId, inviterAccountId) => request(`/referral-campaigns/${campaignId}/inviter-rules/${inviterAccountId}`),
  upsertInviterRule: (campaignId, inviterAccountId, payload) =>
    request(`/referral-campaigns/${campaignId}/inviter-rules/${inviterAccountId}`, { method: 'PUT', body: toBody(payload) }),
  deleteInviterRule: (campaignId, inviterAccountId) => request(`/referral-campaigns/${campaignId}/inviter-rules/${inviterAccountId}`, { method: 'DELETE' }),
  activate: (id) => request(`/referral-campaigns/${id}/activate`, { method: 'POST' }),
  pause: (id) => request(`/referral-campaigns/${id}/pause`, { method: 'POST' }),
  archive: (id) => request(`/referral-campaigns/${id}/archive`, { method: 'POST' })
};

const referrals = {
  analytics: (query) => request(withQuery('/referrals/analytics', query)),
  reviewQueue: (query) => request(withQuery('/referrals/review-queue', query)),
  createBinding: (payload) => request('/referrals/bindings', { method: 'POST', body: toBody(payload) }),
  approveReward: (rewardId, payload) => request(`/referrals/rewards/${rewardId}/approve`, { method: 'POST', body: toBody(payload) }),
  rejectReward: (rewardId, payload) => request(`/referrals/rewards/${rewardId}/reject`, { method: 'POST', body: toBody(payload) }),
  reverseReward: (rewardId, payload) => request(`/referrals/rewards/${rewardId}/reverse`, { method: 'POST', body: toBody(payload) }),
  removeReward: (rewardId, query) => request(withQuery(`/referrals/rewards/${rewardId}`, query), { method: 'DELETE' }),
  reissueReward: (rewardId, payload) => request(`/referrals/rewards/${rewardId}/reissue`, { method: 'POST', body: toBody(payload) }),
  recomputeReward: (rewardId, payload) => request(`/referrals/rewards/${rewardId}/recompute`, { method: 'POST', body: toBody(payload) }),
  account: (accountId, query) => request(withQuery(`/referrals/accounts/${accountId}`, query)),
  accountByEmail: (email, query) => request(withQuery('/referrals/accounts/by-email', { email, ...(query || {}) })),
  clearAccountRewards: (accountId, payload) => request(`/referrals/accounts/${accountId}/rewards/clear`, { method: 'POST', body: toBody(payload) }),
  accountRewardRules: {
    list: (query) => request(withQuery('/referrals/account-reward-rules', query)),
    get: (ruleId) => request(`/referrals/account-reward-rules/${ruleId}`),
    create: (payload) => request('/referrals/account-reward-rules', { method: 'POST', body: toBody(payload) }),
    update: (ruleId, payload) => request(`/referrals/account-reward-rules/${ruleId}`, { method: 'PUT', body: toBody(payload) }),
    upsert: (payload) => request('/referrals/account-reward-rules', { method: 'PUT', body: toBody(payload) }),
    enable: (ruleId) => request(`/referrals/account-reward-rules/${ruleId}/enable`, { method: 'POST' }),
    disable: (ruleId) => request(`/referrals/account-reward-rules/${ruleId}/disable`, { method: 'POST' }),
    remove: (ruleId) => request(`/referrals/account-reward-rules/${ruleId}`, { method: 'DELETE' })
  },
  exportRewardLedgerCsv: (query, { signal } = {}) => request(withQuery('/referrals/exports/reward-ledger.csv', query), { signal })
};

const bankDepositProofs = {
  list: (query) => request(withQuery('/bank-deposit-proofs', query)),
  create: (payload) => request('/bank-deposit-proofs', { method: 'POST', body: toBody(payload) }),
  createMultipart: ({ data, file }) => {
    const formData = new FormData();
    const payload = typeof data === 'string' ? data : JSON.stringify(data);
    const dataPart = typeof Blob !== 'undefined' ? new Blob([payload], { type: 'application/json' }) : payload;
    formData.append('data', dataPart);
    if (file) {
      formData.append('file', file);
    }
    return request('/bank-deposit-proofs', { method: 'POST', body: formData });
  },
  credit: (id, payload) =>
    request(`/bank-deposit-proofs/${id}/credit`, { method: 'POST', ...(payload ? { body: toBody(payload) } : {}) })
};

const qa = {
  stubFailureModes: () => request('/qa/stub-failure-modes')
};

const checkoutIpBlocks = {
  list: (query) => request(withQuery('/commerce/checkout-ip-blocks', query), undefined, { logoutOnForbidden: false }),
  block: (payload) => request('/commerce/checkout-ip-blocks', { method: 'POST', body: toBody(payload) }, { logoutOnForbidden: false }),
  unblock: (ipAddress) => request(withQuery('/commerce/checkout-ip-blocks', new URLSearchParams({ ipAddress })), { method: 'DELETE' }, { logoutOnForbidden: false })
};

const commerceStores = {
  list: (query) => request(withQuery('/commerce/stores', query)),
  get: (storeId) => request(`/commerce/stores/${encodeURIComponent(storeId)}`, undefined, { logoutOnForbidden: false }),
  getPosReport: (storeId, query) =>
    request(withQuery(`/commerce/stores/${encodeURIComponent(storeId)}/reports/pos`, query)),
  listPosOrders: (storeId, query) =>
    request(withQuery(`/commerce/stores/${encodeURIComponent(storeId)}/pos/orders`, query)),
  listCustomers: (storeId, query) =>
    request(withQuery(`/commerce/stores/${encodeURIComponent(storeId)}/customers`, query)),
  updateVerification: (storeId, payload) =>
    request(`/commerce/stores/${encodeURIComponent(storeId)}/verification`, { method: 'PATCH', body: toBody(payload) }),
  updateMarketplace: (storeId, payload) =>
    request(`/commerce/stores/${encodeURIComponent(storeId)}/marketplace`, { method: 'PATCH', body: toBody(payload) }),
  restore: (storeId) => request(`/commerce/stores/${encodeURIComponent(storeId)}/restore`, { method: 'POST' })
};

const commerceProducts = {
  list: (query) => request(withQuery('/commerce/products', query)),
  get: (productId) => request(`/commerce/products/${encodeURIComponent(productId)}`, undefined, { logoutOnForbidden: false }),
  updateMarketplace: (productId, payload) =>
    request(`/commerce/products/${encodeURIComponent(productId)}/marketplace`, { method: 'PATCH', body: toBody(payload) })
};

const commerceSettlementPolicy = {
  get: () => request('/commerce/settlement-policy'),
  update: (payload) => request('/commerce/settlement-policy', { method: 'PUT', body: toBody(payload) }),
  getAccount: (accountId) => request(`/commerce/accounts/${encodeURIComponent(accountId)}/settlement-policy`),
  updateAccount: (accountId, payload) =>
    request(`/commerce/accounts/${encodeURIComponent(accountId)}/settlement-policy`, { method: 'PUT', body: toBody(payload) }),
  removeAccount: (accountId) => request(`/commerce/accounts/${encodeURIComponent(accountId)}/settlement-policy`, { method: 'DELETE' })
};

const commerceMarketplaceRankingPolicy = {
  get: () => request('/commerce/marketplace-ranking-policy'),
  update: (payload) => request('/commerce/marketplace-ranking-policy', { method: 'PUT', body: toBody(payload) })
};

const businessApiSandbox = {
  list: (query) => request(withQuery('/business-api/sandbox/transactions', query), undefined, { logoutOnForbidden: false }),
  get: (reference) => request(`/business-api/sandbox/transactions/${encodeURIComponent(reference)}`, undefined, { logoutOnForbidden: false })
};

const mobileMoneyCountryRequest = (path = '', init) => request(`/business-api/mobile-money-countries${path}`, init, { logoutOnForbidden: false });
const businessApiMobileMoneyCountries = {
  get: () => mobileMoneyCountryRequest(),
  update: (payload) => mobileMoneyCountryRequest('', { method: 'PUT', body: toBody(payload) }),
  getAccount: (accountId) => mobileMoneyCountryRequest(`/accounts/${encodeURIComponent(accountId)}`),
  updateAccount: (accountId, payload) => mobileMoneyCountryRequest(`/accounts/${encodeURIComponent(accountId)}`, { method: 'PUT', body: toBody(payload) }),
  resetAccount: (accountId) => mobileMoneyCountryRequest(`/accounts/${encodeURIComponent(accountId)}`, { method: 'DELETE' })
};

const businesses = {
  list: (query) => request(withQuery('/businesses', query)),
  get: (businessId) => request(`/businesses/${encodeURIComponent(businessId)}`, undefined, { logoutOnForbidden: false }),
  updateStatus: (businessId, payload) =>
    request(`/businesses/${encodeURIComponent(businessId)}/status`, { method: 'PATCH', body: toBody(payload) }, { logoutOnForbidden: false }),
  updateKybStatus: (businessId, payload) =>
    request(`/businesses/${encodeURIComponent(businessId)}/kyb-status`, { method: 'PATCH', body: toBody(payload) }, { logoutOnForbidden: false }),
  updateApiLivePayments: (businessId, payload) =>
    request(`/businesses/${encodeURIComponent(businessId)}/api-live-payments`, { method: 'PUT', body: toBody(payload) }, { logoutOnForbidden: false }),
  resetApiLivePayments: (businessId) =>
    request(`/businesses/${encodeURIComponent(businessId)}/api-live-payments`, { method: 'DELETE' }, { logoutOnForbidden: false }),
  apiKeys: {
    list: (businessId) => request(`/businesses/${encodeURIComponent(businessId)}/api-keys`),
    revoke: (businessId, keyId) => request(`/businesses/${encodeURIComponent(businessId)}/api-keys/${encodeURIComponent(keyId)}`, { method: 'DELETE' })
  }
};

const resellerRequest = (path, init) => request(`/resellers${path}`, init, { logoutOnForbidden: false });
const resellerConfiguration = (name) => ({
  list: (accountId) => resellerRequest(withQuery(`/${name}`, accountId == null ? undefined : { accountId })),
  create: (payload) => resellerRequest(`/${name}`, { method: 'POST', body: toBody(payload) }),
  update: (id, payload) => resellerRequest(`/${name}/${encodeURIComponent(id)}`, { method: 'PUT', body: toBody(payload) }),
  remove: (id, version) => resellerRequest(withQuery(`/${name}/${encodeURIComponent(id)}`, { version }), { method: 'DELETE' })
});
const billPaymentCurrencyRules = {
  list: (query) => request(withQuery('/bill-payment-currency-rules', query), undefined, { logoutOnForbidden: false }),
  options: () => request('/bill-payment-currency-rules/options', undefined, { logoutOnForbidden: false }),
  get: (id) => request('/bill-payment-currency-rules/' + encodeURIComponent(id), undefined, { logoutOnForbidden: false }),
  create: (payload) => request('/bill-payment-currency-rules', { method: 'POST', body: toBody(payload) }, { logoutOnForbidden: false }),
  update: (id, payload) => request('/bill-payment-currency-rules/' + encodeURIComponent(id), { method: 'PUT', body: toBody(payload) }, { logoutOnForbidden: false })
};

const resellers = {
  analytics: {
    options: (signal) => resellerRequest('/analytics/options', { signal }),
    directory: (query, signal) => resellerRequest(withQuery('/analytics', query), { signal }),
    summary: (query, signal) => resellerRequest(withQuery('/analytics/summary', query), { signal }),
    detail: (accountId, query, signal) => resellerRequest(withQuery(`/analytics/${encodeURIComponent(accountId)}`, query), { signal }),
    activities: (accountId, query, signal) => resellerRequest(withQuery(accountId == null ? '/analytics/activities' : `/analytics/${encodeURIComponent(accountId)}/activities`, query), { signal }),
    breakdown: (accountId, query, signal) => resellerRequest(withQuery(accountId == null ? '/analytics/breakdown' : `/analytics/${encodeURIComponent(accountId)}/breakdown`, query), { signal }),
    invitees: (accountId, query, signal) => resellerRequest(withQuery(`/analytics/${encodeURIComponent(accountId)}/invitees`, query), { signal })
  },
  program: () => resellerRequest('/program'),
  updateProgram: (payload) => resellerRequest('/program', { method: 'PUT', body: toBody(payload) }),
  requirements: () => resellerRequest('/requirements'),
  updateRequirements: (payload) => resellerRequest('/requirements', { method: 'PUT', body: toBody(payload) }),
  stockFundingInfo: () => resellerRequest('/program/stock-funding-info'),
  updateStockFundingInfo: (language, payload) => {
    if (!['en', 'fr'].includes(language)) throw new Error('Choose English or French.');
    return resellerRequest(`/program/stock-funding-info/${language}`, { method: 'PATCH', body: toBody(payload) });
  },
  accounts: (query) => resellerRequest(withQuery('/accounts', query)),
  enrollment: (accountId) => resellerRequest(`/accounts/${encodeURIComponent(accountId)}`),
  enrollmentByEmail: (email) => resellerRequest(withQuery('/accounts/by-email', { email: email.trim() })),
  updateEnrollment: (accountId, payload) => resellerRequest(`/accounts/${encodeURIComponent(accountId)}`, { method: 'PUT', body: toBody(payload) }),
  updateEnrollmentByEmail: (email, payload) => resellerRequest(withQuery('/accounts/by-email', { email: email.trim() }), { method: 'PUT', body: toBody(payload) }),
  removeEnrollment: (accountId, version) => resellerRequest(withQuery(`/accounts/${encodeURIComponent(accountId)}`, { version }), { method: 'DELETE' }),
  removeEnrollmentByEmail: (email, version) => resellerRequest(withQuery('/accounts/by-email', { email: email.trim(), version }), { method: 'DELETE' }),
  summary: (accountId, query) => {
    const countryCode = String(query?.countryCode ?? '').trim().toUpperCase();
    return resellerRequest(withQuery(`/accounts/${encodeURIComponent(accountId)}/summary`, countryCode ? { countryCode } : undefined));
  },
  rewards: (accountId, query) => resellerRequest(withQuery(`/accounts/${encodeURIComponent(accountId)}/rewards`, query)),
  entries: (accountId, query) => resellerRequest(withQuery(`/accounts/${encodeURIComponent(accountId)}/entries`, query)),
  rules: resellerConfiguration('rules'),
  policies: { ...resellerConfiguration('policies'), get: (id) => resellerRequest(`/policies/${encodeURIComponent(id)}`), effective: (query) => resellerRequest(withQuery('/policies/effective', query)) },
  decision: (transactionId) => resellerRequest(`/transactions/${encodeURIComponent(transactionId)}/decision`),
  reconcile: (transactionId) => resellerRequest(`/transactions/${encodeURIComponent(transactionId)}/reconcile`, { method: 'POST' })
};

const verificationRequest = (path, init) =>
  request('/business-tools/verification' + path, init, { logoutOnForbidden: false });
const verificationPolicyPath = (path, accountId) =>
  withQuery(path, accountId == null ? null : { accountId });
const verificationBusiness = id => '/businesses/' + encodeURIComponent(id);
const verificationCase = id => '/submissions/' + encodeURIComponent(id);

const businessTools = {
  verification: {
    policy: accountId => verificationRequest(verificationPolicyPath('/policy', accountId)),
    history: accountId => verificationRequest(verificationPolicyPath('/policy/history', accountId)),
    update: (payload, accountId) => verificationRequest(verificationPolicyPath('/policy', accountId), {
      method: 'PUT', body: toBody(payload)
    }),
    status: id => verificationRequest(verificationBusiness(id)),
    events: id => verificationRequest(verificationBusiness(id) + '/history'),
    preview: (id, payload, override) => verificationRequest(
      withQuery(verificationBusiness(id) + '/preview', override ? { accountOverride: true } : null),
      { method: 'POST', body: toBody(payload) }
    ),
    queue: (status, page, size) => verificationRequest(withQuery('/submissions', { status, page, size })),
    submission: id => verificationRequest(verificationCase(id)),
    document: (id, code) => verificationRequest(verificationCase(id) + '/documents/' + encodeURIComponent(code)),
    review: (id, payload) => verificationRequest(verificationCase(id) + '/review', { method: 'PATCH', body: toBody(payload) })
  },
  subscribers: {
    list: (query) => request(withQuery('/business-tools/subscribers', query)),
    get: (accountId) => request(`/business-tools/subscribers/${encodeURIComponent(accountId)}`)
  },
  purchases: {
    list: (query) => request(withQuery('/business-tools/purchases', query)),
    get: (purchaseId) => request(`/business-tools/purchases/${encodeURIComponent(purchaseId)}`),
    reconcile: (purchaseId, payload) => request(`/business-tools/purchases/${encodeURIComponent(purchaseId)}/reconcile`, { method: 'POST', body: toBody(payload) }),
    refundToWallet: (purchaseId, payload) => request(`/business-tools/purchases/${encodeURIComponent(purchaseId)}/refund-to-wallet`, { method: 'POST', body: toBody(payload) })
  },
  plans: {
    list: () => request('/business-tools/plans'),
    update: (code, payload) => request(`/business-tools/plans/${encodeURIComponent(code)}`, { method: 'PUT', body: toBody(payload) }),
    updatePurchaseNotice: (code, payload) => request(`/business-tools/plans/${encodeURIComponent(code)}/purchase-notice`, { method: 'PUT', body: toBody(payload) }, { logoutOnForbidden: false }),
    listPrices: (code) => request(`/business-tools/plans/${encodeURIComponent(code)}/prices`),
    updatePrice: (code, countryCode, payload) =>
      request(`/business-tools/plans/${encodeURIComponent(code)}/prices/${encodeURIComponent(countryCode)}`, { method: 'PUT', body: toBody(payload) }),
    removePrice: (code, countryCode, payload) =>
      request(`/business-tools/plans/${encodeURIComponent(code)}/prices/${encodeURIComponent(countryCode)}`, { method: 'DELETE', body: toBody(payload) }),
    listAccountPrices: (code) => request(`/business-tools/plans/${encodeURIComponent(code)}/account-prices`),
    updateAccountPrice: (code, selector, payload) =>
      request(withQuery(`/business-tools/plans/${encodeURIComponent(code)}/account-prices`, selector), { method: 'PUT', body: toBody(payload) }),
    removeAccountPrice: (code, selector, payload) =>
      request(withQuery(`/business-tools/plans/${encodeURIComponent(code)}/account-prices`, selector), { method: 'DELETE', body: toBody(payload) })
  },
  accounts: {
    getAccess: (accountId, language) => request(`/business-tools/accounts/${encodeURIComponent(accountId)}/access`, language ? { headers: { 'Accept-Language': language } } : undefined),
    getAccessBySelector: (selector) => request(withQuery('/business-tools/accounts/access', selector)),
    getToolAccess: (accountId, tool, language) => request(`/business-tools/accounts/${encodeURIComponent(accountId)}/tools/${encodeURIComponent(tool)}/access`, language ? { headers: { 'Accept-Language': language } } : undefined),
    grant: (accountId, payload) => request(`/business-tools/accounts/${encodeURIComponent(accountId)}/grant`, { method: 'POST', body: toBody(payload) }),
    revoke: (accountId, payload) => request(`/business-tools/accounts/${encodeURIComponent(accountId)}/revoke`, { method: 'POST', body: toBody(payload) }),
    requirePayment: (accountId, payload) => request(`/business-tools/accounts/${encodeURIComponent(accountId)}/require-payment`, { method: 'POST', body: toBody(payload) }),
    grantTool: (tool, selector, payload) => request(withQuery(`/business-tools/accounts/tools/${encodeURIComponent(tool)}/grant`, selector), { method: 'POST', body: toBody(payload) }),
    revokeTool: (tool, selector, payload) => request(withQuery(`/business-tools/accounts/tools/${encodeURIComponent(tool)}/revoke`, selector), { method: 'POST', body: toBody(payload) }),
    requireToolPayment: (tool, selector, payload) => request(withQuery(`/business-tools/accounts/tools/${encodeURIComponent(tool)}/require-payment`, selector), { method: 'POST', body: toBody(payload) }),
    listPurchases: (accountId, query) => request(withQuery(`/business-tools/accounts/${encodeURIComponent(accountId)}/purchases`, query)),
    listHistory: (accountId, query) => request(withQuery(`/business-tools/accounts/${encodeURIComponent(accountId)}/history`, query))
  },
  reconcilePurchase: (purchaseId, payload) =>
    request(`/business-tools/purchases/${encodeURIComponent(purchaseId)}/reconcile`, { method: 'POST', body: toBody(payload) }),
  migrate: (payload) => request('/business-tools/migration', { method: 'POST', body: toBody(payload) })
};

const partnerReports = {
  products: () => request('/partner-reports/products', undefined, { logoutOnForbidden: false }),
  transactions: query => request(withQuery('/partner-reports/transactions', query), undefined, { logoutOnForbidden: false }),
  transaction: id => request(`/partner-reports/transactions/${encodeURIComponent(id)}`, undefined, { logoutOnForbidden: false }),
  summary: query => request(withQuery('/partner-reports/sales-summary', query), undefined, { logoutOnForbidden: false })
};

const customerHoldings = {
  exportContacts: (query, { signal } = {}) => request(withQuery('/customer-holdings/contacts.csv', query), { signal }, { responseType: 'blob' }),
  list: (query, { signal } = {}) => request(withQuery('/customer-holdings', query), { signal }),
  get: (accountId, { signal } = {}) => request(`/customer-holdings/${accountId}`, { signal }),
  savings: (accountId, query, { signal } = {}) => request(withQuery(`/customer-holdings/${accountId}/personal-savings`, query), { signal }),
  groups: (accountId, query, { signal } = {}) => request(withQuery(`/customer-holdings/${accountId}/group-savings`, query), { signal }),
  crypto: (accountId, query, { signal } = {}) => request(withQuery(`/customer-holdings/${accountId}/crypto-wallets`, query), { signal }),
  savingDetails: (id, { signal } = {}) => request(`/savings/${id}`, { signal }),
  savingActivities: (id, query, { signal } = {}) => request(withQuery(`/savings/${id}/activities`, query), { signal }),
  cryptoDetails: (id, { signal } = {}) => request(`/crypto-wallets/${id}`, { signal }),
  cryptoActivities: (id, query, { signal } = {}) => request(withQuery(`/crypto-wallets/${id}/activities`, query), { signal })
};

const noticeRequest = (path, init, responseType) =>
  request('/service-notices' + path, init, { logoutOnForbidden: false, responseType });
const noticePost = (path, payload, key) =>
  noticeRequest(path, { method: 'POST', headers: { 'Idempotency-Key': key }, body: toBody(payload) });
const emailBlockRequest = (action, data) =>
  noticeRequest('/email-suppressions/' + action, { method: 'POST', body: toBody(data) });
const serviceNotices = {
  checkEmail: email => emailBlockRequest('check', { email }),
  blockEmail: (email, reason) => emailBlockRequest('block', { email, reason }),
  unblockEmail: (email, blockId) => emailBlockRequest('unblock', { email, blockId }),
  audienceOptions: signal => noticeRequest('/audience-options', { signal }),
  list: (page, signal) => noticeRequest('?page=' + page, { signal }),
  health: signal => noticeRequest('/health', { signal }),
  get: (id, signal) => noticeRequest('/' + encodeURIComponent(id), { signal }),
  draft: (body, key) => noticePost('', body, key),
  scheduledCopy: (id, body, key) => noticePost('/' + encodeURIComponent(id) + '/scheduled-copy', body, key),
  send: (id, body, key) => noticePost('/' + encodeURIComponent(id) + '/send', body, key),
  cancel: (id, body, key) => noticePost('/' + encodeURIComponent(id) + '/cancel', body, key),
  report: id => noticeRequest('/' + encodeURIComponent(id) + '/report.csv', {}, 'blob')
};

const customerEmailCampaigns = {
  list: (query, { signal } = {}) => request(withQuery('/customer-email-campaigns', query), { signal }),
  get: (id, { signal } = {}) => request(`/customer-email-campaigns/${id}`, { signal }),
  recipients: (id, query, { signal } = {}) => request(withQuery(`/customer-email-campaigns/${id}/recipients`, query), { signal }),
  create: (body, key) => request('/customer-email-campaigns', { method: 'POST', headers: { 'Idempotency-Key': key }, body: toBody(body) }),
  send: (id, body, key) => request(`/customer-email-campaigns/${id}/send`, { method: 'POST', headers: { 'Idempotency-Key': key }, body: toBody(body) }),
  cancel: (id, body, key) => request(`/customer-email-campaigns/${id}/cancel`, { method: 'POST', headers: { 'Idempotency-Key': key }, body: toBody(body) })
};

const growthRequest = (path, init, responseType) =>
  request('/growth' + path, init, { logoutOnForbidden: false, responseType });
const growthPost = (path, payload, key, responseType) =>
  growthRequest(path, {
    method: 'POST',
    body: toBody(payload),
    ...(key ? { headers: { 'Idempotency-Key': key } } : {})
  }, responseType);
const campaignPath = id => '/campaigns/' + encodeURIComponent(id);
const automationPath = strategy => '/automations' + (strategy ? '/' + encodeURIComponent(strategy) : '');
const growth = {
  followUps: (page, signal) => growthRequest('/follow-ups?page=' + page, { signal }),
  followUp: (id, signal) => growthRequest('/follow-ups/' + encodeURIComponent(id), { signal }),
  createFollowUp: (plan, key) => growthPost('/follow-ups', plan, key),
  reviseFollowUp: (id, revision, key) => growthPost('/follow-ups/' + encodeURIComponent(id) + '/revision', revision, key),
  decideFollowUp: (id, decision, key) => growthPost('/follow-ups/' + encodeURIComponent(id) + '/decision', decision, key),
  automation: signal => growthRequest('/automations', { signal }),
  automationProgress: signal => growthRequest('/automations/progress', { signal }),
  automationPreview: (proposal, signal) =>
    growthRequest('/automations/preview', { method: 'POST', body: toBody(proposal), signal }),
  updateAutomation: (strategy, patch, key) => growthRequest(automationPath(strategy), {
    method: 'PATCH', headers: { 'Idempotency-Key': key }, body: toBody(patch)
  }),
  automationHistory: (beforeVersion, signal) =>
    growthRequest(withQuery('/automations/history', beforeVersion == null ? null : { beforeVersion }), { signal }),
  automationResults: (strategy, filters = {}, signal) =>
    growthRequest(withQuery(automationPath(strategy) + '/results', Object.keys(filters).length ? filters : null), { signal }),
  catalog: signal => growthRequest('/catalog', { signal }),
  readiness: signal => growthRequest('/readiness', { signal }),
  consent: signal => growthRequest('/consent', { signal }),
  appReturn: (payload, signal) => growthRequest('/app-return/preview', {
    method: 'POST', body: toBody(payload), signal
  }),
  pushRecovery: signal => growthRequest('/push/recovery', { signal }),
  fundingJourney: ({ country, weeks = 8, period }, signal) =>
    growthRequest(withQuery('/journeys/funding', { ...(country && { country }), ...(period || { weeks }) }), { signal }),
  signupJourney: ({ country, weeks = 8, period }, signal) =>
    growthRequest(withQuery('/journeys/signups', { ...(country && { country }), ...(period || { weeks }) }), { signal }),
  signupVersions: ({ country, weeks = 8, period }, signal) =>
    growthRequest(withQuery('/journeys/signups/versions', { ...(country && { country }), ...(period || { weeks }) }), { signal }),
  billReminderBacktest: ({ country, biller, period }, signal) =>
    growthRequest(withQuery('/pilots/bill-reminders/backtest', { country, biller, ...period }), { signal }),
  opportunities: (filter, signal, period) => growthRequest(withQuery('/opportunities', period), {
    method: 'POST', body: toBody(filter), signal
  }),
  previewBillReminders: (payload, signal, period) => growthRequest(withQuery('/pilots/bill-reminders/preview', period), {
    method: 'POST', body: toBody(payload), signal
  }),
  campaignSearch: (filter, page, size = 50, signal) =>
    growthRequest(withQuery('/campaigns/search', { page, size }), { method: 'POST', body: toBody(filter), signal }),
  previewUsers: (payload, signal) => growthRequest('/users/exports/preview', {
    method: 'POST', body: toBody(payload), signal
  }),
  createUserExport: (payload, key) => growthPost('/users/exports', payload, key),
  report: (filter, months, signal, period) => growthRequest(withQuery('/report', period || { months }), {
    method: 'POST', body: toBody(filter), signal
  }),
  reportCsv: (filter, months, period) => growthPost(withQuery('/report.csv', period || { months }), filter, null, 'blob'),
  preview: (channel, audience, signal, paired = false) => growthRequest(
    '/preview/' + encodeURIComponent(channel) + (channel === 'PUSH' && paired ? '?pushWithAnnouncement=true' : ''), {
    method: 'POST', body: toBody(audience), signal
  }),
  campaigns: page => growthRequest(withQuery('/campaigns', { page })),
  campaign: id => growthRequest(campaignPath(id)),
  create: (plan, key) => growthPost('/campaigns', plan, key),
  review: (id, decision, key) => growthPost(campaignPath(id) + '/review', decision, key),
  submitTemplate: (id, version) => growthPost(withQuery(campaignPath(id) + '/whatsapp/submit', { version })),
  exportContacts: (id, version) => growthPost(withQuery(campaignPath(id) + '/contacts.csv', { version }), null, null, 'blob'),
  preflight: (id, references) => growthPost(campaignPath(id) + '/preflight', references),
  feedback: rows => growthPost('/feedback', rows)
};

export const api = {
  growth,
  cardFeeRecoveries: {
    preview: body => feeRecoveryRequest('/preview', { method: 'POST', body: toBody(body) }),
    list: query => feeRecoveryRequest(withQuery('', query)),
    get: (id, query) => feeRecoveryRequest(withQuery(`/${encodeURIComponent(id)}`, query)),
    events: (id, query) => feeRecoveryRequest(withQuery(`/${encodeURIComponent(id)}/events`, query)),
    submit: (id, body) => feeRecoveryRequest(`/${encodeURIComponent(id)}/submit`, { method: 'POST', body: toBody(body) }, 202),
    reimbursements: query => feeRecoveryRequest(withQuery('/reimbursements', query)),
    recordReimbursement: body => feeRecoveryRequest('/reimbursements/record', { method: 'POST', body: toBody(body) })
  },
  anchorCardRisk: {
    providerFees: query => feeEvidenceRequest(withQuery('card-risk/provider-fees', query)),
    providerFeeSync: () => feeEvidenceRequest('card-risk/provider-fees/sync'),
    syncProviderFees: () => feeEvidenceRequest('card-risk/provider-fees/sync', { method: 'POST' }),
    importProviderFees: webhookIds => feeEvidenceRequest('card-risk/provider-fees/import', { method: 'POST', body: toBody({ webhookIds }) }),
    previewDeclines: body => feeEvidenceRequest('card-risk/decline-assessments/preview', { method: 'POST', body: toBody(body) }),
    declineAssessment: id => feeEvidenceRequest(`card-risk/decline-assessments/${encodeURIComponent(id)}`),
    submitDeclines: (id, previewHash) => feeEvidenceRequest(`card-risk/decline-assessments/${encodeURIComponent(id)}/submit`, { method: 'POST', body: toBody({ previewHash }) }),
    profiles: () => cardRiskRequest('/profiles'),
    saveInactivity: (code, body) => cardRiskRequest('/profiles/' + encodeURIComponent(code) + '/inactivity', { method: 'PUT', body: toBody(body) }),
    policies: () => cardRiskRequest('/policies'),
    exposure: () => cardRiskRequest('/exposure'),
    debts: query => cardRiskRequest(withQuery('/debts', query)),
    savePolicy: (id, body) => cardRiskRequest(`/policies/${encodeURIComponent(id)}`, { method: 'PUT', body: toBody(body) }),
    retry: (id, reason) => cardRiskAction(id, 'retry', reason),
    waive: (id, reason) => cardRiskAction(id, 'waive', reason),
    repay: (accountId, body) => cardRiskRequest(`/accounts/${encodeURIComponent(accountId)}/repay`, { method: 'POST', body: toBody(body) })
  },
  anchorWithdrawalDispatch: {
    get: id => feeEvidenceRequest(`card-withdrawals/${encodeURIComponent(id)}/dispatch`),
    resume: (id, body) => feeEvidenceRequest(`card-withdrawals/${encodeURIComponent(id)}/dispatch/resume`, { method: 'POST', body: toBody(body) }, true)
  },
  customerEmailCampaigns,
  serviceNotices,
  customerHoldings,
  anchorPurchaseRecovery: {
    providerFeeSyncStatus: () => purchaseRecoveryRequest('/provider-fees/sync'),
    syncProviderFees: () => purchaseRecoveryRequest('/provider-fees/sync', { method: 'POST' }),
    preview: body => purchaseRecoveryRequest('', { method: 'POST', body: toBody(body) }, true),
    list: query => purchaseRecoveryRequest(withQuery('', query)),
    get: id => purchaseRecoveryRequest(`/${encodeURIComponent(id)}`),
    payments: (id, query) => purchaseRecoveryRequest(withQuery(`/${encodeURIComponent(id)}/payments`, query)),
    providerFees: (id, query) => purchaseRecoveryRequest(withQuery(`/${encodeURIComponent(id)}/provider-fees`, query)),
    confirmNoPriorFee: (id, paymentId, body) => purchaseRecoveryRequest(`/${encodeURIComponent(id)}/payments/${encodeURIComponent(paymentId)}/confirm-no-prior-fee`, { method: 'POST', body: toBody(body) }, true),
    checkAccess: id => purchaseRecoveryRequest(`/${encodeURIComponent(id)}/check-access`, { method: 'POST' }),
    confirmAccess: (id, body) => purchaseRecoveryRequest(`/${encodeURIComponent(id)}/confirm-provider-access`, { method: 'POST', body: toBody(body) }),
    submit: (id, version) => purchaseRecoveryRequest(`/${encodeURIComponent(id)}/submit`, { method: 'POST', body: toBody({ version }) }, true)
  },
  anchorPayments: {
    list: query => anchorPaymentRequest(withQuery('', query)),
    syncStatus: () => anchorPaymentRequest('/sync'),
    scan: () => anchorPaymentRequest('/sync', { method: 'POST' }),
    reconcile: async paymentId => {
      const response = await request(`/anchor/payments/${encodeURIComponent(paymentId)}/reconcile`, { method: 'POST' }, { logoutOnForbidden: false, responseType: 'response' });
      if (response?.status !== 200) throw Object.assign(new Error(), { code: 'paymentsCheckUnknown' });
      return null;
    }
  },
  cardFunding: {
    lookup: (id, providerTransactionId) => cardFundingRequest(id, providerTransactionId ? withQuery('/lookup', { providerTransactionId }) : '/lookup'),
    reconcile: (id, body) => cardFundingRequest(id, '/reconcile', { method: 'POST', body: toBody(body) })
  },
  anchorMaintenanceCoverage: {
    report: month => request('/anchor/maintenance-coverage?month=' + encodeURIComponent(month), {}, { logoutOnForbidden: false }),
    save: (id, policy) => request('/anchor/maintenance-coverage/products/' + encodeURIComponent(id), { method: 'PUT', body: toBody(policy) }, { logoutOnForbidden: false }),
    record: (month, statement) => request('/anchor/maintenance-coverage/statements?month=' + encodeURIComponent(month), { method: 'POST', body: toBody(statement) }, { logoutOnForbidden: false })
  },
  anchorMaintenanceBatches: {
    preview: body => acceptedMaintenanceRequest('', body),
    get: id => maintenanceBatchRequest(`/${encodeURIComponent(id)}`),
    cards: (id, query) => maintenanceBatchRequest(withQuery(`/${encodeURIComponent(id)}/cards`, query)),
    submit: (id, version) => acceptedMaintenanceRequest(`/${encodeURIComponent(id)}/submit`, { version })
  },
  anchorCharges: {
    settings: () => anchorChargeRequest('/settings'),
    saveSettings: body => anchorChargeRequest('/settings', { method: 'PUT', body: toBody(body) }),
    rules: () => anchorChargeRequest('/rules'),
    createRule: body => anchorChargeRequest('/rules', { method: 'POST', body: toBody(body) }),
    updateRule: (id, body) => anchorChargeRequest(`/rules/${encodeURIComponent(id)}`, { method: 'PUT', body: toBody(body) }),
    list: query => anchorChargeRequest(withQuery('', query)),
    get: reference => anchorChargeRequest(`/${encodeURIComponent(reference)}`),
    createManual: async (cardId, body) => {
      const response = await request(`/cards/${encodeURIComponent(cardId)}/charges`, { method: 'POST', body: toBody(body) }, { logoutOnForbidden: false, responseType: 'response' });
      if (response?.status !== 202) throw Object.assign(new Error('The fee request could not be confirmed. Retry the saved request.'), { code: 'manualUnconfirmed' });
      return parseAnchorChargeJson(await response.text());
    },
    reconcile: async (reference, chargeId) => {
      const response = await request(`/anchor/charges/${encodeURIComponent(reference)}/reconcile`, { method: 'POST', body: toBody({ chargeId }) }, { logoutOnForbidden: false, responseType: 'response' });
      if (response?.status !== 202) throw Object.assign(new Error('The status check could not be confirmed. Refresh the charge list.'), { code: 'checkUnknown' });
      return null;
    }
  },
  regideso: {
    sites: () => request('/regideso/sites', undefined, { logoutOnForbidden: false }),
    reconcile: id => request(`/regideso/transactions/${encodeURIComponent(id)}/reconcile`, { method: 'POST' }, { logoutOnForbidden: false })
  },
  partnerReports,
  support: {
    notifications: (query = {}, signal) => request(withQuery('/support/notifications', query), { signal }, { logoutOnForbidden: false }),
    registerBrowser: installationId => request('/support/web-push', { method: 'PUT', body: JSON.stringify({ installationId }) }, { logoutOnForbidden: false }),
    unregisterBrowser: id => request(`/support/web-push/${encodeURIComponent(id)}`, { method: 'DELETE' }, { logoutOnForbidden: false }),
    branding: () => request('/support/branding', {}, { logoutOnForbidden: false }),
    updateBranding: (language, body) => request(`/support/branding/${encodeURIComponent(language)}`, { method: 'PATCH', body: JSON.stringify(body) }, { logoutOnForbidden: false }),
    configuration: () => request('/support/configuration', {}, { logoutOnForbidden: false }),
    list: (query = {}) => request(withQuery('/support/conversations', query), {}, { logoutOnForbidden: false }),
    counts: () => request('/support/counts', {}, { logoutOnForbidden: false }),
    agents: () => request('/support/agents', {}, { logoutOnForbidden: false }),
    get: (id) => request(`/support/conversations/${encodeURIComponent(id)}`, {}, { logoutOnForbidden: false }),
    messages: (id, query = {}) => request(withQuery(`/support/conversations/${encodeURIComponent(id)}/messages`, query), {}, { logoutOnForbidden: false }),
    events: (id) => request(`/support/conversations/${encodeURIComponent(id)}/events`, {}, { logoutOnForbidden: false }),
    send: (id, body) => request(`/support/conversations/${encodeURIComponent(id)}/messages`, { method: 'POST', body: JSON.stringify(body) }, { logoutOnForbidden: false }),
    upload: (id, body) => request(`/support/conversations/${encodeURIComponent(id)}/attachments`, { method: 'POST', body: JSON.stringify(body) }, { logoutOnForbidden: false }),
    update: (id, body) => request(`/support/conversations/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) }, { logoutOnForbidden: false }),
    read: (id, lastMessageId) => request(`/support/conversations/${encodeURIComponent(id)}/read`, { method: 'PUT', body: JSON.stringify({ lastMessageId }) }, { logoutOnForbidden: false })
  },
  setAuthToken: (token) => {
    authToken = token || null;
    forbiddenLogoutTriggered = false;
  },
  raw: call,

  // Reports
  getReport: (startDate, endDate) => {
    const params = new URLSearchParams();
    if (startDate) params.set('startDate', String(startDate));
    if (endDate) params.set('endDate', String(endDate));
    return request(withQuery('/report', params), { method: 'GET' });
  },

  assets: {
    categoryOptions: () => allCatalogPages('asset-categories', { includeArchived: true }),
    categories: (query = {}, { signal } = {}) => request(withQuery('/asset-categories', new URLSearchParams(query)), { method: 'GET', signal }, { logoutOnForbidden: false }),
    createCategory: (payload, key, { signal } = {}) => request('/asset-categories', { method: 'POST', body: toBody(payload), headers: { 'Idempotency-Key': key }, signal }, { logoutOnForbidden: false }),
    updateCategory: (id, payload, key, { signal } = {}) => request(`/asset-categories/${encodeURIComponent(id)}`, { method: 'PUT', body: toBody(payload), headers: { 'Idempotency-Key': key }, signal }, { logoutOnForbidden: false }),
    list: (query = {}, { signal } = {}) => request(withQuery('/assets', new URLSearchParams(query)), { method: 'GET', signal }, { logoutOnForbidden: false }),
    summary: (query = {}, { signal } = {}) => request(withQuery('/assets/summary', new URLSearchParams(query)), { method: 'GET', signal }, { logoutOnForbidden: false }),
    get: (id, query = {}, { signal } = {}) => request(withQuery(`/assets/${encodeURIComponent(id)}`, new URLSearchParams(query)), { method: 'GET', signal }, { logoutOnForbidden: false }),
    create: (payload, key, { signal } = {}) => request('/assets', { method: 'POST', body: toBody(payload), headers: { 'Idempotency-Key': key }, signal }, { logoutOnForbidden: false }),
    revise: (id, payload, key, { signal } = {}) => request(`/assets/${encodeURIComponent(id)}/revisions`, { method: 'POST', body: toBody(payload), headers: { 'Idempotency-Key': key }, signal }, { logoutOnForbidden: false }),
    history: (id, query = {}, { signal } = {}) => request(withQuery(`/assets/${encodeURIComponent(id)}/history`, new URLSearchParams(query)), { method: 'GET', signal }, { logoutOnForbidden: false }),
    createReport: (payload, key, { signal } = {}) => request('/asset-reports/exports', { method: 'POST', body: toBody(payload), headers: { 'Idempotency-Key': key }, signal }, { logoutOnForbidden: false }),
    getReport: (id, { signal } = {}) => request(`/asset-reports/exports/${encodeURIComponent(id)}`, { method: 'GET', signal }, { logoutOnForbidden: false })
  },

  expenseEntries: {
    monthly: (month, currency, { signal } = {}) => request(withQuery('/expenses/monthly', { month, currency }), { method: 'GET', signal }, { logoutOnForbidden: false }),
    update: (id, payload, key, { signal } = {}) => request(`/expenses/${encodeURIComponent(id)}`, { method: 'PUT', body: toBody(payload), headers: { 'Idempotency-Key': key }, signal }, { logoutOnForbidden: false }),
    remove: (id, expectedVersion, key, { signal } = {}) => request(withQuery(`/expenses/${encodeURIComponent(id)}`, { expectedVersion }), { method: 'DELETE', headers: { 'Idempotency-Key': key }, signal }, { logoutOnForbidden: false }),
    list: (query = {}, { signal } = {}) => request(withQuery('/expenses', query), { method: 'GET', signal }, { logoutOnForbidden: false }),
    totals: (query = {}, { signal } = {}) => request(withQuery('/expenses/totals', Object.fromEntries(Object.entries(query).filter(([key]) => key !== 'includeVoided'))), { method: 'GET', signal }, { logoutOnForbidden: false }),
    get: (id, { signal } = {}) => request(`/expenses/${encodeURIComponent(id)}`, { method: 'GET', signal }, { logoutOnForbidden: false }),
    create: (payload, key, { signal } = {}) => request('/expenses', { method: 'POST', body: toBody(payload), headers: { 'Idempotency-Key': key }, signal }, { logoutOnForbidden: false }),
    void: (id, payload, key, { signal } = {}) => request(`/expenses/${encodeURIComponent(id)}/void`, { method: 'POST', body: toBody(payload), headers: { 'Idempotency-Key': key }, signal }, { logoutOnForbidden: false })
  },
  liquidity: {
    reviewOverview: ({ signal } = {}) => request('/liquidity/review', { method: 'GET', signal }, { logoutOnForbidden: false }),
    overview: ({ signal } = {}) => request('/liquidity', { method: 'GET', signal }, { logoutOnForbidden: false }),
    categories: (query = {}, { signal } = {}) => request(withQuery('/liquidity/categories', query), { method: 'GET', signal }, { logoutOnForbidden: false }),
    createCategory: (payload, key, { signal } = {}) => request('/liquidity/categories', { method: 'POST', body: toBody(payload), headers: { 'Idempotency-Key': key }, signal }, { logoutOnForbidden: false }),
    updateCategory: (id, payload, key, { signal } = {}) => request(`/liquidity/categories/${encodeURIComponent(id)}`, { method: 'PUT', body: toBody(payload), headers: { 'Idempotency-Key': key }, signal }, { logoutOnForbidden: false }),
    sources: (query = {}, { signal } = {}) => request(withQuery('/liquidity/sources', query), { method: 'GET', signal }, { logoutOnForbidden: false }),
    removeSource: (id, expectedVersion, key, { signal } = {}) => request(withQuery(`/liquidity/sources/${encodeURIComponent(id)}`, { expectedVersion }), { method: 'DELETE', headers: { 'Idempotency-Key': key }, signal }, { logoutOnForbidden: false }),
    getSource: (id, { signal } = {}) => request(`/liquidity/sources/${encodeURIComponent(id)}`, { method: 'GET', signal }, { logoutOnForbidden: false }),
    createSource: (payload, key, { signal } = {}) => request('/liquidity/sources', { method: 'POST', body: toBody(payload), headers: { 'Idempotency-Key': key }, signal }, { logoutOnForbidden: false }),
    updateSource: (id, payload, key, { signal } = {}) => request(`/liquidity/sources/${encodeURIComponent(id)}`, { method: 'PUT', body: toBody(payload), headers: { 'Idempotency-Key': key }, signal }, { logoutOnForbidden: false }),
    history: (id, query = {}, { signal } = {}) => request(withQuery(`/liquidity/sources/${encodeURIComponent(id)}/history`, query), { method: 'GET', signal }, { logoutOnForbidden: false }),
    template: ({ signal } = {}) => request('/liquidity/template', { method: 'GET', signal }, { logoutOnForbidden: false }),
    importRegistry: (payload, key, { signal } = {}) => request('/liquidity/imports', { method: 'POST', body: toBody(payload), headers: { 'Idempotency-Key': key }, signal }, { logoutOnForbidden: false })
  },

  expenses: {
    items: (query = {}, { signal } = {}) => request(withQuery('/expense-items', new URLSearchParams(query)), { method: 'GET', signal }, { logoutOnForbidden: false }),
    createItem: (payload, key, { signal } = {}) => request('/expense-items', { method: 'POST', body: toBody(payload), headers: { 'Idempotency-Key': key }, signal }, { logoutOnForbidden: false }),
    updateItem: (id, payload, key, { signal } = {}) => request(`/expense-items/${encodeURIComponent(id)}`, { method: 'PUT', body: toBody(payload), headers: { 'Idempotency-Key': key }, signal }, { logoutOnForbidden: false }),
    list: (query = {}, { signal } = {}) => request(withQuery('/expense-budgets', new URLSearchParams(query)), { method: 'GET', signal }, { logoutOnForbidden: false }),
    get: (id, { signal } = {}) => request(`/expense-budgets/${encodeURIComponent(id)}`, { method: 'GET', signal }, { logoutOnForbidden: false }),
    byMonth: (month, currency, { signal } = {}) => request(withQuery('/expense-budgets/by-month', new URLSearchParams({ month, currency })), { method: 'GET', signal }, { logoutOnForbidden: false }),
    template: ({ signal } = {}) => request('/expense-budgets/template', { method: 'GET', signal }, { logoutOnForbidden: false }),
    create: (payload, key, { signal } = {}) => request('/expense-budgets', { method: 'POST', body: toBody(payload), headers: { 'Idempotency-Key': key }, signal }, { logoutOnForbidden: false }),
    update: (id, payload, key, { signal } = {}) => request(`/expense-budgets/${encodeURIComponent(id)}`, { method: 'PUT', body: toBody(payload), headers: { 'Idempotency-Key': key }, signal }, { logoutOnForbidden: false }),
    history: (id, query = {}, { signal } = {}) => request(withQuery(`/expense-budgets/${encodeURIComponent(id)}/history`, new URLSearchParams(query)), { method: 'GET', signal }, { logoutOnForbidden: false }),
    createReport: (payload, key, { signal } = {}) => request('/expense-reports/exports', { method: 'POST', body: toBody(payload), headers: { 'Idempotency-Key': key }, signal }, { logoutOnForbidden: false }),
    getReport: (id, { signal } = {}) => request(`/expense-reports/exports/${encodeURIComponent(id)}`, { method: 'GET', signal }, { logoutOnForbidden: false })
  },

  profitabilityReports: {
    create: (payload, key, { signal } = {}) => request('/dashboard/profitability-reports', { method: 'POST', body: toBody(payload), headers: { 'Idempotency-Key': key }, signal }, { logoutOnForbidden: false }),
    get: (id, { signal } = {}) => request(`/dashboard/profitability-reports/${encodeURIComponent(id)}`, { method: 'GET', signal }, { logoutOnForbidden: false }),
    analysis: (id, { signal } = {}) => request(`/dashboard/profitability-reports/${encodeURIComponent(id)}/analysis`, { method: 'GET', signal }, { logoutOnForbidden: false })
  },

  revenueReports: {
    create: (payload, key, { signal } = {}) => request('/dashboard/revenue-reports', { method: 'POST', body: toBody(payload), headers: { 'Idempotency-Key': key }, signal }, { logoutOnForbidden: false }),
    get: (id, { signal } = {}) => request(`/dashboard/revenue-reports/${encodeURIComponent(id)}`, { method: 'GET', signal }, { logoutOnForbidden: false })
  },

  getDashboard: (query) => {
    const params = query instanceof URLSearchParams ? query : new URLSearchParams(query || {});
    return request(withQuery('/dashboard', params), { method: 'GET' });
  },

  accounts,
  admins,
  resellers,
  billPaymentCurrencyRules,
  kycs,
  kycDocumentTypes,
  enhancedKycVerifications,
  enhancedKycDocumentRequirements,
  transactions,
  caches,
  featureFlags,
  mobileMaintenance,
  payoutFailover,
  payoutRefundAudits,
  providerInvestigations,
  rechargeFailover,
  cronJobs,
  currencyCircuitBreaker,
  appVersion,
  kycDefaultLevels,
  walletPolicyConfig,
  guideVideos,
  loanEligibilityRules,
  groupSavings,
  registrationPolicyConfig,
  accountPhoneVerificationPolicyConfig,
  businesses,
  businessApiSandbox,
  businessApiMobileMoneyCountries,
  businessTools,
  commerceStores,
  checkoutIpBlocks,
  commerceProducts,
  commerceSettlementPolicy,
  commerceMarketplaceRankingPolicy,
  smileIdFraudBlacklistPolicy,
  rechargeCatalogSync,
  rechargeCatalog,
  rechargeOperatorAvailabilityPolicies,
  rechargeOperatorProviderRoutes,
  utilityBillCatalog,
  utilityBillCatalogSync,
  esimCatalogSync,
  devices,
  cardOrderRetries,
  cardPolicyConfig,
  cardStatusMessages,
  cardHolderCountryPolicies,
  cardProviderStatusOverrides,
  receipts,
  auditLogs,
  liquibase,
  loans,
  cards,
  notifications,
  notificationDefaultChannels,
  notificationDeliveryPolicy,
  customerServiceVisibilityPolicy,
  serviceVisibilityPolicies,
  whatsappTemplateCatalog,
  whatsappTemplatePolicy,
  whatsappMessageDeliveries,
  walletCurrencyAudit,
  paymentRequestTypeSettings,
  notificationProviders,
  referralCampaigns,
  referrals,
  bankDepositProofs,
  maplerad,
  qa,
  outbox,
  deployments,
  ...apiCrudResources,

  // Backwards-compatible top-level helpers
  listAccounts: accounts.list,
  getAccount: accounts.get,
  getAccountPricing: accounts.getCustomPricing,
  updateAccountPricing: accounts.updateCustomPricing,
  removeAccountPricing: accounts.removeCustomPricing,
  checkAccountAml: accounts.checkAml,
  listAdmins: admins.list,
  createAdmin: admins.create,
  updateAdmin: admins.update,
  deleteAdmin: admins.remove,
  resetAdminPassword: admins.resetPassword,
  changeMyPassword: admins.changeMyPassword,
  listLoans: loans.list,
  getLoan: loans.get,
  approveLoan: loans.approve,
  rejectLoan: loans.reject,
  listKycs: kycs.list,
  getKyc: kycs.get,
  updateKycStatus: kycs.updateStatus,
  updateKycLevel: kycs.updateLevel,
  listTransactions: transactions.list,
  approveTransaction: transactions.approve,
  rejectTransaction: transactions.reject,
  getQaStubFailureModes: qa.stubFailureModes
};
