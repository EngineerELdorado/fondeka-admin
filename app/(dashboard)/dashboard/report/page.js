'use client';

import DateTimeFilter from '@/components/DateTimeFilter';
import { dateFilterMillis, assertDateFilterRange } from '@/lib/date-filters';

import { NonRegulatorContent } from '@/components/RegulatorPresentation';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { StatCard } from '@/components/StatCard';

export default function ReportPage() {
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [report, setReport] = useState(null);
  const [error, setError] = useState(null);

  const fetchReport = () => {
    let start, end;
    try {
      assertDateFilterRange(startDate, endDate);
      start = dateFilterMillis(startDate) ?? undefined;
      end = dateFilterMillis(endDate, { boundary: 'end' }) ?? undefined;
      setError(null);
    } catch (err) { setError(err.message); return; }
    api.getReport(start, end)
      .then(setReport)
      .catch((err) => setError(err.message));
  };

  useEffect(() => {
    fetchReport();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div className="card" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '1rem' }}>
        <div>
          <label htmlFor="start">Start date</label>
          <DateTimeFilter boundary="start" id="start" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
        </div>
        <div>
          <label htmlFor="end">End date</label>
          <DateTimeFilter boundary="end" id="end" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
        </div>
        <div style={{ alignSelf: 'end' }}>
          <button
            type="button"
            onClick={fetchReport}
            style={{
              width: '100%',
              padding: '0.8rem 1rem',
              border: 'none',
              borderRadius: '10px',
              background: 'var(--fondeka-green)',
              color: '#fff',
              fontWeight: 700,
              cursor: 'pointer'
            }}
          >
            Refresh
          </button>
        </div>
      </div>

      {error && <div className="card" style={{ color: '#b91c1c', fontWeight: 600 }}>{error}</div>}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '1rem' }}>
        <StatCard title="Accounts" value={report?.totalAccounts ?? '—'} />
        <NonRegulatorContent><StatCard title="Loans" value={report?.totalLoans ?? '—'} /></NonRegulatorContent>
        <NonRegulatorContent><StatCard title="Approved loans" value={report?.totalApprovedLoans ?? '—'} /></NonRegulatorContent>
        <NonRegulatorContent><StatCard title="Rejected loans" value={report?.totalRejectedLoans ?? '—'} /></NonRegulatorContent>
        <StatCard title="Transactions" value={report?.totalTransactions ?? '—'} />
        <StatCard title="Pending KYC" value={report?.totalPendingKyc ?? '—'} />
      </div>
    </div>
  );
}
