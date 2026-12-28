import { useCallback, useId, useMemo } from 'react';
import { CountrySelect } from '@/components/CountrySelect';
import { CatalogSelect } from '@/components/CatalogSelect';
import COUNTRIES from '@/data/countries';
import { api } from '@/lib/api';
import { useGrowth, useRead } from './shared';
import s from './growth.module.css';

function BillProduct({ country, biller, change }) {
  const { t } = useGrowth();
  const id = useId();
  const load = useCallback(() => api.billProducts.options({ countryCode: country, includeGlobal: true }), [country]);
  const { data, error, retry } = useRead(country ? load : null);
  const products = (data || []).filter((row) => row.id != null && row.code);
  const selected = products.find((row) => row.code === biller);
  const label = t('Bill product', 'Produit de facturation');
  return (
    <div className={s.field}>
      <label htmlFor={id}>{label}</label>
      <CatalogSelect
        id={id}
        aria-label={label}
        kind="bill-product"
        hideCountryFilter
        required
        records={products}
        loading={!!country && !data && !error}
        disabled={!products.length}
        value={selected?.id ?? ''}
        onChange={(event) => {
          // Keep the dashboard's numeric picker IDs out of Growth requests.
          const product = products.find((row) => String(row.id) === event.target.value);
          change({ biller: product?.code || '' });
        }}
      >
        <option value="">
          {!country
            ? t('Choose a country first', 'Choisissez d’abord un pays')
            : data && !products.length
              ? t('No bill products', 'Aucun produit de facturation')
              : t('Choose a product', 'Choisir un produit')}
        </option>
        {products.map((row) => (
          <option value={row.id} key={row.id}>
            {row.displayName || row.name || row.code}
          </option>
        ))}
      </CatalogSelect>
      {error && (
        <div className={s.row} role="alert">
          {t('Couldn’t load products.', 'Produits indisponibles.')}
          <button type="button" className={s.link} onClick={retry}>
            {t('Retry', 'Réessayer')}
          </button>
        </div>
      )}
    </div>
  );
}

export function ReportPickers({ country, biller, change, catalog, markets }) {
  const { t, locale } = useGrowth();
  const id = useId();
  const label = t('Country', 'Pays');
  const required = biller !== undefined;
  const countries = useMemo(() => {
    const names = new Intl.DisplayNames([locale], { type: 'region' });
    const codes = new Set([
      ...(catalog?.markets || []),
      ...(markets || []).map((row) => row.country),
      ...COUNTRIES.map((row) => row.cca2)
    ]);
    const records = [...codes]
      .filter((code) => /^[A-Z]{2}$/.test(code))
      .map((alpha2Code) => ({ alpha2Code, name: names.of(alpha2Code) }));
    return records.length ? records : undefined;
  }, [catalog, markets, locale]);
  return (
    <>
      <div className={s.field}>
        <label htmlFor={id}>{label}</label>
        <CountrySelect
          id={id}
          aria-label={label}
          required={required}
          records={countries}
          emptyLabel={required ? t('Choose a country', 'Choisir un pays') : t('All countries', 'Tous les pays')}
          value={country}
          onChange={(event) => change({ country: event.target.value, biller: '' })}
        />
      </div>
      {required && <BillProduct {...{ country, biller, change }} />}
    </>
  );
}
