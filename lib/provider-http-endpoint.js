const METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS', 'TRACE', 'CONNECT']);
const PROVIDER_EVENTS = new Set(['REQUEST', 'RESPONSE', 'ERROR', 'PROVIDER_REQUEST', 'PROVIDER_RESPONSE', 'PROVIDER_ERROR']);
const operationEndpoint = /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS|TRACE|CONNECT)\s+((?:https?:\/\/|\/)[^\r\n]+)$/i;
const object = (value) => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
const methodOf = (value) => typeof value === 'string' && METHODS.has(value.trim().toUpperCase()) ? value.trim().toUpperCase() : null;

function safeEndpoint(value) {
  if (typeof value !== 'string' || value.length > 8192 || /[\u0000-\u001f\u007f]/.test(value)) return null;
  const text = value.trim(), relative = text.startsWith('/') && !text.startsWith('//');
  if (!relative && !/^https?:\/\//i.test(text)) return null;
  try {
    const url = new URL(text, relative ? 'https://relative.invalid' : undefined);
    if (!['http:', 'https:'].includes(url.protocol)) return null;
    url.username = ''; url.password = ''; url.hash = '';
    for (const key of [...url.searchParams.keys()]) {
      const normalized = key.replace(/[^a-z]/gi, '').toLowerCase();
      if (/token|secret|password|signature|apikey|authorization|credential/.test(normalized) || ['key', 'digest'].includes(normalized)) {
        url.searchParams.set(key, '[redacted]');
      }
    }
    return relative ? url.pathname + url.search : url.toString();
  } catch { return null; }
}

/** Use this event's recorded destination only; never infer it from another request or a callback URL. */
export function providerHttpEndpoint(event) {
  if (!event || typeof event !== 'object') return null;
  const type = String(event.type || event.eventType || '').toUpperCase();
  const exchange = object(event.httpExchange), payload = object(event.payload);
  if (!PROVIDER_EVENTS.has(type) && !Object.keys(exchange).length) return null;
  if (payload.providerRequestAttempted === false || String(payload.phase || '').startsWith('PRE_') &&
      payload.cardIssuanceRequestAttempted === false) return { local: true };
  const metadata = Object.keys(exchange).length ? exchange : payload;
  let method = methodOf(metadata.method) || methodOf(metadata.httpMethod);
  let endpoint = safeEndpoint(metadata.url) || safeEndpoint(metadata.path) || safeEndpoint(metadata.endpoint);
  let source = metadata.endpointSource || 'RECORDED_METADATA';
  if (!method || !endpoint) {
    const operation = typeof event.operation === 'string' ? event.operation.trim().match(operationEndpoint) : null;
    method = operation ? methodOf(operation[1]) : null;
    endpoint = operation ? safeEndpoint(operation[2]) : null;
    source = 'RECORDED_OPERATION';
  }
  if (!method || !endpoint) return { unavailable: true };
  const rawStatus = metadata.httpStatus;
  const status = /^\d{3}$/.test(String(rawStatus)) ? Number(rawStatus) : null;
  return { method, endpoint, source, httpStatus: status >= 100 && status <= 599 ? status : null };
}
