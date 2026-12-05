/* 3-Tier RBAC System (Tier 1: Public / Tier 2: Admin / Tier 3: Dev Admin)
 * Handles Public Maintenance Mode + Feature Flags AND the Dev Admin Control Panel.
 */
(() => {
  const CACHE_KEY = 'council-public-sys-config-v1';

  /* ========================================================================
     PUBLIC SITE ENFORCEMENT (Maintenance Mode + Feature Flags)
     ======================================================================== */
  const isAdminPage = document.body.classList.contains('admin-page');

  function applyPublicSystemConfig(cfg) {
    if (!cfg || isAdminPage) return;
    const features = cfg.features || {};

    // 1. Maintenance Mode Overlay (blocks public site cleanly; staff can still open admin.html)
    let overlay = document.getElementById('councilMaintenanceOverlay');
    if (cfg.maintenance) {
      if (!overlay) {
        overlay = document.createElement('div');
        overlay.id = 'councilMaintenanceOverlay';
        overlay.className = 'maintenance-overlay';
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-modal', 'true');
        overlay.setAttribute('aria-labelledby', 'maintenanceTitle');

        const card = document.createElement('div');
        card.className = 'maintenance-card';

        const badge = document.createElement('span');
        badge.className = 'maintenance-badge';
        badge.textContent = 'SYSTEM MAINTENANCE · ปิดปรับปรุงชั่วคราว';

        const title = document.createElement('h1');
        title.id = 'maintenanceTitle';
        title.textContent = 'กำลังปิดปรับปรุงเว็บไซต์ชั่วคราว';

        const msg = document.createElement('p');
        msg.id = 'maintenanceMessageText';
        msg.className = 'maintenance-msg';

        card.append(badge, title, msg);
        overlay.append(card);
        document.body.append(overlay);
      }
      const msgEl = document.getElementById('maintenanceMessageText');
      if (msgEl) {
        msgEl.textContent = cfg.maintenanceMessage || 'เว็บไซต์สภานักเรียนกำลังปิดปรับปรุงระบบชั่วคราว กรุณากลับมาใหม่อีกครั้งในภายหลัง';
      }
      document.documentElement.classList.add('site-in-maintenance');
    } else {
      if (overlay) overlay.remove();
      document.documentElement.classList.remove('site-in-maintenance');
    }

    // 2. Feature Flags
    document.querySelectorAll('.marquee-band').forEach(el => {
      el.classList.toggle('feature-disabled-hidden', features.marquee === false);
    });
    const pollSection = document.getElementById('activePollSection');
    if (pollSection) {
      pollSection.classList.toggle('feature-disabled-hidden', features.polls === false);
    }
    const complaintForm = document.getElementById('complaintForm');
    if (complaintForm) {
      let notice = document.getElementById('voiceDisabledNotice');
      if (features.voice === false) {
        complaintForm.classList.add('feature-disabled-hidden');
        if (!notice) {
          notice = document.createElement('div');
          notice.id = 'voiceDisabledNotice';
          notice.className = 'feature-disabled-banner';
          notice.textContent = 'ระบบส่งความคิดเห็นปิดปรับปรุงชั่วคราวโดยผู้ดูแลระบบ กรุณากลับมาส่งใหม่อีกครั้งภายหลัง';
          complaintForm.parentElement?.append(notice);
        }
      } else {
        complaintForm.classList.remove('feature-disabled-hidden');
        notice?.remove();
      }
    }
    if (document.body.classList.contains('team-page')) {
      const mainEl = document.getElementById('main');
      let teamNotice = document.getElementById('teamDisabledNotice');
      if (features.team === false && mainEl) {
        mainEl.querySelectorAll('section').forEach(s => s.classList.add('feature-disabled-hidden'));
        if (!teamNotice) {
          teamNotice = document.createElement('div');
          teamNotice.id = 'teamDisabledNotice';
          teamNotice.className = 'container feature-disabled-banner';
          teamNotice.style.margin = '4rem auto';
          teamNotice.textContent = 'หน้าทำเนียบคณะกรรมการปิดปรับปรุงชั่วคราวโดยผู้ดูแลระบบ';
          mainEl.prepend(teamNotice);
        }
      } else if (mainEl) {
        mainEl.querySelectorAll('section').forEach(s => s.classList.remove('feature-disabled-hidden'));
        teamNotice?.remove();
      }
    }
  }

  let lastConfigSyncAt = 0;
  let configSyncInFlight = null;
  async function syncPublicSystemConfig(force = false) {
    if (isAdminPage) return;
    if (!force && lastConfigSyncAt && Date.now() - lastConfigSyncAt < 8000) return;
    if (configSyncInFlight) return configSyncInFlight;
    configSyncInFlight = (async () => {
      try {
        const stagingDirect = window.COUNCIL_ENVIRONMENT === 'staging'
          ? JSON.parse(localStorage.getItem('council-staging-dev-config-v1') || 'null')
          : null;
        const cached = stagingDirect || JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
        if (cached) applyPublicSystemConfig(cached);
      } catch {}
      if (typeof window.councilApi !== 'function') return;
      try {
        const res = await window.councilApi({ action: 'publicSystemConfig' });
        lastConfigSyncAt = Date.now();
        if (res && res.ok && res.config) {
          try { localStorage.setItem(CACHE_KEY, JSON.stringify(res.config)); } catch {}
          applyPublicSystemConfig(res.config);
        }
      } catch {}
    })().finally(() => { configSyncInFlight = null; });
    return configSyncInFlight;
  }

  if (!isAdminPage) {
    syncPublicSystemConfig(true);
    window.addEventListener('storage', event => {
      if (!event.key || event.key === 'council-staging-dev-config-v1' || event.key === CACHE_KEY) {
        syncPublicSystemConfig(true);
      }
    });
    window.addEventListener('focus', () => syncPublicSystemConfig(false));
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') syncPublicSystemConfig(false);
    });
    return;
  }

  /* ========================================================================
     ADMIN PAGE — TIER 3 DEV ADMIN CONSOLE (admin.html -> data-panel="dev")
     ======================================================================== */
  const devPanel = document.querySelector('[data-panel="dev"]');
  const devNavBtn = document.querySelector('[data-view="dev"]');
  if (!devPanel || !devNavBtn) return;

  const $id = id => document.getElementById(id);

  function getAuth() {
    return {
      token: sessionStorage.getItem('councilAdminToken') || '',
      role: sessionStorage.getItem('councilAdminRole') || 'admin',
      username: sessionStorage.getItem('councilAdminUsername') || ''
    };
  }

  function setMsg(elId, text, state = '') {
    const el = $id(elId);
    if (!el) return;
    el.textContent = text;
    el.dataset.state = state;
  }

  function syncRoleUI() {
    const { role, username } = getAuth();
    const isDev = role === 'dev';
    document.querySelectorAll('.dev-only-nav').forEach(btn => btn.classList.toggle('admin-hidden', !isDev));
    const roleLabel = $id('profileRoleLabel');
    if (roleLabel) {
      roleLabel.textContent = isDev ? 'ขั้น 3 · Dev Admin สูงสุด' : 'ขั้น 2 · Admin ทีมสภา';
    }
    const avatar = document.querySelector('.profile-avatar');
    if (avatar) avatar.textContent = isDev ? 'D' : 'A';
    const profileName = $id('profileName');
    const displayName = sessionStorage.getItem('councilAdminDisplayName') || (isDev ? (username || 'DEV') : (username || 'Admin'));
    if (profileName) profileName.textContent = isDev ? (username || 'DEV') : displayName;
    const welcomeName = $id('welcomeName');
    if (welcomeName) welcomeName.textContent = displayName;
    const secureLabel = document.querySelector('.admin-secure-label');
    if (secureLabel) {
      secureLabel.innerHTML = isDev
        ? '<i style="background:#f59e0b;box-shadow:0 0 12px rgba(245,158,11,.75)"></i> ขั้น 3 · Dev Admin'
        : '<i></i> ศูนย์จัดการ (Admin)';
    }
    const accountPanel = document.querySelector('[data-panel="account"]');
    const dataPanel = document.querySelector('[data-panel="data"]');
    if (!isDev && (devPanel.classList.contains('active') || accountPanel?.classList.contains('active') || dataPanel?.classList.contains('active'))) {
      document.querySelector('[data-view="overview"]')?.click();
    }
  }

  let devAccessLogsCache = [];
  let devLogRange = '1d';

  function localDateKeyFromMs(ms) {
    const d = new Date(ms - new Date().getTimezoneOffset() * 60000);
    return d.toISOString().slice(0, 10);
  }

  function resolveLogMeta(log) {
    let ts = Number(log.ts || 0);
    let dateKey = String(log.dateKey || '');
    if (!ts && typeof log.id === 'string') {
      const m = log.id.match(/^log-(\d{13})/);
      if (m) ts = Number(m[1]);
    }
    if (!ts && log.time) {
      const m = String(log.time).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
      if (m) {
        let yr = Number(m[3]);
        if (yr > 2400) yr -= 543;
        const iso = `${yr}-${String(m[2]).padStart(2, '0')}-${String(m[1]).padStart(2, '0')}`;
        ts = Date.parse(`${iso}T12:00:00+07:00`) || 0;
        if (!dateKey) dateKey = iso;
      }
    }
    if (!dateKey && ts) dateKey = localDateKeyFromMs(ts);
    if (!dateKey) dateKey = localDateKeyFromMs(Date.now());
    return { ts: ts || Date.now(), dateKey };
  }

  function formatDayHeading(dateKey, todayKey, yesterdayKey) {
    if (dateKey === todayKey) return 'วันนี้';
    if (dateKey === yesterdayKey) return 'เมื่อวาน';
    const ts = Date.parse(`${dateKey}T12:00:00+07:00`);
    if (!Number.isFinite(ts)) return dateKey;
    return new Intl.DateTimeFormat('th-TH', { dateStyle: 'medium' }).format(new Date(ts));
  }

  function buildLogRowElement(log) {
    const row = document.createElement('article');
    row.className = `announcement-item dev-log-row${log.role === 'ไม่ผ่านสิทธิ์' ? ' is-denied' : ''}`;
    const top = document.createElement('div');
    top.className = 'dev-log-top';
    const who = document.createElement('strong');
    who.textContent = `${log.displayName || log.username} (@${log.username})`;
    const time = document.createElement('time');
    time.textContent = log.time || '';
    top.append(who, time);

    const meta = document.createElement('p');
    meta.className = 'dev-user-meta';
    const deviceText = log.device ? ` · ${log.device}` : '';
    meta.textContent = `${log.eventType || ''} (${log.role || ''})${log.detail ? ` — ${log.detail}` : ''}${deviceText}`;
    row.append(top, meta);
    return row;
  }

  function renderAccessLogs() {
    const listEl = $id('devAccessLogList');
    const filterEl = $id('devLogUserFilter');
    const summaryEl = $id('devLogRangeSummary');
    if (!listEl) return;

    const now = Date.now();
    const todayKey = localDateKeyFromMs(now);
    const yesterdayKey = localDateKeyFromMs(now - 86400000);
    const cutoffMs = devLogRange === '1d'
      ? Date.parse(`${todayKey}T00:00:00+07:00`)
      : devLogRange === '7d'
        ? now - 7 * 86400000
        : now - 30 * 86400000;

    const enriched = devAccessLogsCache.map(log => ({ ...log, ...resolveLogMeta(log) }));
    const inRange = enriched.filter(log =>
      devLogRange === '1d' ? log.dateKey === todayKey : log.ts >= cutoffMs
    );
    const hiddenOlderCount = enriched.length - inRange.length;

    if (filterEl) {
      const users = [...new Set(inRange.map(l => l.username).filter(Boolean))];
      const prevVal = filterEl.value;
      filterEl.replaceChildren();
      const allOpt = document.createElement('option');
      allOpt.value = '';
      allOpt.textContent = `ดูทุกคน (${inRange.length})`;
      filterEl.append(allOpt);
      users.forEach(u => {
        const opt = document.createElement('option');
        opt.value = u;
        opt.textContent = `@${u}`;
        filterEl.append(opt);
      });
      filterEl.value = users.includes(prevVal) ? prevVal : '';
    }

    const selectedUser = filterEl?.value || '';
    const searchQuery = ($id('devLogSearchInput')?.value || '').trim().toLowerCase();
    const items = inRange.filter(log => {
      if (selectedUser && log.username !== selectedUser) return false;
      if (!searchQuery) return true;
      const haystack = [log.id, log.username, log.displayName, log.role, log.eventType, log.detail, log.device, log.time]
        .join(' ')
        .toLowerCase();
      return haystack.includes(searchQuery);
    });

    if (summaryEl) {
      const rangeTitle = devLogRange === '1d' ? 'วันนี้ (1 วัน)' : devLogRange === '7d' ? '7 วันล่าสุด (1 สัปดาห์)' : '30 วันล่าสุด (1 เดือน)';
      const searchNote = searchQuery ? ` · คำค้น "${searchQuery}"` : '';
      summaryEl.textContent = hiddenOlderCount > 0
        ? `ช่วงแสดงผล: ${rangeTitle}${searchNote} · พบ ${items.length} รายการ (ซ่อนวันก่อนหน้า ${hiddenOlderCount} รายการ — กด 1 สัปดาห์ หรือ 1 เดือน เพื่อย้อนดู)`
        : `ช่วงแสดงผล: ${rangeTitle}${searchNote} · พบ ${items.length} รายการ`;
    }

    if (!items.length) {
      const empty = document.createElement('div');
      empty.className = 'admin-empty';
      empty.textContent = searchQuery
        ? `ไม่พบรายการที่ตรงกับ "${searchQuery}" ในช่วงเวลานี้ (ลองสลับเป็น 1 สัปดาห์ หรือ 1 เดือน)`
        : (devLogRange === '1d'
          ? 'วันนี้ยังไม่มีประวัติการเข้าใช้งาน (กด "1 สัปดาห์" หรือ "1 เดือน" เพื่อดูวันก่อนหน้า)'
          : 'ยังไม่มีประวัติในช่วงเวลานี้');
      listEl.replaceChildren(empty);
      return;
    }

    const frag = document.createDocumentFragment();
    if (devLogRange === '1d') {
      items.slice(0, 80).forEach(log => frag.append(buildLogRowElement(log)));
    } else {
      // Group by calendar date: Today expanded (and auto-expand matching days when searching), older days collapsed by default
      const groups = new Map();
      items.slice(0, 150).forEach(log => {
        if (!groups.has(log.dateKey)) groups.set(log.dateKey, []);
        groups.get(log.dateKey).push(log);
      });
      groups.forEach((dayItems, dateKey) => {
        const details = document.createElement('details');
        details.className = 'dev-log-day-group';
        if (dateKey === todayKey || Boolean(searchQuery)) details.open = true;

        const summary = document.createElement('summary');
        summary.className = 'dev-log-day-head';
        const label = document.createElement('span');
        label.textContent = formatDayHeading(dateKey, todayKey, yesterdayKey);
        const count = document.createElement('b');
        count.textContent = `${dayItems.length} รายการ`;
        summary.append(label, count);

        const body = document.createElement('div');
        body.className = 'dev-log-day-body';
        dayItems.forEach(log => body.append(buildLogRowElement(log)));

        details.append(summary, body);
        frag.append(details);
      });
    }
    listEl.replaceChildren(frag);
  }

  document.querySelectorAll('[data-log-range]').forEach(btn => {
    btn.addEventListener('click', () => {
      devLogRange = btn.dataset.logRange || '1d';
      document.querySelectorAll('[data-log-range]').forEach(b => {
        const active = b === btn;
        b.classList.toggle('active', active);
        b.setAttribute('aria-selected', String(active));
      });
      renderAccessLogs();
    });
  });

  $id('devLogUserFilter')?.addEventListener('change', renderAccessLogs);
  $id('devLogSearchInput')?.addEventListener('input', renderAccessLogs);
  $id('devClearLogsBtn')?.addEventListener('click', async () => {
    if (!confirm('ล้างประวัติการเข้าใช้งานทั้งหมดใช่ไหม?')) return;
    const btn = $id('devClearLogsBtn');
    if (btn) btn.disabled = true;
    try {
      const res = await window.councilApi({ action: 'devClearAccessLogs', token: getAuth().token });
      if (!res || !res.ok) throw new Error(res?.error || 'ล้างประวัติไม่สำเร็จ');
      devAccessLogsCache = [];
      renderAccessLogs();
      setMsg('devHealthMessage', 'ล้างประวัติการเข้าใช้งานแล้ว', 'success');
    } catch (err) { setMsg('devHealthMessage', err.message, 'error'); }
    finally { if (btn) btn.disabled = false; }
  });

  function renderDevAdminUsers(users) {
    const listEl = $id('devAdminUsersList');
    if (!listEl) return;
    const items = Array.isArray(users) ? users : [];
    if (!items.length) {
      listEl.innerHTML = '<div class="admin-empty">ยังไม่มีบัญชี Admin เสริม (มีเฉพาะบัญชีหลัก PAS และบัญชี Dev Admin)</div>';
      return;
    }
    const frag = document.createDocumentFragment();
    items.forEach(user => {
      const row = document.createElement('article');
      row.className = 'announcement-item dev-user-row';

      const info = document.createElement('div');
      info.className = 'dev-user-info';
      const title = document.createElement('strong');
      title.textContent = `${user.displayName || user.username} (@${user.username})`;
      const meta = document.createElement('span');
      meta.className = 'dev-user-meta';
      meta.textContent = `สิทธิ์: ขั้น 2 (Admin ทีมสภา) · สถานะ: ${user.active ? 'ใช้งานปกติ' : 'ถูกระงับ'}${user.createdAt ? ` · สร้างเมื่อ ${user.createdAt}` : ''}`;
      info.append(title, meta);

      const actions = document.createElement('div');
      actions.className = 'post-actions';

      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.className = 'admin-text-button';
      toggleBtn.textContent = user.active ? 'ระงับสิทธิ์' : 'เปิดใช้งาน';
      toggleBtn.addEventListener('click', async () => {
        toggleBtn.disabled = true;
        try {
          const res = await window.councilApi({
            action: 'devSaveAdminUser',
            token: getAuth().token,
            id: user.id,
            username: user.username,
            displayName: user.displayName,
            active: !user.active
          });
          if (!res || !res.ok) throw new Error(res?.error || 'อัปเดตสิทธิ์บัญชีไม่สำเร็จ');
          await loadDevSystem();
          setMsg('devUserMessage', `${user.active ? 'ระงับ' : 'เปิดใช้งาน'}บัญชี @${user.username} แล้ว`, 'success');
        } catch (err) { setMsg('devUserMessage', err.message, 'error'); toggleBtn.disabled = false; }
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'admin-text-button danger';
      delBtn.textContent = 'ลบ';
      delBtn.addEventListener('click', async () => {
        if (!confirm(`ลบบัญชี Admin "@${user.username}" ใช่ไหม?`)) return;
        delBtn.disabled = true;
        try {
          const res = await window.councilApi({ action: 'devDeleteAdminUser', token: getAuth().token, id: user.id });
          if (!res || !res.ok) throw new Error(res?.error || 'ลบบัญชีไม่สำเร็จ');
          await loadDevSystem();
          setMsg('devUserMessage', `ลบบัญชี @${user.username} เรียบร้อยแล้ว`, 'success');
        } catch (err) { setMsg('devUserMessage', err.message, 'error'); delBtn.disabled = false; }
      });

      actions.append(toggleBtn, delBtn);
      row.append(info, actions);
      frag.append(row);
    });
    listEl.replaceChildren(frag);
  }

  async function loadDevSystem() {
    syncRoleUI();
    const { token, role } = getAuth();
    if (!token || role !== 'dev' || typeof window.councilApi !== 'function') return;
    try {
      const res = await window.councilApi({ action: 'devGetSystem', token });
      if (!res || !res.ok) throw new Error(res?.error || 'โหลดข้อมูลระบบไม่สำเร็จ');
      const cfg = res.config || {};
      const features = cfg.features || {};
      if ($id('devMaintenanceToggle')) $id('devMaintenanceToggle').checked = Boolean(cfg.maintenance);
      updateMaintenanceBadge(Boolean(cfg.maintenance));
      if ($id('devMaintenanceMsg')) $id('devMaintenanceMsg').value = cfg.maintenanceMessage || '';
      if ($id('flagVoice')) $id('flagVoice').checked = features.voice !== false;
      if ($id('flagPolls')) $id('flagPolls').checked = features.polls !== false;
      if ($id('flagMarquee')) $id('flagMarquee').checked = features.marquee !== false;
      if ($id('flagTeam')) $id('flagTeam').checked = features.team !== false;
      if ($id('flagAnalytics')) $id('flagAnalytics').checked = features.analytics !== false;

      if ($id('devEnvLabel')) $id('devEnvLabel').textContent = res.environment === 'staging' ? 'เว็บทดลอง (Staging)' : 'เว็บจริง (Live)';
      if ($id('devSessionVer')) $id('devSessionVer').textContent = `v${res.sessionVersion || cfg.sessionVersion || 1}`;
      if ($id('devCountsLabel')) {
        const c = res.counts || {};
        $id('devCountsLabel').textContent = `ร้องเรียน ${c.records ?? 0} · ข่าว ${c.announcements ?? 0} · นโยบาย ${c.policies ?? 0} · โพล ${c.polls ?? 0}`;
      }
      renderDevAdminUsers(res.adminUsers || []);
      devAccessLogsCache = Array.isArray(res.accessLogs) ? res.accessLogs : [];
      renderAccessLogs();
    } catch (err) {
      setMsg('devConfigMessage', err.message || 'โหลดข้อมูลระบบไม่สำเร็จ', 'error');
    }
  }

  function updateMaintenanceBadge(isMaint) {
    const badge = $id('devMaintenanceLiveBadge');
    if (!badge) return;
    badge.textContent = isMaint ? 'กำลังปิดปรับปรุงเว็บไซต์ (หน้าทั่วไปเข้าไม่ได้)' : 'เว็บไซต์เปิดใช้งานปกติ';
    badge.className = `admin-poll-badge ${isMaint ? 'is-paused' : 'is-open'}`;
  }

  async function saveDevSystemConfigNow() {
    const btn = $id('saveDevConfigBtn');
    if (btn) btn.disabled = true;
    const isMaint = Boolean($id('devMaintenanceToggle')?.checked);
    updateMaintenanceBadge(isMaint);
    try {
      const payload = {
        action: 'devSaveSystemConfig',
        token: getAuth().token,
        maintenance: isMaint,
        maintenanceMessage: $id('devMaintenanceMsg')?.value.trim() || '',
        features: {
          voice: Boolean($id('flagVoice')?.checked),
          polls: Boolean($id('flagPolls')?.checked),
          marquee: Boolean($id('flagMarquee')?.checked),
          team: Boolean($id('flagTeam')?.checked),
          analytics: Boolean($id('flagAnalytics')?.checked)
        }
      };
      const res = await window.councilApi(payload);
      if (!res || !res.ok) throw new Error(res?.error || 'บันทึกไม่สำเร็จ');
      try { localStorage.setItem(CACHE_KEY, JSON.stringify(res.config)); } catch {}
      setMsg(
        'devConfigMessage',
        payload.maintenance ? 'เปิดโหมดปิดปรับปรุงเว็บไซต์เรียบร้อยแล้ว (รีเฟรชหน้าเว็บหลักจะเห็นหน้าจอปิดปรับปรุงทันที)' : 'บันทึกการตั้งค่าระบบและสวิตช์ฟีเจอร์เรียบร้อยแล้ว',
        'success'
      );
    } catch (err) {
      setMsg('devConfigMessage', err.message, 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  $id('devConfigForm')?.addEventListener('submit', async event => {
    event.preventDefault();
    await saveDevSystemConfigNow();
  });

  ['devMaintenanceToggle', 'flagVoice', 'flagPolls', 'flagMarquee', 'flagTeam', 'flagAnalytics'].forEach(id => {
    $id(id)?.addEventListener('change', saveDevSystemConfigNow);
  });

  $id('devUserForm')?.addEventListener('submit', async event => {
    event.preventDefault();
    const btn = $id('saveDevUserBtn');
    if (btn) btn.disabled = true;
    try {
      const res = await window.councilApi({
        action: 'devSaveAdminUser',
        token: getAuth().token,
        username: $id('devNewAdminUser').value.trim(),
        displayName: $id('devNewAdminName').value.trim(),
        password: $id('devNewAdminPass').value,
        active: true
      });
      if (!res || !res.ok) throw new Error(res?.error || 'สร้างบัญชีไม่สำเร็จ');
      $id('devUserForm').reset();
      await loadDevSystem();
      setMsg('devUserMessage', `เพิ่มบัญชี Admin "@${res.user.username}" (สิทธิ์ขั้น 2) เรียบร้อยแล้ว`, 'success');
    } catch (err) {
      setMsg('devUserMessage', err.message, 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  $id('devRevokeSessionsBtn')?.addEventListener('click', async () => {
    if (!confirm('บังคับออกจากระบบผู้ดูแลทุกเครื่องทันที (ยกเว้นเครื่องนี้) ใช่ไหม?')) return;
    try {
      const res = await window.councilApi({ action: 'devRevokeAllSessions', token: getAuth().token });
      if (!res || !res.ok) throw new Error(res?.error || 'ล้างเซสชันไม่สำเร็จ');
      if (res.newToken) sessionStorage.setItem('councilAdminToken', res.newToken);
      await loadDevSystem();
      setMsg('devHealthMessage', `ล้างเซสชันทุกเครื่องแล้ว (เวอร์ชันเซสชันใหม่ v${res.sessionVersion})`, 'success');
    } catch (err) {
      setMsg('devHealthMessage', err.message, 'error');
    }
  });

  $id('devPingBtn')?.addEventListener('click', async () => {
    const start = performance.now();
    try {
      const res = await window.councilApi({ action: 'devPing', token: getAuth().token });
      if (!res || !res.ok) throw new Error(res?.error || 'Ping ไม่สำเร็จ');
      const ms = Math.max(1, Math.round(performance.now() - start));
      if ($id('devPingResult')) $id('devPingResult').textContent = `${ms} ms (ปกติ)`;
      setMsg('devHealthMessage', `เชื่อมต่อหลังบ้านสำเร็จใน ${ms} มิลลิวินาที`, 'success');
    } catch (err) {
      if ($id('devPingResult')) $id('devPingResult').textContent = 'ผิดพลาด';
      setMsg('devHealthMessage', err.message, 'error');
    }
  });

  devNavBtn.addEventListener('click', loadDevSystem);
  $id('refreshButton')?.addEventListener('click', loadDevSystem);
  window.addEventListener('council-admin-auth', loadDevSystem);
  syncRoleUI();
  if (getAuth().role === 'dev') loadDevSystem();
})();
