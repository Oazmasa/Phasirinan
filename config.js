/* URL เว็บแอป Google Apps Script (ลงท้ายด้วย /exec) */
window.COUNCIL_API_URL = 'https://script.google.com/macros/s/AKfycbwUaXWdpqiV7yIKVjKL3DyApbnEk0O-jAW9cK2myfguwYlPrCYvyU4DjW4RqYejWpWu/exec';

// POST through a hidden iframe. Apps Script redirects ContentService replies,
// which browsers on some origins cannot read with fetch due to CORS.
(() => {
  let nextId = 0;
  const timeoutMs = 20000;
  let browserClientId = '';
  try {
    browserClientId = localStorage.getItem('council-login-client-id') || '';
    if (!/^[A-Za-z0-9_-]{8,80}$/.test(browserClientId)) {
      browserClientId = crypto.randomUUID ? crypto.randomUUID() : `client-${Date.now()}-${Math.random().toString(16).slice(2)}`;
      localStorage.setItem('council-login-client-id', browserClientId);
    }
  } catch { browserClientId = `client-${Date.now()}-${Math.random().toString(16).slice(2)}`; }

  window.councilApi = (payload) => new Promise((resolve, reject) => {
    const id = `council-${Date.now()}-${++nextId}`;
    const frame = document.createElement('iframe');
    frame.name = `council-frame-${id}`;
    frame.hidden = true;
    frame.title = 'เชื่อมต่อระบบสภา';
    const form = document.createElement('form');
    form.method = 'POST';
    form.action = window.COUNCIL_API_URL;
    form.target = frame.name;
    form.hidden = true;
    const requestPayload = payload?.action === 'login' ? { ...payload, clientId: browserClientId } : (payload || {});
    const fields = { payload: JSON.stringify(requestPayload), requestId: id, transport: 'iframe', targetOrigin: window.location.origin };
    for (const [name, value] of Object.entries(fields)) {
      const input = document.createElement('input');
      input.type = 'hidden'; input.name = name; input.value = value;
      form.appendChild(input);
    }
    const cleanup = () => {
      clearTimeout(timer);
      window.removeEventListener('message', onMessage);
      form.remove(); frame.remove();
    };
    const onMessage = (event) => {
      const data = event.data || {};
      let originIsGoogleScript = false;
      try {
        const host = new URL(event.origin).hostname;
        originIsGoogleScript = host === 'script.google.com' || host === 'script.googleusercontent.com' || host.endsWith('.script.googleusercontent.com');
      } catch { return; }
      const sourceIsRequestFrame = event.source === frame.contentWindow;
      if (!originIsGoogleScript || !sourceIsRequestFrame) return;
      if (data.type !== 'council-api-response' || data.id !== id) return;
      cleanup();
      if (data.error) reject(new Error(data.error));
      else resolve(data.result);
    };
    const timer = setTimeout(() => {
      cleanup(); reject(new Error('การเชื่อมต่อใช้เวลานานเกินไป กรุณาลองใหม่'));
    }, timeoutMs);
    window.addEventListener('message', onMessage);
    document.body.append(frame, form);
    form.submit();
    form.remove();
  });
})();
