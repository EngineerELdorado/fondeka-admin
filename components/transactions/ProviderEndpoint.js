import { providerHttpEndpoint } from '@/lib/provider-http-endpoint';

export default function ProviderEndpoint({ event, onCopy }) {
  const request = providerHttpEndpoint(event);
  if (!request) return null;
  if (request.local || request.unavailable) {
    return <div style={{ color: 'var(--muted)', fontSize: '12px' }}>
      {request.local ? 'Local event · No outbound HTTP request for this event.' : 'HTTP endpoint · Not recorded for this event.'}
    </div>;
  }
  const copy = `${request.method} ${request.endpoint}`;
  return <div style={{ display: 'grid', gap: '0.35rem', minWidth: 0 }} aria-label="Provider HTTP request">
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
      <span style={{ color: 'var(--muted)', fontSize: '12px', fontWeight: 700 }}>HTTP request</span>
      {onCopy ? <button type="button" className="btn btn-sm" aria-label="Copy provider endpoint"
        onClick={() => onCopy(copy, 'Provider endpoint')}>Copy endpoint</button> : null}
    </div>
    <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.5rem', minWidth: 0, flexWrap: 'wrap' }}>
      <span style={{ fontSize: '12px', fontWeight: 800, border: '1px solid var(--border)', borderRadius: '4px', padding: '0.15rem 0.4rem' }}>{request.method}</span>
      <code style={{ fontSize: '12px', overflowWrap: 'anywhere', minWidth: 0, flex: '1 1 200px', userSelect: 'text' }}>{request.endpoint}</code>
      {request.httpStatus ? <span style={{ color: 'var(--muted)', fontSize: '12px' }}>HTTP {request.httpStatus}</span> : null}
    </div>
  </div>;
}
