// The current server profile and access token must agree. Partner profiles use their own report allowlist.
export function dashboardAccess({ session, adminProfile: profile }) {
  const token = session?.tokens?.accessToken?.payload;
  const raw = token?.['cognito:groups'] ?? token?.groups;
  const roles = (Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(',') : []).map((value) =>
    String(value).trim().toUpperCase()
  );
  const read = ['SUPER_ADMIN', 'ADMIN', 'ASSISTANT', 'STAFF'].includes(profile?.role) &&
    roles.includes(profile.role) && Number.isSafeInteger(profile.id) && profile.id > 0 &&
    profile.reportAccess?.restricted === false;
  return { read, write: read && profile.role === 'SUPER_ADMIN', id: read ? profile.id : null };
}

export function refundAccess(auth) {
  const { read, write } = dashboardAccess(auth);
  return { read, write, recovery: read && (write || auth.adminProfile.role === 'ADMIN') };
}

// STAFF can inspect evidence inside a report without access to the full account or transaction workspace.
export function canOpenCustomerRecords(auth) {
  return dashboardAccess(auth).read && auth.adminProfile.role !== 'STAFF';
}
