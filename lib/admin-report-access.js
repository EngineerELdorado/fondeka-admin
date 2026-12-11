export const REPORT_PERMISSIONS = ['TRANSACTIONS', 'SALES_SUMMARY'];
export const REPORT_PATHS = { TRANSACTIONS: '/dashboard/partner-transactions', SALES_SUMMARY: '/dashboard/partner-reports' };
export function reportAccessReady(profile) {
  const access = profile?.reportAccess;
  return typeof access?.restricted === 'boolean' && Array.isArray(access.billProductIds) && Array.isArray(access.permissions)
    && Object.hasOwn(access, 'version') && (access.version === null || Number.isSafeInteger(access.version) && access.version >= 0)
    && access.billProductIds.length <= 100 && access.billProductIds.every(id => Number.isSafeInteger(id) && id > 0)
    && new Set(access.billProductIds).size === access.billProductIds.length
    && access.permissions.every(permission => REPORT_PERMISSIONS.includes(permission))
    && new Set(access.permissions).size === access.permissions.length
    && (!access.restricted || ['ADMIN', 'ASSISTANT'].includes(profile.role) && access.version !== null
      && access.billProductIds.length > 0 && access.permissions.length > 0);
}
export function reportLanding(access) {
  return REPORT_PATHS[REPORT_PERMISSIONS.find(permission => access?.permissions?.includes(permission))] || REPORT_PATHS.TRANSACTIONS;
}
export function reportRouteAllowed(path, access) {
  return typeof access?.restricted === 'boolean' && (!access.restricted || Array.isArray(access.permissions) && access.permissions.some(permission => REPORT_PATHS[permission] === path));
}
export function reportNavigation(access, locale) {
  return REPORT_PERMISSIONS.filter(permission => access.permissions.includes(permission)).map(permission => ({
    href: REPORT_PATHS[permission], labelKey: `layout.nav.partner.${permission}`,
    label: permission === 'TRANSACTIONS' ? 'Transactions' : (String(locale).startsWith('fr') ? 'Rapports de ventes' : 'Sales summaries')
  }));
}
