// One notification stream per authenticated dashboard, independent of list filters.
export function watchSupportFeed({ fetchPage, publish, denied, failed, onFocus }) {
  let stopped = false, timer, request, page, loadingMore = false, delay = 9000;
  async function load(more = false) {
    if (stopped || (more && (!page?.hasMore || loadingMore))) return;
    if (more) loadingMore = true;
    clearTimeout(timer);
    request?.abort();
    const controller = new AbortController();
    request = controller;
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const result = await fetchPage({ size: 30, ...(more ? { before: page.nextBefore } : {}) }, controller.signal);
      if (stopped || controller !== request) return;
      page = more ? { ...result, content: [...page.content, ...result.content] } : result;
      delay = 9000;
      publish(page);
    } catch (error) {
      if (stopped || controller !== request) return;
      if (error?.status === 403) {
        stop();
        denied();
        return;
      }
      delay = Math.min(delay * 2, 60000);
      failed();
    } finally {
      clearTimeout(timeout);
      if (!stopped && controller === request) {
        loadingMore = false;
        timer = setTimeout(tick, delay);
      }
    }
  }
  function tick() {
    if (!document.hidden) return load();
  }
  function resume() {
    if (!document.hidden) { onFocus(); tick(); }
  }
  function stop() {
    stopped = true;
    request?.abort();
    clearTimeout(timer);
    window.removeEventListener('focus', resume);
    document.removeEventListener('visibilitychange', resume);
  }
  window.addEventListener('focus', resume);
  document.addEventListener('visibilitychange', resume);
  tick();
  return { refresh: () => load(), more: () => load(true), stop };
}
