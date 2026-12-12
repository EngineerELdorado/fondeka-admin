'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { regidesoSites } from '@/lib/regideso';

export default function RegidesoProvinceSelect({ value, onChange, disabled = false }) {
  const [sites, setSites] = useState([]), [loading, setLoading] = useState(true), [error, setError] = useState(''), [reload, setReload] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true); setError('');
    (async () => {
      try {
        const result = regidesoSites(await api.regideso.sites());
        if (active) setSites(result);
      } catch (error) {
        if (active) setError(error.status === 404 ? 'REGIDESO provinces are unavailable on this backend.' : error.message || 'REGIDESO provinces could not be loaded.');
      } finally { if (active) setLoading(false); }
    })();
    return () => { active = false; };
  }, [reload]);
  const listed = sites.some(site => site.acronym === value);
  return <div style={{ display: 'grid', gap: '.35rem' }}>
    <label htmlFor="regidesoProvince">REGIDESO province</label>
    <select id="regidesoProvince" value={value} required disabled={disabled || loading || Boolean(error) || !sites.length} onChange={event => {
      if (sites.some(site => site.acronym === event.target.value)) onChange(event.target.value);
    }}>
      <option value="">Select province</option>
      {value && !listed && <option value={value}>{value} — saved province</option>}
      {sites.map(site => <option key={site.id} value={site.acronym}>{site.name} ({site.acronym}){site.simulated === true ? ' · Simulated' : ''}</option>)}
    </select>
    {loading && <small role="status">Loading REGIDESO provinces…</small>}
    {error && <small role="alert">{error}</small>}
    {!loading && !error && !sites.length && <small role="status">No provinces returned for this environment.</small>}
    {!loading && (error || !sites.length) && <div><button type="button" className="btn-neutral" disabled={disabled} onClick={() => setReload(count => count + 1)}>Retry provinces</button></div>}
    {!loading && !error && sites.some(site => site.simulated === true) && <small style={{ color: 'var(--muted)' }}>Simulated province catalogue for development.</small>}
    {value && !listed && !loading && <small style={{ color: 'var(--muted)' }}>The saved province is retained. Select a returned province to change it.</small>}
  </div>;
}
