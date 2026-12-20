export const deploymentStatuses = ['REQUESTED', 'DISPATCHING', 'DISPATCH_UNCERTAIN', 'BUILDING', 'QUEUED', 'WAITING_CI', 'WAITING_HEROKU', 'CHECKING_CAPACITY', 'STARTING', 'VERIFYING', 'SWITCHING', 'OBSERVING', 'DRAINING', 'DRAIN_BLOCKED', 'ROLLING_BACK', 'CLEANING_CANDIDATE', 'MANUAL_INTERVENTION', 'SUCCEEDED', 'ROLLED_BACK', 'FAILED', 'SUPERSEDED', 'CANCELLED'];
const terminal = new Set(['SUCCEEDED', 'ROLLED_BACK', 'FAILED', 'SUPERSEDED', 'CANCELLED']);
export const deploymentTerminal = view => Boolean(view && (view.terminal || terminal.has(view.status)));
export const deploymentTone = status => status === 'SUCCEEDED' ? 'success' : ['FAILED', 'ROLLED_BACK'].includes(status) ? 'danger' : ['DISPATCH_UNCERTAIN', 'DRAIN_BLOCKED', 'MANUAL_INTERVENTION', 'ROLLING_BACK'].includes(status) ? 'warning' : ['SUPERSEDED', 'CANCELLED'].includes(status) ? 'neutral' : 'active';
export const deploymentUuid = value => typeof value === 'string' && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(value);
export function deploymentAccess(profile, session) {
  const payload = session?.tokens?.accessToken?.payload, raw = payload?.['cognito:groups'] ?? payload?.groups;
  const groups = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(',') : [];
  return Boolean(Number.isSafeInteger(profile?.id) && profile.id > 0 && profile.role === 'SUPER_ADMIN' && profile.reportAccess?.restricted === false && groups.some(role => String(role).trim().toUpperCase() === 'SUPER_ADMIN'));
}
const invalid = code => { throw Object.assign(new Error(), { code }); };
const object = value => value && typeof value === 'object' && !Array.isArray(value);
const date = value => typeof value === 'string' && Number.isFinite(Date.parse(value));
export function checkedDeployment(value, expectedId) {
  if (!object(value) || !deploymentUuid(value.id) || expectedId && value.id !== expectedId || typeof value.status !== 'string' || !value.status || typeof value.terminal !== 'boolean' || !date(value.createdAt) || !date(value.updatedAt) || value.progressPercent != null && (!Number.isInteger(value.progressPercent) || value.progressPercent < 0 || value.progressPercent > 100) || value.buildJobs != null && !Array.isArray(value.buildJobs)) invalid('invalidResponse');
  for (const key of ['actor', 'reason', 'revision', 'image', 'workflowUrl', 'activeSlot', 'candidateSlot', 'errorCode', 'kind']) if (value[key] != null && typeof value[key] !== 'string') invalid('invalidResponse');
  if (value.capacity != null && !object(value.capacity) || value.herokuRelease != null && !object(value.herokuRelease)) invalid('invalidResponse');
  if (value.buildJobs?.some(job => !object(job) || job.steps != null && (!Array.isArray(job.steps) || job.steps.some(step => !object(step))))) invalid('invalidResponse');
  return value;
}
export const deploymentMatchesIntent = (view, intent, actor) => Boolean(view && intent && view.id === intent.id && view.reason === intent.reason && view.actor === `admin:${actor}` && view.kind === 'ADMIN');
export function checkedDeploymentStatus(value) {
  if (!object(value) || typeof value.enabled !== 'boolean' || value.target !== 'digitalocean' || value.branch !== 'main' || value.active != null && !object(value.active) || value.pendingCount != null && (!Number.isSafeInteger(value.pendingCount) || value.pendingCount < 0)) invalid('invalidResponse');
  if (value.active) for (const key of ['id', 'revision', 'image', 'candidateSlot']) if (value.active[key] != null && typeof value.active[key] !== 'string') invalid('invalidResponse');
  if (value.automaticDeploymentConfigured != null && typeof value.automaticDeploymentConfigured !== 'boolean') invalid('invalidResponse');
  for (const key of ['workerActivation', 'schemaReleaseOwner']) if (value[key] != null && typeof value[key] !== 'string') invalid('invalidResponse');
  return value;
}
export function checkedDeploymentHistory(value, limit, offset) {
  if (!object(value) || !Array.isArray(value.items) || value.items.length > limit || value.limit !== limit || value.offset !== offset || typeof value.hasMore !== 'boolean') invalid('invalidResponse');
  value.items.forEach(row => checkedDeployment(row)); return value;
}
export function checkedDeploymentEvents(value, after = '0') {
  if (!object(value) || !Array.isArray(value.items) || value.items.length > 100) invalid('invalidResponse');
  let cursor = BigInt(after);
  for (const row of value.items) {
    if (!object(row) || !/^[1-9]\d*$/.test(String(row.seq)) || typeof row.seq === 'number' && !Number.isSafeInteger(row.seq) || BigInt(row.seq) <= cursor || !date(row.createdAt) || typeof row.status !== 'string' || row.code != null && typeof row.code !== 'string') invalid('invalidResponse');
    cursor = BigInt(row.seq);
  }
  return { items: value.items, cursor: cursor.toString() };
}
export const deploymentPollDelay = (hidden, unavailable) => unavailable ? 30000 : hidden ? 15000 : 5000;
export const deploymentStorageKey = actor => `fondeka:deployments:${actor}`;
export function deploymentReason(value) {
  const reason = typeof value === 'string' ? value.trim() : '';
  if (!reason || reason.length > 500) invalid('invalidReason');
  return reason;
}
export function readDeploymentState(raw, actor) {
  if (!raw) return { actor, selectedId: null, intent: null };
  try {
    const value = JSON.parse(raw);
    if (!object(value) || value.actor !== actor || value.selectedId != null && !deploymentUuid(value.selectedId)) throw new Error();
    if (value.intent != null && (!object(value.intent) || !deploymentUuid(value.intent.id) || deploymentReason(value.intent.reason) !== value.intent.reason || value.selectedId !== value.intent.id)) throw new Error();
    return { actor, selectedId: value.selectedId || null, intent: value.intent ? { id: value.intent.id, reason: value.intent.reason } : null };
  } catch { return invalid('storageUnreadable'); }
}
export function deploymentWorkflowUrl(value) {
  try { const url = new URL(value); return url.protocol === 'https:' && url.hostname === 'github.com' && /^\/[^/]+\/[^/]+\/actions\/runs\/\d+(?:\/.*)?$/.test(url.pathname) ? url.href : null; } catch { return null; }
}
export const deploymentRunbook = 'https://github.com/EngineerELdorado/fondeka-backend/blob/main/docs/infrastructure/digitalocean-release-runbook.md';
