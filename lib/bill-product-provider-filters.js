export const emptyMappingFilters = { q: '', billProductId: '', billProviderId: '', active: '', providerCurrency: '' };

const searchText = value => String(value ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[_\-]+/g, ' ').replace(/\s+/g, ' ').trim();
export const mappingFilterCount = filters => Object.values(filters).filter(value => String(value).trim() !== '').length;

export function filterBillProductMappings(rows, filters, products, providers) {
  const productById = new Map(products.map(product => [String(product.id), product]));
  const providerById = new Map(providers.map(provider => [String(provider.id), provider]));
  const terms = searchText(filters.q).split(' ').filter(Boolean);
  return rows.filter(row => {
    if (filters.billProductId && String(row.billProductId) !== filters.billProductId) return false;
    if (filters.billProviderId && String(row.billProviderId) !== filters.billProviderId) return false;
    if (filters.active !== '' && row.active !== (filters.active === 'true')) return false;
    const currency = String(row.providerCurrency || 'USD').toUpperCase();
    if (filters.providerCurrency && currency !== filters.providerCurrency) return false;
    if (!terms.length) return true;
    const product = productById.get(String(row.billProductId)), provider = providerById.get(String(row.billProviderId));
    const text = searchText([row.id, row.billProductId, row.billProviderId, row.billProductName, row.billProviderName,
      product?.displayName, product?.name, product?.code, product?.type, provider?.displayName, provider?.name,
      currency, row.regidesoProvince, row.cegawebProfileKey, row.zenditBrand, row.zenditCountry, row.zenditSubType,
      row.zenditOfferId, row.zenditOfferName, row.reloadlyBillerId, row.reloadlyServiceType, row.reloadlyDenominationType].filter(value => value != null).join(' '));
    return terms.every(term => text.includes(term));
  });
}

// Retain usable ID/name choices when an optional product/provider catalogue read fails.
export function mappingFilterOptions(records, rows, type) {
  const values = new Map(records.map(record => [String(record.id), record]));
  const idKey = type === 'product' ? 'billProductId' : 'billProviderId', nameKey = type === 'product' ? 'billProductName' : 'billProviderName';
  for (const row of rows) if (row[idKey] != null && !values.has(String(row[idKey]))) values.set(String(row[idKey]), { id: row[idKey], name: row[nameKey] || `#${row[idKey]}` });
  return [...values.values()];
}
