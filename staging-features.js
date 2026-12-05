(() => {
  const KEYS = {
    members: 'council-staging-committee-v1',
    events: 'council-staging-events-v1',
    audit: 'council-staging-audit-v1',
    records: 'council-staging-records-v1',
    announcements: 'council-staging-announcements-v1',
    policies: 'council-staging-policies-v1',
    marquee: 'council-staging-marquee-v1',
    polls: 'council-staging-polls-v1',
    pollVotes: 'council-staging-poll-votes-v1',
    devConfig: 'council-staging-dev-config-v1'
  };
  const marqueePhotoCache = new Map();
  const marqueePhotoInFlight = new Map();
  const DEFAULT_MARQUEE = [
    'พรรคภาศิวินัน เบอร์ 1 · ผู้ลงสมัครสภานักเรียนโรงเรียนโค้งไผ่วิทยา',
    'รับฟังด้วยใจ · ลงมือทำไปด้วยกัน',
    'ทุกเสียงของนักเรียนมีความหมาย',
    'โปร่งใส · ตรวจสอบได้ · เพื่อทุกคนในโรงเรียน'
  ];
  const isLiveApi = () => Boolean(window.COUNCIL_API_URL && typeof window.councilApi === 'function' && window.COUNCIL_ENVIRONMENT !== 'staging');
  const getAdminToken = () => sessionStorage.getItem('councilAdminToken') || '';
  const read = key => {
    try { const data = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(data) ? data : []; }
    catch { return []; }
  };
  const write = (key, value) => {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Ignore quota limits */ }
  };
  const formatDate = value => {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? 'ไม่ระบุวันเวลา' : new Intl.DateTimeFormat('th-TH', { dateStyle: 'long', timeStyle: 'short' }).format(date);
  };
  const localInputDate = value => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  };
  const createAuditEntry = (category, action, detail) => ({
    id: crypto.randomUUID?.() || `audit-${Date.now()}`,
    at: new Date().toISOString(),
    user: sessionStorage.getItem('councilAdminUsername') || 'Admin',
    category, action, detail: String(detail || '').slice(0, 180)
  });
  const recordAudit = (category, action, detail) => {
    try {
      const entries = [createAuditEntry(category, action, detail), ...read(KEYS.audit)].slice(0, 300);
      write(KEYS.audit, entries);
      renderAudit();
    } catch { /* Keep the main edit usable when browser storage is full. */ }
  };
  window.CouncilStagingAudit = recordAudit;

  function drawPublicEvents(sourceEvents) {
    const grid = document.getElementById('publicEvents');
    if (!grid) return;
    const empty = document.getElementById('publicEventsEmpty');
    const now = Date.now();
    const published = (Array.isArray(sourceEvents) ? sourceEvents : []).filter(event => event.status === 'เผยแพร่');
    const upcoming = published
      .filter(event => {
        const ts = new Date(event.startAt).getTime();
        return Number.isNaN(ts) || ts >= now - 86400000;
      })
      .sort((a, b) => (new Date(a.startAt).getTime() || 0) - (new Date(b.startAt).getTime() || 0));
    const past = published
      .filter(event => {
        const ts = new Date(event.startAt).getTime();
        return !Number.isNaN(ts) && ts < now - 86400000;
      })
      .sort((a, b) => (new Date(b.startAt).getTime() || 0) - (new Date(a.startAt).getTime() || 0));
    const events = [...upcoming, ...past];
    if (empty) empty.hidden = events.length > 0;
    grid.replaceChildren(...events.map(event => {
      const ts = new Date(event.startAt).getTime();
      const isPast = !Number.isNaN(ts) && ts < now - 86400000;
      const card = document.createElement('article');
      card.className = `public-event-card${isPast ? ' is-past-event' : ''}`;
      const type = document.createElement('span');
      type.className = 'public-event-type';
      type.textContent = `${event.type || 'กิจกรรม'}${isPast ? ' · ผ่านมาแล้ว' : ' · กำลังจะมาถึง'}`;
      const time = document.createElement('time');
      time.className = 'public-event-time';
      time.dateTime = event.startAt || '';
      time.textContent = formatDate(event.startAt);
      const title = document.createElement('h3');
      title.textContent = event.title || 'กิจกรรมของสภา';
      card.append(type, time, title);
      if (event.location) { const location = document.createElement('p'); location.className = 'public-event-location'; location.textContent = `สถานที่ · ${event.location}`; card.append(location); }
      if (event.detail) { const detail = document.createElement('p'); detail.className = 'public-event-detail'; detail.textContent = event.detail; card.append(detail); }
      return card;
    }));
  }

  function renderPublicEvents() {
    const grid = document.getElementById('publicEvents');
    if (!grid) return;
    drawPublicEvents(read(KEYS.events));
    if (isLiveApi()) {
      window.councilApi({ action: 'publicEvents' }).then(res => {
        if (res?.ok && Array.isArray(res.events)) {
          write(KEYS.events, res.events);
          drawPublicEvents(res.events);
        }
      }).catch(() => {});
    }
  }

  function renderAudit() {
    const list = document.getElementById('stagingAuditList');
    if (!list) return;
    const isEn = document.documentElement.lang === 'en';
    const entries = read(KEYS.audit);
    if (!entries.length) { list.innerHTML = `<div class="admin-empty">${isEn ? 'No activity yet' : 'ยังไม่มีประวัติการแก้ไข'}</div>`; return; }
    list.replaceChildren(...entries.map(entry => {
      const row = document.createElement('article'); row.className = 'staging-audit-row';
      const header = document.createElement('div'); header.className = 'staging-audit-header';
      const action = document.createElement('strong'); action.textContent = `${entry.category || (isEn ? 'Data' : 'ข้อมูล')} · ${entry.action || (isEn ? 'Updated' : 'แก้ไข')}`;
      const time = document.createElement('time'); time.dateTime = entry.at || ''; time.textContent = formatDate(entry.at);
      const detail = document.createElement('p'); detail.textContent = entry.detail || '';
      const user = document.createElement('span'); user.className = 'staging-audit-user'; user.textContent = `${isEn ? 'By' : 'ผู้ทำรายการ'} · ${entry.user || (isEn ? 'Admin' : 'ผู้ดูแล')}`;
      header.append(action, time); row.append(header, detail, user); return row;
    }));
  }

  function initEventsAdmin() {
    const form = document.getElementById('eventForm');
    if (!form) return;
    const $ = id => document.getElementById(id);
    const list = $('adminEventsList');
    const dateTimeInput = $('eventStart');
    $('eventStartPicker')?.addEventListener('click', () => {
      if (typeof dateTimeInput.showPicker === 'function') {
        try { dateTimeInput.showPicker(); return; } catch { /* Fall back to the native input click. */ }
      }
      dateTimeInput.focus(); dateTimeInput.click();
    });
    let events = read(KEYS.events);
    const isEn = document.documentElement.lang === 'en';
    const typeLabels = isEn ? { 'กิจกรรม': 'Event', 'ประชุม': 'Meeting' } : {};
    const statusLabels = isEn ? { 'เผยแพร่': 'Published', 'ร่าง': 'Draft' } : {};
    function resetForm() {
      form.reset(); $('eventId').value = ''; $('eventStatus').value = 'เผยแพร่';
      $('eventEditorTitle').textContent = isEn ? 'Add Event' : 'เพิ่มกำหนดการ';
      $('saveEventButton').innerHTML = isEn ? 'Save Event <span aria-hidden="true">↗</span>' : 'บันทึกกำหนดการ <span aria-hidden="true">↗</span>';
      $('cancelEventEdit').classList.add('admin-hidden'); $('eventMessage').textContent = '';
    }
    function persist(action, title) {
      write(KEYS.events, events);
      recordAudit(isEn ? 'Event' : 'กำหนดการ', action, title);
      renderEventsAdmin(); drawPublicEvents(events);
      window.dispatchEvent(new Event('storage'));
    }
    function editEvent(event) {
      $('eventId').value = event.id; $('eventTitle').value = event.title;
      $('eventType').value = event.type || 'กิจกรรม'; $('eventStart').value = localInputDate(event.startAt);
      $('eventLocation').value = event.location || ''; $('eventDetail').value = event.detail || '';
      $('eventStatus').value = event.status || 'ร่าง'; $('eventEditorTitle').textContent = isEn ? 'Edit Event' : 'แก้ไขกำหนดการ';
      $('saveEventButton').innerHTML = isEn ? 'Save Changes <span aria-hidden="true">↗</span>' : 'บันทึกการแก้ไข <span aria-hidden="true">↗</span>';
      $('cancelEventEdit').classList.remove('admin-hidden'); $('eventMessage').textContent = '';
      $('eventTitle').focus();
    }
    function renderEventsAdmin() {
      if (!events.length) { list.innerHTML = `<div class="admin-empty">${isEn ? 'No events yet. Use the form to schedule one.' : 'ยังไม่มีกำหนดการ กรอกแบบฟอร์มเพื่อเพิ่มรายการแรก'}</div>`; return; }
      const sorted = [...events].sort((a, b) => new Date(a.startAt) - new Date(b.startAt));
      list.replaceChildren(...sorted.map(event => {
        const row = document.createElement('article'); row.className = 'staging-event-row';
        const meta = document.createElement('span'); meta.className = 'staging-event-meta'; meta.textContent = `${typeLabels[event.type] || event.type || 'กิจกรรม'} · ${statusLabels[event.status] || event.status || 'ร่าง'}`;
        const title = document.createElement('strong'); title.textContent = event.title;
        const date = document.createElement('time'); date.dateTime = event.startAt; date.textContent = formatDate(event.startAt);
        const venue = document.createElement('span'); venue.className = 'staging-event-venue'; venue.textContent = event.location || (isEn ? 'Location TBA' : 'ยังไม่ระบุสถานที่');
        const actions = document.createElement('div'); actions.className = 'staging-event-actions';
        const edit = document.createElement('button'); edit.type = 'button'; edit.className = 'admin-text-button'; edit.textContent = isEn ? 'Edit' : 'แก้ไข'; edit.addEventListener('click', () => editEvent(event));
        const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'admin-text-button danger'; remove.textContent = isEn ? 'Delete' : 'ลบ'; remove.addEventListener('click', async () => {
          if (!confirm(isEn ? `Delete event "${event.title}"?` : `ลบกำหนดการ “${event.title}” หรือไม่?`)) return;
          remove.disabled = true;
          try {
            if (isLiveApi() && getAdminToken()) {
              await window.councilApi({ action: 'deleteEvent', token: getAdminToken(), id: event.id });
            }
          } catch { /* Fall back to local delete if backend not updated yet */ }
          events = events.filter(item => item.id !== event.id); persist(isEn ? 'Deleted' : 'ลบ', event.title);
        });
        actions.append(edit, remove); row.append(meta, title, date, venue, actions); return row;
      }));
    }
    const loadRemote = () => {
      if (!isLiveApi() || !getAdminToken()) return;
      window.councilApi({ action: 'listEvents', token: getAdminToken() }).then(res => {
        if (res?.ok && Array.isArray(res.events)) {
          events = res.events;
          write(KEYS.events, events);
          renderEventsAdmin();
        }
      }).catch(() => {});
    };
    form.addEventListener('submit', async event => {
      event.preventDefault(); const button = $('saveEventButton'); button.disabled = true;
      $('eventMessage').textContent = 'กำลังบันทึก…';
      try {
        const startRaw = ($('eventStart').value || '').trim();
        const startDate = new Date(startRaw);
        if (!startRaw || Number.isNaN(startDate.getTime())) {
          throw new Error(isEn ? 'Please select a valid date and time' : 'กรุณาเลือกวันและเวลาให้ถูกต้อง');
        }
        const id = $('eventId').value || (crypto.randomUUID?.() || `event-${Date.now()}`);
        const current = events.some(item => item.id === id);
        const entry = {
          id, title: $('eventTitle').value.trim(), type: $('eventType').value,
          startAt: startDate.toISOString(), location: $('eventLocation').value.trim(),
          detail: $('eventDetail').value.trim(), status: $('eventStatus').value
        };
        if (!entry.title) throw new Error(isEn ? 'Please enter an event title' : 'กรุณากรอกชื่อกำหนดการ');
        let remoteSaved = false;
        if (isLiveApi() && getAdminToken()) {
          try {
            const res = await window.councilApi({ action: 'saveEvent', token: getAdminToken(), ...entry });
            if (res?.ok && res.event) { entry.id = res.event.id; remoteSaved = true; }
          } catch (remoteErr) {
            if (!/ไม่รู้จักคำสั่งนี้/.test(remoteErr?.message || '')) throw remoteErr;
          }
        }
        events = current ? events.map(item => item.id === id ? entry : item) : [...events, entry];
        persist(current ? (isEn ? 'Updated' : 'แก้ไข') : (isEn ? 'Added' : 'เพิ่ม'), entry.title);
        resetForm();
        $('eventMessage').textContent = remoteSaved
          ? 'บันทึกกำหนดการลงระบบแล้ว ทุกคนเห็นตรงกันทันที'
          : (isLiveApi() ? 'บันทึกในเครื่องแล้ว (อัปเดต Code.gs เพื่อซิงก์ทุกเครื่อง)' : 'บันทึกกำหนดการในเว็บทดลองแล้ว');
      } catch (error) {
        $('eventMessage').textContent = error?.message || 'บันทึกไม่สำเร็จ กรุณาลองใหม่';
      } finally { button.disabled = false; }
    });
    $('cancelEventEdit').addEventListener('click', resetForm);
    renderEventsAdmin();
    loadRemote();
    document.getElementById('refreshButton')?.addEventListener('click', loadRemote);
  }

  function initBackup() {
    const download = document.getElementById('downloadStagingBackup');
    if (!download) return;
    const isEn = document.documentElement.lang === 'en';
    const message = document.getElementById('backupMessage');
    download.addEventListener('click', () => {
      try {
        recordAudit(isEn ? 'Backup' : 'ข้อมูล', isEn ? 'Exported' : 'สำรอง', isEn ? 'Downloaded JSON backup' : 'ดาวน์โหลดไฟล์สำรองข้อมูล');
        const readObj = key => { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; } };
        const backup = {
          format: 'council-staging-backup', version: 3, createdAt: new Date().toISOString(),
          data: {
            members: read(KEYS.members), events: read(KEYS.events), records: read(KEYS.records),
            announcements: read(KEYS.announcements), policies: read(KEYS.policies),
            polls: read(KEYS.polls), pollVotes: readObj(KEYS.pollVotes) || {},
            marquee: read(KEYS.marquee), devConfig: readObj(KEYS.devConfig),
            audit: read(KEYS.audit)
          }
        };
        const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json;charset=utf-8' });
        const url = URL.createObjectURL(blob); const anchor = document.createElement('a');
        anchor.href = url; anchor.download = `council-backup-${new Date().toISOString().slice(0, 10)}.json`;
        anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 2000); message.textContent = isEn ? 'Backup downloaded' : 'ดาวน์โหลดไฟล์สำรองแล้ว';
      } catch { message.textContent = isEn ? 'Could not create backup file' : 'สร้างไฟล์สำรองไม่สำเร็จ'; }
    });
    document.getElementById('restoreStagingBackup').addEventListener('change', async event => {
      const input = event.currentTarget;
      const file = input.files?.[0]; if (!file) return;
      try {
        const backup = JSON.parse(await file.text());
        if (backup?.format !== 'council-staging-backup' || ![1, 2, 3].includes(backup?.version) || !Array.isArray(backup?.data?.members) || !Array.isArray(backup?.data?.events) || !Array.isArray(backup?.data?.announcements) || !Array.isArray(backup?.data?.policies) || !Array.isArray(backup?.data?.audit) || (backup.version >= 2 && !Array.isArray(backup?.data?.records))) {
          throw new Error(isEn ? 'Invalid backup JSON format' : 'ไฟล์สำรองไม่ตรงรูปแบบ');
        }
        if (!confirm(isEn ? 'Restore data from this file? Current cached data will be replaced.' : 'กู้คืนข้อมูลจากไฟล์นี้หรือไม่? ข้อมูลเดิมในเครื่องจะถูกแทนที่')) return;
        write(KEYS.members, backup.data.members); write(KEYS.events, backup.data.events);
        if (backup.version >= 2) write(KEYS.records, backup.data.records);
        if (Array.isArray(backup.data.polls)) write(KEYS.polls, backup.data.polls);
        if (backup.data.pollVotes && typeof backup.data.pollVotes === 'object') write(KEYS.pollVotes, backup.data.pollVotes);
        if (Array.isArray(backup.data.marquee)) write(KEYS.marquee, backup.data.marquee);
        if (backup.data.devConfig && typeof backup.data.devConfig === 'object') write(KEYS.devConfig, backup.data.devConfig);
        write(KEYS.announcements, backup.data.announcements); write(KEYS.policies, backup.data.policies); write(KEYS.audit, backup.data.audit);
        recordAudit(isEn ? 'Backup' : 'ข้อมูล', isEn ? 'Restored' : 'กู้คืน', `${isEn ? 'Restored from' : 'กู้คืนจากไฟล์'} ${file.name}`);
        renderPublicEvents(); renderAudit();
        message.textContent = isEn ? 'Data restored. Refresh the page to reload the roster.' : 'กู้คืนข้อมูลแล้ว กรุณารีเฟรชหน้าเพื่อโหลดรายชื่อคณะกรรมการ';
      } catch (error) { message.textContent = error.message || (isEn ? 'Restore failed' : 'กู้คืนไฟล์ไม่สำเร็จ'); }
      finally { input.value = ''; }
    });
    document.getElementById('clearStagingAudit').addEventListener('click', () => {
      if (!confirm(isEn ? 'Clear all activity logs?' : 'ล้างประวัติการแก้ไขทั้งหมดหรือไม่?')) return;
      write(KEYS.audit, []); recordAudit(isEn ? 'Audit' : 'ข้อมูล', isEn ? 'Cleared' : 'ล้างประวัติ', isEn ? 'Cleared previous logs' : 'ล้างประวัติการแก้ไขก่อนหน้านี้'); renderAudit(); message.textContent = isEn ? 'Activity log cleared' : 'ล้างประวัติแล้ว';
    });
    renderAudit();
  }

  function drawPublicTextMarquee(sourceLines) {
    const track = document.getElementById('publicTextMarquee');
    if (!track) return;
    const saved = (Array.isArray(sourceLines) ? sourceLines : []).map(v => String(v || '').trim()).filter(Boolean);
    let lines = saved.length ? saved : DEFAULT_MARQUEE;
    while (lines.length < 6) lines = [...lines, ...lines];
    const buildGroup = (hidden) => {
      const group = document.createElement('div');
      group.className = 'marquee-group';
      if (hidden) group.setAttribute('aria-hidden', 'true');
      lines.forEach(text => {
        const item = document.createElement('span');
        item.textContent = text;
        const sep = document.createElement('span');
        sep.className = 'marquee-sep';
        sep.setAttribute('aria-hidden', 'true');
        sep.textContent = '✦';
        group.append(item, sep);
      });
      return group;
    };
    track.replaceChildren(buildGroup(false), buildGroup(true));
  }

  function renderPublicTextMarquee() {
    const track = document.getElementById('publicTextMarquee');
    if (!track) return;
    drawPublicTextMarquee(read(KEYS.marquee));
    if (isLiveApi()) {
      window.councilApi({ action: 'publicMarquee' }).then(res => {
        if (res?.ok && Array.isArray(res.lines) && res.lines.length) {
          write(KEYS.marquee, res.lines);
          drawPublicTextMarquee(res.lines);
        }
      }).catch(() => {});
    }
  }

  function initMarqueeAdmin() {
    const form = document.getElementById('marqueeForm');
    if (!form) return;
    const textarea = document.getElementById('marqueeLines');
    const message = document.getElementById('marqueeMessage');
    const resetBtn = document.getElementById('resetMarqueeButton');
    const load = () => {
      const saved = read(KEYS.marquee).map(v => String(v || '').trim()).filter(Boolean);
      textarea.value = (saved.length ? saved : DEFAULT_MARQUEE).join('\n');
    };
    load();
    if (isLiveApi()) {
      window.councilApi({ action: 'publicMarquee' }).then(res => {
        if (res?.ok && Array.isArray(res.lines) && res.lines.length) {
          write(KEYS.marquee, res.lines);
          load();
        }
      }).catch(() => {});
    }
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const lines = textarea.value.split('\n').map(v => v.trim()).filter(Boolean).slice(0, 12);
      if (!lines.length) { message.textContent = 'กรุณาใส่ข้อความอย่างน้อย 1 บรรทัด'; return; }
      let remoteSaved = false;
      if (isLiveApi() && getAdminToken()) {
        try {
          const res = await window.councilApi({ action: 'saveMarquee', token: getAdminToken(), lines });
          if (res?.ok) remoteSaved = true;
        } catch { /* Keep local save */ }
      }
      write(KEYS.marquee, lines);
      recordAudit('แถบข้อความวิ่ง', 'แก้ไข', lines[0]);
      message.textContent = remoteSaved ? 'บันทึกข้อความวิ่งลงระบบแล้ว' : 'บันทึกข้อความวิ่งหน้าแรกแล้ว';
      window.dispatchEvent(new Event('storage'));
    });
    resetBtn?.addEventListener('click', async () => {
      if (isLiveApi() && getAdminToken()) {
        try { await window.councilApi({ action: 'saveMarquee', token: getAdminToken(), lines: [] }); } catch {}
      }
      localStorage.removeItem(KEYS.marquee);
      load();
      recordAudit('แถบข้อความวิ่ง', 'คืนค่าเริ่มต้น', 'รีเซ็ตข้อความวิ่ง');
      message.textContent = 'คืนค่าข้อความวิ่งเริ่มต้นแล้ว';
    });
  }

  function renderPublicCommitteeMarquee(overrideMembers) {
    const track = document.getElementById('publicCommitteeMarquee');
    if (!track) return;
    const source = Array.isArray(overrideMembers) ? overrideMembers : read(KEYS.members);
    const raw = source.filter(m => {
      const n = String(m?.name || '').trim();
      return n.length > 1 && !/^(ชื่อ\s*[-–]?\s*นามสกุล|กรอกชื่อ|ตัวอย่าง|ผู้สมัคร|ไม่ระบุ)$/i.test(n);
    });
    const placeholders = [
      { name: 'ประธานสภานักเรียน', position: 'รอเพิ่มรูปและชื่อจากศูนย์จัดการ', placeholder: true },
      { name: 'รองประธานสภา คนที่ 1', position: 'รอเพิ่มรูปและชื่อจากศูนย์จัดการ', placeholder: true },
      { name: 'รองประธานสภา คนที่ 2', position: 'รอเพิ่มรูปและชื่อจากศูนย์จัดการ', placeholder: true },
      { name: 'เลขานุการสภา', position: 'รอเพิ่มรูปและชื่อจากศูนย์จัดการ', placeholder: true },
      { name: 'หัวหน้าฝ่ายกิจกรรม', position: 'รอเพิ่มรูปและชื่อจากศูนย์จัดการ', placeholder: true },
      { name: 'หัวหน้าฝ่ายประชาสัมพันธ์', position: 'รอเพิ่มรูปและชื่อจากศูนย์จัดการ', placeholder: true }
    ];
    let items = raw.length ? raw : placeholders;
    while (items.length < 6) items = [...items, ...items].slice(0, 6);
    const buildGroup = (hidden) => {
      const group = document.createElement('div');
      group.className = 'roster-marquee-group';
      if (hidden) group.setAttribute('aria-hidden', 'true');
      items.forEach((member, idx) => {
        const card = document.createElement('a');
        card.className = `roster-slide-card${member.placeholder ? ' is-placeholder' : ''}`;
        card.href = 'team.html';
        if (hidden) card.tabIndex = -1;
        const avatar = document.createElement('div');
        avatar.className = 'roster-slide-avatar';
        const cachedPhoto = member.photo || (member.id ? marqueePhotoCache.get(member.id) : '') || '';
        if (cachedPhoto) {
          const img = document.createElement('img');
          img.src = cachedPhoto;
          img.alt = `รูปของ ${member.name}`;
          img.loading = 'lazy';
          avatar.append(img);
        } else {
          avatar.textContent = member.placeholder ? String(idx + 1).padStart(2, '0') : (member.name || 'ส').trim().slice(0, 1);
          if (member.hasPhoto && member.id && isLiveApi()) {
            let pending = marqueePhotoInFlight.get(member.id);
            if (!pending) {
              pending = window.councilApi({ action: 'publicCommitteePhoto', id: member.id })
                .then(res => {
                  const dataUrl = res?.ok && res.dataUrl ? res.dataUrl : '';
                  if (dataUrl) marqueePhotoCache.set(member.id, dataUrl);
                  return dataUrl;
                })
                .catch(() => '')
                .finally(() => marqueePhotoInFlight.delete(member.id));
              marqueePhotoInFlight.set(member.id, pending);
            }
            pending.then(dataUrl => {
              if (!dataUrl || !avatar.isConnected) return;
              const img = document.createElement('img');
              img.src = dataUrl;
              img.alt = `รูปของ ${member.name}`;
              img.loading = 'lazy';
              avatar.replaceChildren(img);
            });
          }
        }
        const name = document.createElement('strong');
        name.textContent = member.name || 'คณะกรรมการสภา';
        const pos = document.createElement('span');
        pos.textContent = member.position || 'คณะกรรมการสภานักเรียน';
        card.append(avatar, name, pos);
        group.append(card);
      });
      return group;
    };
    track.replaceChildren(buildGroup(false), buildGroup(true));
  }

  initEventsAdmin();
  initBackup();
  initMarqueeAdmin();
  renderPublicEvents();
  renderPublicTextMarquee();
  renderPublicCommitteeMarquee();
  let lastFocusRefreshAt = 0;
  const refreshEventsOnFocus = () => {
    const now = Date.now();
    if (now - lastFocusRefreshAt < 12000) return;
    lastFocusRefreshAt = now;
    renderPublicEvents();
    renderPublicTextMarquee();
    renderPublicCommitteeMarquee();
    renderAudit();
  };
  addEventListener('storage', event => {
    if (!event.key || event.key === KEYS.events) renderPublicEvents();
    if (!event.key || event.key === KEYS.marquee) renderPublicTextMarquee();
    if (!event.key || event.key === KEYS.members) renderPublicCommitteeMarquee();
  });
  document.addEventListener('committee:updated', event => renderPublicCommitteeMarquee(event.detail));
  addEventListener('focus', refreshEventsOnFocus);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshEventsOnFocus(); });
})();
