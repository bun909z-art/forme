(function () {
  'use strict';

  const isDemo = /^\/demo(?:\/|\.html)?$/.test(location.pathname);
  const preview = !isDemo && new URLSearchParams(location.search).get('preview') === '1';

  function watch(resources, render, onError = () => {}) {
    const snapshot = {};
    const signatures = {};
    const pending = new Set(resources);
    let timer;
    let loading = false;

    function queue(names, delay = 65) {
      for (const name of names) if (resources.includes(name)) pending.add(name);
      if (!loading && pending.size) {
        clearTimeout(timer);
        timer = setTimeout(refresh, delay);
      }
    }

    async function refresh() {
      loading = true;
      const batch = [...pending];
      pending.clear();
      const changed = new Set();
      const failures = [];
      try {
        await Promise.all(batch.map(async name => {
          try {
            const response = await fetch('/api/' + name, { cache: 'no-store' });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const value = (await response.json()).config;
            if (!value || typeof value !== 'object' || Array.isArray(value)) {
              throw new Error('Dữ liệu cập nhật không hợp lệ.');
            }
            const signature = JSON.stringify(value);
            if (signature !== signatures[name]) {
              snapshot[name] = value;
              signatures[name] = signature;
              changed.add(name);
            }
          } catch {
            failures.push(name);
          }
        }));
        if (failures.length) onError(failures, snapshot);
        if (!changed.size) return;
        render(snapshot, changed);
      } catch (error) {
        console.error('Không thể hiển thị dữ liệu cập nhật:', error);
      } finally {
        loading = false;
        const delay = pending.size ? 65 : 5000;
        queue(preview ? [] : failures, delay);
      }
    }

    queue([], 0);
    if (preview) return;

    const stream = typeof EventSource === 'function' ? new EventSource('/api/live') : null;
    if (stream) {
      stream.addEventListener('open', () => queue(resources));
      stream.addEventListener('update', event => queue([event.data]));
    }
    setInterval(() => {
      if (!stream || stream.readyState !== EventSource.OPEN) queue(resources);
    }, 15000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) queue(resources); });
    window.addEventListener('pageshow', event => { if (event.persisted) queue(resources); });
  }

  window.HQLive = { watch };
})();
