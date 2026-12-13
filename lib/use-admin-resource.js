'use client';

import { useCallback, useEffect, useState } from 'react';

export function useAdminResource(key, load) {
  const [revision, setRevision] = useState(0), [state, setState] = useState(null);
  const identity = JSON.stringify([key, revision]);
  useEffect(() => {
    const abort = new AbortController();setState({ identity, loading: true });
    Promise.resolve().then(() => !abort.signal.aborted && load(abort.signal)).then(data => { if (!abort.signal.aborted) setState({ identity, data }); })
      .catch(error => { if (!abort.signal.aborted) setState({ identity, error: error.message || 'Unable to load this resource.' }); });
    return () => abort.abort();
  }, [identity, load]);
  const reload = useCallback(() => setRevision(value => value + 1), []);
  return { ...(state?.identity === identity ? state : { loading: true }), reload };
}
