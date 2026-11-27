/* URL เว็บแอป Google Apps Script (ลงท้ายด้วย /exec) */
window.COUNCIL_API_URL = 'https://script.google.com/macros/s/AKfycbwUaXWdpqiV7yIKVjKL3DyApbnEk0O-jAW9cK2myfguwYlPrCYvyU4DjW4RqYejWpWu/exec';

// Primary: direct CORS simple POST (text/plain;charset=utf-8 -> Apps Script returns ACAO:* JSON).
// Fallback: hidden iframe postMessage bridge if direct fetch is ever blocked by a strict network.
(() => {
  let nextId = 0;
  const timeoutMs = 25000;
  let browserClientId = '';
  try {
    browserClientId = localStorage.getItem('council-login-client-id') || '';
    if (!/^[A-Za-z0-9_-]{8,80}$/.test(browserClientId)) {
      browserClientId = crypto.randomUUID ? crypto.randomUUID() : `client-${Date.now()}-${Math.random().toString(16).slice(2)}`;
      localStorage.setItem('council-login-client-id', browserClientId);
    }
  } catch { browserClientId = `client-${Date.now()}-${Math.random().toString(16).slice(2)}`; }

  const postViaFetch = async (requestPayload) => {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
      const response = await fetch(window.COUNCIL_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(requestPayload),
        redirect: 'follow',
        signal: controller?.signal
      });
      if (!response.ok) throw new Error(`ระบบตอบกลับสถานะ ${response.status}`);
      const text = await response.text();
      return JSON.parse(text);
    } catch (error) {
      if (error?.name === 'AbortError') throw new Error('การเชื่อมต่อใช้เวลานานเกินไป กรุณาลองใหม่');
      throw error;
    } finally {
      if (timer) clearTimeout(timer);
    }
  };

  const postViaIframe = (requestPayload) => new Promise((resolve, reject) => {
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
      if (!originIsGoogleScript) return;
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

  window.councilApi = async (payload) => {
    const requestPayload = payload?.action === 'login' ? { ...payload, clientId: browserClientId } : (payload || {});
    try {
      return await postViaFetch(requestPayload);
    } catch (fetchError) {
      if (fetchError && /ใช้เวลานานเกินไป/.test(fetchError.message || '')) throw fetchError;
      return await postViaIframe(requestPayload);
    }
  };
})();
