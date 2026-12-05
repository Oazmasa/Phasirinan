/* Client Diagnostics, Error Capture (Sentry-style), API APM Traces (Datadog-style)
 * & Web Performance / Security Self-Check Module.
 * Never logs passwords, session tokens, or private user payloads.
 */
(() => {
  const ERR_KEY = 'council-diagnostics-errors-v1';
  const API_KEY = 'council-diagnostics-api-v1';
  const MAX_ERRORS = 50;
  const MAX_TRACES = 60;
  const SLOW_API_MS = 2500;

  const redact = (value) => String(value || '')
    .replace(/(token|password|passwd|secret|authorization)\s*[:=]\s*[^\s,&"'}]+/gi, '$1=[REDACTED]')
    .replace(/staging-(?:dev|admin)-session-v\d+/gi, '[REDACTED_SESSION]')
    .slice(0, 320);

  const readList = (key) => {
    try {
      const parsed = JSON.parse(localStorage.getItem(key) || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };

  const writeList = (key, items) => {
    try {
      localStorage.setItem(key, JSON.stringify(items));
    } catch { /* Avoid cascading failures if storage is full */ }
  };

  const formatTime = (ts) => {
    try {
      return new Intl.DateTimeFormat('th-TH', { dateStyle: 'short', timeStyle: 'medium' }).format(new Date(ts));
    } catch {
      return new Date(ts).toISOString();
    }
  };

  const pageName = () => (window.location.pathname.split('/').pop() || 'index.html').slice(0, 60);

  function recordError(type, message, source = '', stack = '') {
    const cleanMsg = redact(message || 'Unknown error');
    const cleanSource = redact(source || '');
    const cleanStack = redact(stack || '');
    const now = Date.now();
    const list = readList(ERR_KEY);
    // Deduplicate identical consecutive error within 5 seconds
    const latest = list[0];
    if (latest && latest.message === cleanMsg && latest.page === pageName() && (now - Number(latest.ts || 0)) < 5000) {
      latest.count = Number(latest.count || 1) + 1;
      latest.ts = now;
      latest.time = formatTime(now);
      writeList(ERR_KEY, list);
    } else {
      list.unshift({
        id: `err-${now}-${Math.random().toString(16).slice(2, 6)}`,
        ts: now,
        time: formatTime(now),
        page: pageName(),
        type: String(type || 'error'),
        message: cleanMsg,
        source: cleanSource,
        stack: cleanStack,
        count: 1
      });
      writeList(ERR_KEY, list.slice(0, MAX_ERRORS));
    }
    document.dispatchEvent(new CustomEvent('council-diagnostics:updated'));
  }

  function recordApiTrace(action, ok, durationMs, errorMessage = '') {
    const now = Date.now();
    const list = readList(API_KEY);
    list.unshift({
      id: `api-${now}-${Math.random().toString(16).slice(2, 6)}`,
      ts: now,
      time: formatTime(now),
      page: pageName(),
      action: String(action || 'unknown').slice(0, 50),
      ok: Boolean(ok),
      ms: Math.max(0, Math.round(durationMs)),
      slow: durationMs >= SLOW_API_MS,
      error: ok ? '' : redact(errorMessage)
    });
    writeList(API_KEY, list.slice(0, MAX_TRACES));
    document.dispatchEvent(new CustomEvent('council-diagnostics:updated'));
  }

  // Global error & unhandled promise rejection capture
  window.addEventListener('error', (event) => {
    const err = event.error;
    const src = event.filename ? `${event.filename.split('/').pop()}:${event.lineno || 0}:${event.colno || 0}` : '';
    recordError('runtime', event.message || err?.message || 'Script error', src, err?.stack || '');
  });

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason;
    const msg = reason instanceof Error ? reason.message : String(reason || 'Unhandled promise rejection');
    const stack = reason instanceof Error ? (reason.stack || '') : '';
    recordError('promise', msg, pageName(), stack);
  });

  // Transparent APM instrumentation wrapper for window.councilApi
  function wrapCouncilApi() {
    const original = window.councilApi;
    if (typeof original !== 'function' || original.__councilInstrumented) return;
    const wrapped = async function councilApiInstrumented(payload = {}) {
      const action = payload && typeof payload === 'object' ? String(payload.action || 'unknown') : 'unknown';
      const start = performance.now();
      try {
        const result = await original.apply(this, arguments);
        const ms = performance.now() - start;
        const ok = Boolean(result && result.ok !== false);
        recordApiTrace(action, ok, ms, ok ? '' : (result?.error || 'API returned ok=false'));
        return result;
      } catch (err) {
        const ms = performance.now() - start;
        recordApiTrace(action, false, ms, err?.message || 'Network or runtime error');
        throw err;
      }
    };
    wrapped.__councilInstrumented = true;
    window.councilApi = wrapped;
  }
  wrapCouncilApi();
  document.addEventListener('DOMContentLoaded', wrapCouncilApi);

  // Web Performance Metrics Collector (Core Web Vitals / Navigation Timing)
  const perfMetrics = { fcpMs: null, lcpMs: null, cls: 0 };
  if ('PerformanceObserver' in window) {
    try {
      const paintObs = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (entry.name === 'first-contentful-paint') perfMetrics.fcpMs = Math.round(entry.startTime);
        }
      });
      paintObs.observe({ type: 'paint', buffered: true });
    } catch {}
    try {
      const lcpObs = new PerformanceObserver((list) => {
        const entries = list.getEntries();
        const last = entries[entries.length - 1];
        if (last) perfMetrics.lcpMs = Math.round(last.startTime);
      });
      lcpObs.observe({ type: 'largest-contentful-paint', buffered: true });
    } catch {}
    try {
      const clsObs = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (!entry.hadRecentInput) perfMetrics.cls = Number((perfMetrics.cls + entry.value).toFixed(4));
        }
      });
      clsObs.observe({ type: 'layout-shift', buffered: true });
    } catch {}
  }

  function getPerfSnapshot() {
    const nav = performance.getEntriesByType?.('navigation')?.[0];
    const ttfbMs = nav ? Math.max(0, Math.round(nav.responseStart - nav.requestStart)) : null;
    const dclMs = nav ? Math.max(0, Math.round(nav.domContentLoadedEventEnd)) : null;
    const loadMs = nav && nav.loadEventEnd > 0 ? Math.max(0, Math.round(nav.loadEventEnd)) : null;
    return {
      ttfbMs,
      fcpMs: perfMetrics.fcpMs,
      lcpMs: perfMetrics.lcpMs,
      cls: perfMetrics.cls,
      dclMs,
      loadMs
    };
  }

  function getStorageStats() {
    let totalBytes = 0;
    let councilKeys = 0;
    const corruptKeys = [];
    try {
      for (let i = 0; i < localStorage.length; i += 1) {
        const k = localStorage.key(i);
        if (!k) continue;
        const v = localStorage.getItem(k) || '';
        totalBytes += (k.length + v.length) * 2;
        if (k.startsWith('council-')) {
          councilKeys += 1;
          if (/^[\[{]/.test(v.trim())) {
            try { JSON.parse(v); } catch { corruptKeys.push(k); }
          }
        }
      }
    } catch {}
    const kb = Number((totalBytes / 1024).toFixed(1));
    const quotaPct = Math.min(100, Math.round((totalBytes / (5 * 1024 * 1024)) * 100));
    return { kb, quotaPct, councilKeys, corruptKeys };
  }

  function inspectDomAndA11y() {
    const issues = [];
    // 1. Duplicate IDs
    const seen = new Set();
    const dupIds = [];
    document.querySelectorAll('[id]').forEach((el) => {
      if (seen.has(el.id)) dupIds.push(el.id);
      else seen.add(el.id);
    });
    if (dupIds.length) issues.push(`พบ ID ซ้ำใน DOM: ${dupIds.slice(0, 5).join(', ')}`);

    // 2. Broken aria-labelledby targets
    const brokenAria = [];
    document.querySelectorAll('[aria-labelledby]').forEach((el) => {
      const ids = String(el.getAttribute('aria-labelledby') || '').trim().split(/\s+/).filter(Boolean);
      ids.forEach((refId) => {
        if (!document.getElementById(refId)) brokenAria.push(refId);
      });
    });
    if (brokenAria.length) issues.push(`พบ aria-labelledby ชี้ไปยัง ID ที่ไม่มีอยู่: ${brokenAria.slice(0, 5).join(', ')}`);

    // 3. Images without alt attribute
    const missingAlt = document.querySelectorAll('img:not([alt])').length;
    if (missingAlt > 0) issues.push(`พบรูปภาพที่ไม่มีแอตทริบิวต์ alt จำนวน ${missingAlt} รูป`);

    return issues;
  }

  async function runSelfCheck() {
    const checks = [];
    const storage = getStorageStats();
    const perf = getPerfSnapshot();
    const errors = readList(ERR_KEY);
    const traces = readList(API_KEY);

    // 1. Environment & API config
    const hasApi = Boolean(window.COUNCIL_API_URL && typeof window.councilApi === 'function');
    checks.push({
      name: 'การเชื่อมต่อ Config & API',
      status: hasApi ? 'pass' : 'fail',
      detail: hasApi
        ? `พร้อมใช้งาน (${window.COUNCIL_ENVIRONMENT === 'staging' ? 'เว็บทดลอง Local Staging' : 'เว็บจริง Live API'})`
        : 'ไม่พบ window.COUNCIL_API_URL หรือ window.councilApi'
    });

    // 2. HTTPS / Transport security
    const isLocal = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
    const isSecure = location.protocol === 'https:' || isLocal;
    checks.push({
      name: 'ความปลอดภัยโปรโตคอล (HTTPS)',
      status: isSecure ? 'pass' : 'warn',
      detail: isLocal ? 'รันบน Localhost (โหมดทดลองปลอดภัย)' : (isSecure ? 'เชื่อมต่อผ่าน HTTPS ปกติ' : 'ควรเปิดผ่าน HTTPS เท่านั้น')
    });

    // 3. Credential hygiene (no plaintext password in staging storage)
    let hasPlaintextCred = false;
    try {
      const cred = JSON.parse(localStorage.getItem('council-staging-credentials-v2') || 'null');
      if (cred && typeof cred.password === 'string' && cred.password.length > 0) hasPlaintextCred = true;
    } catch {}
    checks.push({
      name: 'ความปลอดภัยข้อมูลรหัสผ่าน',
      status: hasPlaintextCred ? 'warn' : 'pass',
      detail: hasPlaintextCred ? 'พบคีย์รหัสผ่านแบบไม่แฮชค้างใน localStorage' : 'ไม่พบรหัสผ่านแบบข้อความธรรมดาในพื้นที่จัดเก็บ'
    });

    // 4. LocalStorage JSON integrity & quota
    checks.push({
      name: 'ความสมบูรณ์ของข้อมูล LocalStorage',
      status: storage.corruptKeys.length ? 'fail' : (storage.quotaPct > 75 ? 'warn' : 'pass'),
      detail: storage.corruptKeys.length
        ? `พบคีย์ JSON เสียหาย: ${storage.corruptKeys.join(', ')}`
        : `ปกติทุกคีย์ (${storage.councilKeys} คีย์ · ใช้พื้นที่ ${storage.kb} KB / ~${storage.quotaPct}%)`
    });

    // 5. DOM & Accessibility
    const domIssues = inspectDomAndA11y();
    checks.push({
      name: 'โครงสร้าง DOM & Accessibility (A11y)',
      status: domIssues.length ? 'warn' : 'pass',
      detail: domIssues.length ? domIssues.join(' · ') : 'ไม่พบ ID ซ้ำ, ARIA ชี้ผิดเป้า หรือรูปขาด alt'
    });

    // 6. Core Web Vitals / Performance
    const clsVal = perf.cls ?? 0;
    const fcpVal = perf.fcpMs;
    const perfBad = clsVal > 0.25 || (fcpVal !== null && fcpVal > 3000);
    const perfWarn = clsVal > 0.1 || (fcpVal !== null && fcpVal > 1800);
    checks.push({
      name: 'ประสิทธิภาพหน้าเว็บ (Web Perf)',
      status: perfBad ? 'fail' : (perfWarn ? 'warn' : 'pass'),
      detail: `TTFB ${perf.ttfbMs ?? '—'} ms · FCP ${fcpVal ?? '—'} ms · CLS ${clsVal}`
    });

    // 7. Runtime JS Error Budget
    const recentErrs = errors.filter(e => Date.now() - Number(e.ts || 0) < 86400000).length;
    checks.push({
      name: 'บั๊กระหว่างทำงาน 24 ชม. ล่าสุด',
      status: recentErrs === 0 ? 'pass' : (recentErrs <= 3 ? 'warn' : 'fail'),
      detail: recentErrs === 0 ? 'ไม่พบข้อผิดพลาด JavaScript ใน 24 ชั่วโมงล่าสุด' : `พบ ${recentErrs} เหตุการณ์ (เปิดดูรายละเอียดในแท็บรายการบั๊ก)`
    });

    // 8. Live API Health Probe
    if (typeof window.councilApi === 'function') {
      const start = performance.now();
      try {
        const res = await window.councilApi({ action: 'publicSystemConfig' });
        const ms = Math.max(1, Math.round(performance.now() - start));
        const ok = Boolean(res && res.ok);
        checks.push({
          name: 'การตอบสนองระบบหลังบ้าน (API Probe)',
          status: !ok ? 'fail' : (ms > SLOW_API_MS ? 'warn' : 'pass'),
          detail: ok ? `ตอบกลับปกติใน ${ms} ms (โหมดปิดปรับปรุง: ${res.config?.maintenance ? 'เปิด' : 'ปิด'})` : (res?.error || 'API ตอบกลับผิดปกติ')
        });
      } catch (err) {
        checks.push({
          name: 'การตอบสนองระบบหลังบ้าน (API Probe)',
          status: 'fail',
          detail: redact(err?.message || 'เชื่อมต่อ API ไม่ได้')
        });
      }
    }

    const failCount = checks.filter(c => c.status === 'fail').length;
    const warnCount = checks.filter(c => c.status === 'warn').length;
    return {
      at: formatTime(Date.now()),
      summary: { total: checks.length, pass: checks.length - failCount - warnCount, warn: warnCount, fail: failCount },
      checks,
      perf,
      storage,
      recentApiCount: traces.length
    };
  }

  function exportReport() {
    const payload = {
      exportedAt: new Date().toISOString(),
      environment: window.COUNCIL_ENVIRONMENT || 'live',
      page: pageName(),
      userAgent: navigator.userAgent,
      perf: getPerfSnapshot(),
      storage: getStorageStats(),
      errors: readList(ERR_KEY),
      apiTraces: readList(API_KEY)
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `council-diagnostics-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  window.CouncilDiagnostics = {
    getErrors: () => readList(ERR_KEY),
    getApiTraces: () => readList(API_KEY),
    getPerfSnapshot,
    getStorageStats,
    runSelfCheck,
    exportReport,
    clearErrors: () => { writeList(ERR_KEY, []); document.dispatchEvent(new CustomEvent('council-diagnostics:updated')); },
    clearTraces: () => { writeList(API_KEY, []); document.dispatchEvent(new CustomEvent('council-diagnostics:updated')); },
    recordError
  };

  /* ========================================================================
     DEV ADMIN CONSOLE DIAGNOSTICS PANEL (admin.html -> #devDiagCard)
     ======================================================================== */
  document.addEventListener('DOMContentLoaded', () => {
    const card = document.getElementById('devDiagCard');
    if (!card) return;
    const $id = (id) => document.getElementById(id);
    let activeTab = 'errors';

    function renderTelemetry() {
      const errors = readList(ERR_KEY);
      const traces = readList(API_KEY);
      const perf = getPerfSnapshot();
      const storage = getStorageStats();

      if ($id('diagErrCount')) {
        $id('diagErrCount').textContent = errors.length === 0 ? '0 (สะอาด)' : `${errors.length} รายการ`;
      }
      if ($id('diagApiStats')) {
        if (!traces.length) {
          $id('diagApiStats').textContent = 'ยังไม่มีคำขอ';
        } else {
          const okCount = traces.filter(t => t.ok).length;
          const rate = Math.round((okCount / traces.length) * 100);
          const avg = Math.round(traces.reduce((s, t) => s + Number(t.ms || 0), 0) / traces.length);
          $id('diagApiStats').textContent = `${rate}% · เฉลี่ย ${avg} ms`;
        }
      }
      if ($id('diagPerfStats')) {
        const fcp = perf.fcpMs !== null ? `FCP ${perf.fcpMs}ms` : `DCL ${perf.dclMs ?? '—'}ms`;
        $id('diagPerfStats').textContent = `${fcp} · CLS ${perf.cls}`;
      }
      if ($id('diagStorageStats')) {
        $id('diagStorageStats').textContent = `${storage.kb} KB (${storage.quotaPct}%)`;
      }

      const listEl = $id('devDiagList');
      if (!listEl) return;

      if (activeTab === 'errors') {
        if (!errors.length) {
          const empty = document.createElement('div');
          empty.className = 'admin-empty';
          empty.textContent = 'ยังไม่พบข้อผิดพลาด JavaScript (ระบบทำงานราบรื่นดี)';
          listEl.replaceChildren(empty);
          return;
        }
        const frag = document.createDocumentFragment();
        errors.slice(0, 30).forEach((err) => {
          const row = document.createElement('article');
          row.className = 'announcement-item dev-log-row is-denied';
          const top = document.createElement('div');
          top.className = 'dev-log-top';
          const title = document.createElement('strong');
          title.textContent = `[${err.type}] ${err.page}${err.count > 1 ? ` (×${err.count})` : ''}`;
          const time = document.createElement('time');
          time.textContent = err.time || '';
          top.append(title, time);
          const msg = document.createElement('p');
          msg.className = 'dev-user-meta';
          msg.textContent = `${err.message}${err.source ? ` · ${err.source}` : ''}`;
          row.append(top, msg);
          frag.append(row);
        });
        listEl.replaceChildren(frag);
      } else {
        if (!traces.length) {
          const empty = document.createElement('div');
          empty.className = 'admin-empty';
          empty.textContent = 'ยังไม่มีบันทึกการเรียก API';
          listEl.replaceChildren(empty);
          return;
        }
        const frag = document.createDocumentFragment();
        traces.slice(0, 40).forEach((t) => {
          const row = document.createElement('article');
          row.className = `announcement-item dev-log-row${t.ok ? '' : ' is-denied'}`;
          const top = document.createElement('div');
          top.className = 'dev-log-top';
          const title = document.createElement('strong');
          title.textContent = `${t.ok ? 'OK' : 'FAIL'} · ${t.action} (${t.ms} ms${t.slow ? ' · ช้า' : ''})`;
          const time = document.createElement('time');
          time.textContent = `${t.page} · ${t.time || ''}`;
          top.append(title, time);
          row.append(top);
          if (t.error) {
            const msg = document.createElement('p');
            msg.className = 'dev-user-meta';
            msg.textContent = t.error;
            row.append(msg);
          }
          frag.append(row);
        });
        listEl.replaceChildren(frag);
      }
    }

    document.querySelectorAll('[data-diag-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = btn.dataset.diagTab || 'errors';
        document.querySelectorAll('[data-diag-tab]').forEach((b) => {
          const active = b === btn;
          b.classList.toggle('active', active);
          b.setAttribute('aria-selected', String(active));
        });
        renderTelemetry();
      });
    });

    $id('devRunSelfCheckBtn')?.addEventListener('click', async () => {
      const btn = $id('devRunSelfCheckBtn');
      const box = $id('devSelfCheckResults');
      const msg = $id('devDiagMessage');
      if (btn) btn.disabled = true;
      if (msg) { msg.textContent = 'กำลังตรวจสอบระบบทั้ง 8 รายการ…'; msg.dataset.state = 'info'; }
      try {
        const report = await runSelfCheck();
        if (box) {
          const frag = document.createDocumentFragment();
          report.checks.forEach((c) => {
            const row = document.createElement('div');
            row.className = `diag-check-row is-${c.status}`;
            const badge = document.createElement('span');
            badge.className = 'diag-check-badge';
            badge.textContent = c.status === 'pass' ? 'PASS' : (c.status === 'warn' ? 'WARN' : 'FAIL');
            const body = document.createElement('div');
            const name = document.createElement('strong');
            name.textContent = c.name;
            const detail = document.createElement('p');
            detail.textContent = c.detail;
            body.append(name, detail);
            row.append(badge, body);
            frag.append(row);
          });
          box.replaceChildren(frag);
          box.classList.remove('admin-hidden');
        }
        if (msg) {
          const s = report.summary;
          msg.textContent = `ตรวจเสร็จสิ้น (${report.at}) — ผ่าน ${s.pass}/${s.total} · เตือน ${s.warn} · ผิดพลาด ${s.fail}`;
          msg.dataset.state = s.fail > 0 ? 'error' : 'success';
        }
        renderTelemetry();
      } catch (err) {
        if (msg) { msg.textContent = err?.message || 'ตรวจสุขภาพระบบไม่สำเร็จ'; msg.dataset.state = 'error'; }
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    $id('devExportDiagBtn')?.addEventListener('click', () => {
      exportReport();
      const msg = $id('devDiagMessage');
      if (msg) { msg.textContent = 'ส่งออกไฟล์รายงาน Diagnostics (JSON) เรียบร้อยแล้ว (ตัดข้อมูลลับออกทั้งหมด)'; msg.dataset.state = 'success'; }
    });

    $id('devClearDiagBtn')?.addEventListener('click', () => {
      if (activeTab === 'errors') window.CouncilDiagnostics.clearErrors();
      else window.CouncilDiagnostics.clearTraces();
      const msg = $id('devDiagMessage');
      if (msg) { msg.textContent = activeTab === 'errors' ? 'ล้างรายการบั๊กแล้ว' : 'ล้างประวัติ API Traces แล้ว'; msg.dataset.state = 'success'; }
      renderTelemetry();
    });

    document.addEventListener('council-diagnostics:updated', renderTelemetry);
    document.querySelector('[data-view="dev"]')?.addEventListener('click', renderTelemetry);
    window.addEventListener('council-admin-auth', renderTelemetry);
    setTimeout(renderTelemetry, 300);
  });
})();
