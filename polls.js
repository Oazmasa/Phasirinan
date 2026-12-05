/* Online Voting System with Scheduled Start/End, Purpose, Auto-Show/Hide & 4-Layer Anti-Spam */
(() => {
  const DEVICE_KEY = 'council-voter-device-id';
  const VOTED_CACHE_KEY = 'council-voter-cast-v1';

  function getDeviceId() {
    try {
      let id = localStorage.getItem(DEVICE_KEY) || '';
      if (!/^[A-Za-z0-9_-]{8,80}$/.test(id)) {
        id = crypto.randomUUID ? crypto.randomUUID() : `dev-${Date.now()}-${Math.random().toString(16).slice(2)}`;
        localStorage.setItem(DEVICE_KEY, id);
      }
      return id;
    } catch {
      return `dev-${Date.now()}`;
    }
  }

  function getLocalVotedMap() {
    try { return JSON.parse(localStorage.getItem(VOTED_CACHE_KEY) || '{}') || {}; }
    catch { return {}; }
  }

  function markLocalVoted(pollId, optionId) {
    try {
      const map = getLocalVotedMap();
      map[pollId] = { optionId, at: Date.now() };
      localStorage.setItem(VOTED_CACHE_KEY, JSON.stringify(map));
    } catch {}
  }

  function clearLocalVoted(pollId) {
    try {
      const map = getLocalVotedMap();
      delete map[pollId];
      localStorage.setItem(VOTED_CACHE_KEY, JSON.stringify(map));
    } catch {}
  }

  function parseTimeMs(value) {
    if (!value) return 0;
    const str = String(value).trim();
    const hasTz = /[zZ]|[+-]\d{2}:?\d{2}$/.test(str);
    const ts = Date.parse(hasTz ? str : `${str}+07:00`);
    return Number.isFinite(ts) ? ts : 0;
  }

  function formatThaiDateTime(value) {
    const ts = parseTimeMs(value);
    if (!ts) return 'ไม่ระบุเวลา';
    return new Intl.DateTimeFormat('th-TH', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(ts));
  }

  function formatCountdown(ms) {
    const totalSec = Math.max(0, Math.floor(ms / 1000));
    const days = Math.floor(totalSec / 86400);
    const hours = Math.floor((totalSec % 86400) / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    const parts = [];
    if (days > 0) parts.push(`${days} วัน`);
    if (hours > 0 || days > 0) parts.push(`${hours} ชม.`);
    parts.push(`${String(mins).padStart(2, '0')} นาที`);
    parts.push(`${String(secs).padStart(2, '0')} วิ`);
    return parts.join(' ');
  }

  function formatLocalInput(ts) {
    const d = new Date(ts - new Date().getTimezoneOffset() * 60000);
    return d.toISOString().slice(0, 16);
  }

  function computePhase(poll, now) {
    if (poll.paused) return 'paused';
    const start = parseTimeMs(poll.startAt);
    const end = parseTimeMs(poll.endAt);
    if (start && now < start) return 'upcoming';
    if (end && now > end) return 'ended';
    return 'open';
  }

  function generateCode(length = 6) {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let out = '';
    if (window.crypto?.getRandomValues) {
      const bytes = new Uint32Array(length);
      window.crypto.getRandomValues(bytes);
      for (let i = 0; i < length; i += 1) out += chars[bytes[i] % chars.length];
      return out;
    }
    for (let i = 0; i < length; i += 1) {
      out += chars[Math.floor(Math.random() * chars.length)];
    }
    return out;
  }

  /* ========================================================================
     PUBLIC LANDING PAGE WIDGET (Auto-shows only when poll is active/visible)
     ======================================================================== */
  const publicSection = document.getElementById('activePollSection');
  const publicList = document.getElementById('publicPollList');
  let publicCountdownTimer = null;
  let serverClockOffset = 0;

  function renderResultBars(container, options, totalVotes, chosenOptionId) {
    const list = document.createElement('div');
    list.className = 'poll-results-list';
    const total = Number(totalVotes || 0);
    (options || []).forEach(opt => {
      const count = Number(opt.votes || 0);
      const pct = total > 0 ? Math.round((count / total) * 100) : 0;
      const row = document.createElement('div');
      row.className = `poll-result-row${chosenOptionId && String(chosenOptionId) === String(opt.id) ? ' is-chosen' : ''}`;

      const top = document.createElement('div');
      top.className = 'poll-result-top';
      const label = document.createElement('span');
      label.className = 'poll-result-label';
      label.textContent = opt.label || '';
      const meta = document.createElement('strong');
      meta.className = 'poll-result-stat';
      meta.textContent = `${pct}% (${count.toLocaleString('th-TH')} โหวต)`;
      top.append(label, meta);

      const track = document.createElement('div');
      track.className = 'poll-result-track';
      const fill = document.createElement('div');
      fill.className = 'poll-result-fill';
      fill.style.width = `${pct}%`;
      track.append(fill);

      row.append(top, track);
      list.append(row);
    });
    const foot = document.createElement('p');
    foot.className = 'poll-total-foot';
    foot.textContent = `รวมผู้ร่วมโหวตทั้งหมด ${total.toLocaleString('th-TH')} เสียง`;
    container.append(list, foot);
  }

  function renderPublicPolls(polls) {
    if (!publicSection || !publicList) return;
    if (publicCountdownTimer) { clearInterval(publicCountdownTimer); publicCountdownTimer = null; }

    if (!Array.isArray(polls) || !polls.length) {
      publicSection.hidden = true;
      publicList.replaceChildren();
      return;
    }

    const votedMap = getLocalVotedMap();
    const frag = document.createDocumentFragment();
    const countdownNodes = [];

    polls.forEach(poll => {
      const card = document.createElement('article');
      card.className = 'public-poll-card';
      card.dataset.pollId = poll.id;

      const topBar = document.createElement('div');
      topBar.className = 'poll-card-topbar';

      const statusBadge = document.createElement('span');
      statusBadge.className = `poll-status-pill is-${poll.phase}`;
      const statusText = poll.phase === 'open'
        ? 'กำลังเปิดโหวต'
        : poll.phase === 'upcoming'
          ? 'กำลังจะเปิดโหวต'
          : poll.phase === 'paused'
            ? 'ระงับชั่วคราว'
            : 'ปิดรับโหวตแล้ว';
      const dot = document.createElement('i');
      dot.className = 'poll-status-dot';
      statusBadge.append(dot, document.createTextNode(statusText));

      const timerBadge = document.createElement('span');
      timerBadge.className = 'poll-timer-pill';
      if (poll.phase === 'open' && poll.endAt) {
        countdownNodes.push({ el: timerBadge, targetMs: parseTimeMs(poll.endAt), prefix: 'เหลือเวลา ' });
      } else if (poll.phase === 'upcoming' && poll.startAt) {
        countdownNodes.push({ el: timerBadge, targetMs: parseTimeMs(poll.startAt), prefix: 'เปิดในอีก ' });
      } else if (poll.phase === 'paused') {
        timerBadge.textContent = 'ผู้ดูแลพักการรับโหวตชั่วคราว';
      } else {
        timerBadge.textContent = `ปิดเมื่อ ${formatThaiDateTime(poll.endAt)}`;
      }
      topBar.append(statusBadge, timerBadge);

      const title = document.createElement('h2');
      title.className = 'poll-card-title';
      title.textContent = poll.title || '';

      card.append(topBar, title);

      if (poll.purpose) {
        const purposeBox = document.createElement('div');
        purposeBox.className = 'poll-purpose-box';
        const purposeLabel = document.createElement('span');
        purposeLabel.className = 'poll-purpose-tag';
        purposeLabel.textContent = 'โหวตเพื่อ';
        const purposeText = document.createElement('p');
        purposeText.textContent = poll.purpose;
        purposeBox.append(purposeLabel, purposeText);
        card.append(purposeBox);
      }

      if (poll.description) {
        const desc = document.createElement('p');
        desc.className = 'poll-card-desc';
        desc.textContent = poll.description;
        card.append(desc);
      }

      const scheduleLine = document.createElement('p');
      scheduleLine.className = 'poll-schedule-meta';
      scheduleLine.textContent = `ช่วงเวลาโหวต: ${formatThaiDateTime(poll.startAt)} — ${formatThaiDateTime(poll.endAt)}`;
      card.append(scheduleLine);

      const alreadyVoted = votedMap[poll.id];
      const canVoteNow = poll.phase === 'open' && (poll.antiSpamMode === 'code' || !alreadyVoted);

      const bodyWrap = document.createElement('div');
      bodyWrap.className = 'poll-card-body';

      if (canVoteNow) {
        const form = document.createElement('form');
        form.className = 'poll-vote-form';
        const groupName = `poll-choice-${poll.id}`;

        const optionsWrap = document.createElement('div');
        optionsWrap.className = 'poll-options-grid';
        (poll.options || []).forEach(opt => {
          const label = document.createElement('label');
          label.className = 'poll-option-tile';
          const input = document.createElement('input');
          input.type = 'radio';
          input.name = groupName;
          input.value = opt.id;
          input.required = true;
          const radioMark = document.createElement('span');
          radioMark.className = 'poll-radio-mark';
          radioMark.setAttribute('aria-hidden', 'true');
          const text = document.createElement('span');
          text.className = 'poll-option-text';
          text.textContent = opt.label || '';
          label.append(input, radioMark, text);
          optionsWrap.append(label);
        });
        form.append(optionsWrap);

        // Layer 3: Hidden honeypot trap for automated spam bots
        const trap = document.createElement('input');
        trap.type = 'text';
        trap.name = 'website_url';
        trap.className = 'poll-honeypot';
        trap.tabIndex = -1;
        trap.autocomplete = 'off';
        trap.setAttribute('aria-hidden', 'true');
        form.append(trap);

        // Layer 1: Optional One-Time 6-Digit Code input
        let codeInput = null;
        if (poll.antiSpamMode === 'code') {
          const codeBox = document.createElement('div');
          codeBox.className = 'poll-code-entry';
          const codeInputId = `poll-code-input-${String(poll.id || '').replace(/[^A-Za-z0-9_-]/g, '')}`;
          const codeLabel = document.createElement('label');
          codeLabel.htmlFor = codeInputId;
          codeLabel.textContent = 'รหัสโหวตใช้ครั้งเดียว (6 หลัก)';
          codeInput = document.createElement('input');
          codeInput.id = codeInputId;
          codeInput.type = 'text';
          codeInput.maxLength = 12;
          codeInput.required = true;
          codeInput.placeholder = 'กรอกรหัส 6 หลักที่ได้รับ เช่น A8K2P9';
          codeInput.autocomplete = 'off';
          codeBox.append(codeLabel, codeInput);
          form.append(codeBox);
        }

        const actions = document.createElement('div');
        actions.className = 'poll-form-actions';
        const submitBtn = document.createElement('button');
        submitBtn.type = 'submit';
        submitBtn.className = 'hero-primary-btn poll-submit-btn';
        submitBtn.textContent = 'ส่งคะแนนโหวต';
        const shieldNote = document.createElement('span');
        shieldNote.className = 'poll-shield-note';
        shieldNote.textContent = poll.antiSpamMode === 'code'
          ? 'ป้องกันสแปมด้วยรหัสใช้ครั้งเดียว + ตรวจเวลาฝั่งเซิร์ฟเวอร์'
          : 'ไม่ต้องล็อกอิน · ล็อก 1 เครื่องต่อ 1 สิทธิ์ + ระบบกันสแปมอัตโนมัติ';
        actions.append(submitBtn, shieldNote);
        form.append(actions);

        const feedback = document.createElement('p');
        feedback.className = 'poll-feedback';
        feedback.setAttribute('role', 'status');
        feedback.setAttribute('aria-live', 'polite');
        form.append(feedback);

        form.addEventListener('submit', async event => {
          event.preventDefault();
          const chosen = form.querySelector(`input[name="${CSS.escape(groupName)}"]:checked`);
          if (!chosen) {
            feedback.textContent = 'กรุณาเลือกตัวเลือกที่ต้องการโหวต';
            feedback.className = 'poll-feedback is-error';
            return;
          }
          submitBtn.disabled = true;
          submitBtn.textContent = 'กำลังบันทึกคะแนน…';
          feedback.textContent = '';
          try {
            const result = await window.councilApi({
              action: 'castVote',
              pollId: poll.id,
              optionId: chosen.value,
              deviceId: getDeviceId(),
              voteCode: codeInput ? codeInput.value.trim() : '',
              honeypot: trap.value
            });
            if (!result || !result.ok) throw new Error(result?.error || 'ส่งคะแนนโหวตไม่สำเร็จ');
            markLocalVoted(poll.id, chosen.value);
            await loadPublicPolls();
          } catch (error) {
            feedback.textContent = error.message || 'ส่งคะแนนโหวตไม่สำเร็จ';
            feedback.className = 'poll-feedback is-error';
            submitBtn.disabled = false;
            submitBtn.textContent = 'ส่งคะแนนโหวต';
          }
        });

        bodyWrap.append(form);
      } else {
        const notice = document.createElement('div');
        notice.className = 'poll-state-notice';
        if (poll.phase === 'upcoming') {
          notice.textContent = `ยังไม่เปิดรับโหวต — จะเปิดอัตโนมัติเวลา ${formatThaiDateTime(poll.startAt)}`;
        } else if (poll.phase === 'paused') {
          notice.textContent = 'ผู้ดูแลระงับการรับโหวตชั่วคราว กรุณารอประกาศจากสภานักเรียน';
        } else if (poll.phase === 'ended') {
          notice.textContent = 'ปิดรับโหวตเรียบร้อยแล้ว ขอบคุณทุกเสียงที่ร่วมโหวต';
        } else if (alreadyVoted) {
          notice.textContent = 'บันทึกคะแนนของคุณเรียบร้อยแล้ว (จำกัด 1 สิทธิ์ต่อ 1 เครื่อง)';
        }
        bodyWrap.append(notice);

        const canShowNumbers = (poll.showLiveResults || poll.phase === 'ended') &&
          (poll.options || []).every(opt => typeof opt.votes === 'number');
        if (canShowNumbers) {
          renderResultBars(bodyWrap, poll.options, poll.totalVotes, alreadyVoted?.optionId);
        } else if (poll.phase !== 'upcoming') {
          const hiddenNote = document.createElement('p');
          hiddenNote.className = 'poll-total-foot';
          hiddenNote.textContent = `ขณะนี้มีผู้ร่วมโหวตแล้ว ${(poll.totalVotes || 0).toLocaleString('th-TH')} เสียง (ผลคะแนนจะเปิดเผยเมื่อผู้ดูแลประกาศ)`;
          bodyWrap.append(hiddenNote);
        }
      }

      card.append(bodyWrap);
      frag.append(card);
    });

    publicList.replaceChildren(frag);
    publicSection.hidden = false;

    if (countdownNodes.length) {
      let triggeredRefresh = false;
      const tick = () => {
        const now = Date.now() + serverClockOffset;
        countdownNodes.forEach(item => {
          const diff = item.targetMs - now;
          if (diff <= 0) {
            item.el.textContent = 'กำลังอัปเดตสถานะ…';
            if (!triggeredRefresh) {
              triggeredRefresh = true;
              setTimeout(() => loadPublicPolls(), 600);
            }
          } else {
            item.el.textContent = `${item.prefix}${formatCountdown(diff)}`;
          }
        });
      };
      tick();
      publicCountdownTimer = setInterval(tick, 1000);
    }
  }

  async function loadPublicPolls() {
    if (!publicSection || !publicList || typeof window.councilApi !== 'function') return;
    try {
      const result = await window.councilApi({ action: 'publicPolls' });
      if (!result || !result.ok) {
        publicSection.hidden = true;
        return;
      }
      if (result.serverNow) serverClockOffset = Number(result.serverNow) - Date.now();
      renderPublicPolls(result.polls || []);
    } catch {
      publicSection.hidden = true;
    }
  }

  if (publicSection) {
    loadPublicPolls();
    window.addEventListener('storage', event => {
      if (!event.key || event.key === 'council-staging-polls-v1' || event.key === VOTED_CACHE_KEY) {
        loadPublicPolls();
      }
    });
  }

  /* ========================================================================
     ADMIN PANEL POLL MANAGER (admin.html -> data-panel="polls")
     ======================================================================== */
  const pollForm = document.getElementById('pollForm');
  const adminPollList = document.getElementById('adminPollList');
  if (!pollForm || !adminPollList) return;

  const $id = id => document.getElementById(id);
  let adminPollsCache = [];
  let editingCodesCache = [];

  function getAdminToken() {
    return sessionStorage.getItem('councilAdminToken') || '';
  }

  function setPollMsg(text, tone = '') {
    const el = $id('pollMessage');
    if (!el) return;
    el.textContent = text;
    el.className = tone ? `admin-message ${tone}` : 'admin-message';
  }

  function syncCodeToolsVisibility() {
    const isCodeMode = $id('pollAntiSpamMode')?.value === 'code';
    $id('pollCodeTools')?.classList.toggle('admin-hidden', !isCodeMode);
    updateCodeSummary();
  }

  function parseCodesFromTextarea() {
    const raw = ($id('pollCodesInput')?.value || '').split(/[\n,\s]+/).map(s => s.trim().toUpperCase()).filter(Boolean);
    const existingMap = new Map(editingCodesCache.map(c => [String(c.code || '').toUpperCase(), c]));
    const seen = new Set();
    const out = [];
    raw.forEach(code => {
      if (seen.has(code)) return;
      seen.add(code);
      const prev = existingMap.get(code);
      out.push(prev ? { ...prev, code } : { code, used: false, usedAt: '' });
    });
    return out;
  }

  function updateCodeSummary() {
    const summaryEl = $id('pollCodeSummary');
    if (!summaryEl) return;
    const list = parseCodesFromTextarea();
    const used = list.filter(c => c.used).length;
    const avail = list.length - used;
    summaryEl.textContent = list.length
      ? `ทั้งหมด ${list.length} รหัส · พร้อมใช้ ${avail} · ใช้แล้ว ${used}`
      : 'ยังไม่มีรหัส (กดสุ่มด้านล่าง)';
  }

  function applyTimePreset(preset) {
    const now = Date.now();
    let start = now;
    let end = now + 24 * 3600000;
    if (preset === 'now-1h') { start = now; end = now + 3600000; }
    else if (preset === 'now-24h') { start = now; end = now + 24 * 3600000; }
    else if (preset === 'now-7d') { start = now; end = now + 7 * 24 * 3600000; }
    else if (preset === 'upcoming-1h') { start = now + 3600000; end = now + 25 * 3600000; }
    $id('pollStartAt').value = formatLocalInput(start);
    $id('pollEndAt').value = formatLocalInput(end);
  }

  function resetPollForm() {
    pollForm.reset();
    $id('pollId').value = '';
    editingCodesCache = [];
    $id('pollEditorTitle').textContent = 'สร้างหัวข้อโหวตใหม่';
    $id('savePollButton').innerHTML = 'บันทึกหัวข้อโหวต <span>↗</span>';
    $id('cancelPollEditButton').classList.add('admin-hidden');
    $id('pollShowLiveResults').checked = true;
    $id('pollShowResultsAfterEnd').checked = false;
    $id('pollStatus').value = 'เผยแพร่';
    $id('pollAntiSpamMode').value = 'device';
    $id('pollCodesInput').value = '';
    applyTimePreset('now-24h');
    syncCodeToolsVisibility();
    setPollMsg('');
  }

  function editPoll(poll) {
    $id('pollId').value = poll.id || '';
    $id('pollTitle').value = poll.title || '';
    $id('pollPurpose').value = poll.purpose || '';
    $id('pollDescription').value = poll.description || '';
    $id('pollOptions').value = (poll.options || []).map(o => o.label || '').join('\n');
    $id('pollStartAt').value = poll.startAt || '';
    $id('pollEndAt').value = poll.endAt || '';
    $id('pollAntiSpamMode').value = poll.antiSpamMode === 'code' ? 'code' : 'device';
    editingCodesCache = Array.isArray(poll.codes) ? poll.codes.map(c => ({ ...c })) : [];
    $id('pollCodesInput').value = editingCodesCache.map(c => c.code).join('\n');
    $id('pollShowLiveResults').checked = poll.showLiveResults !== false;
    $id('pollShowResultsAfterEnd').checked = Boolean(poll.showResultsAfterEnd);
    $id('pollStatus').value = poll.status === 'เผยแพร่' ? 'เผยแพร่' : 'ซ่อน';
    $id('pollEditorTitle').textContent = 'แก้ไขหัวข้อโหวต';
    $id('savePollButton').innerHTML = 'อัปเดตหัวข้อโหวต <span>↗</span>';
    $id('cancelPollEditButton').classList.remove('admin-hidden');
    syncCodeToolsVisibility();
    setPollMsg('');
    pollForm.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function renderAdminPolls(polls) {
    adminPollsCache = Array.isArray(polls) ? polls : [];
    if (!adminPollsCache.length) {
      adminPollList.innerHTML = '<div class="admin-empty">ยังไม่มีหัวข้อโหวต — สร้างโพลใหม่ทางด้านซ้ายได้เลย (เมื่อไม่มีโพลเปิดอยู่ หน้าแรกจะไม่แสดงส่วนโหวต)</div>';
      return;
    }
    const now = Date.now();
    const frag = document.createDocumentFragment();
    adminPollsCache.forEach(poll => {
      const phase = computePhase(poll, now);
      const totalVotes = (poll.options || []).reduce((sum, o) => sum + Number(o.votes || 0), 0);

      const card = document.createElement('article');
      card.className = 'announcement-item admin-poll-card';

      const head = document.createElement('div');
      head.className = 'admin-poll-head';
      const statusLabel = poll.status !== 'เผยแพร่'
        ? 'ซ่อนจากหน้าแรก'
        : phase === 'open'
          ? 'กำลังเปิดโหวตบนหน้าแรก'
          : phase === 'upcoming'
            ? 'รอถึงเวลาเปิด'
            : phase === 'paused'
              ? 'หยุดฉุกเฉิน'
              : poll.showResultsAfterEnd
                ? 'ปิดโหวต (โชว์ผล)'
                : 'หมดเวลา (ซ่อนอัตโนมัติ)';

      const pill = document.createElement('span');
      pill.className = `admin-poll-badge is-${poll.status !== 'เผยแพร่' ? 'hidden' : phase}`;
      pill.textContent = statusLabel;

      const modeTag = document.createElement('span');
      modeTag.className = 'admin-poll-mode';
      if (poll.antiSpamMode === 'code') {
        const codes = Array.isArray(poll.codes) ? poll.codes : [];
        const used = codes.filter(c => c.used).length;
        modeTag.textContent = `รหัส 6 หลัก (ใช้แล้ว ${used}/${codes.length})`;
      } else {
        modeTag.textContent = '1 เครื่อง / 1 สิทธิ์';
      }
      head.append(pill, modeTag);

      const title = document.createElement('strong');
      title.className = 'admin-poll-title';
      title.textContent = poll.title || '';

      const purpose = document.createElement('p');
      purpose.className = 'admin-poll-purpose';
      purpose.textContent = poll.purpose ? `โหวตเพื่อ: ${poll.purpose}` : '';

      const timeLine = document.createElement('p');
      timeLine.className = 'admin-poll-time';
      timeLine.textContent = `${formatThaiDateTime(poll.startAt)} → ${formatThaiDateTime(poll.endAt)}`;

      card.append(head, title);
      if (poll.purpose) card.append(purpose);
      card.append(timeLine);

      renderResultBars(card, poll.options || [], totalVotes, null);

      const actions = document.createElement('div');
      actions.className = 'post-actions admin-poll-actions';

      const pauseBtn = document.createElement('button');
      pauseBtn.type = 'button';
      pauseBtn.className = `admin-text-button${poll.paused ? '' : ' danger'}`;
      pauseBtn.textContent = poll.paused ? 'เปิดรับโหวตต่อ' : 'หยุดฉุกเฉิน';
      pauseBtn.addEventListener('click', async () => {
        pauseBtn.disabled = true;
        try {
          const res = await window.councilApi({ action: 'togglePollPause', token: getAdminToken(), id: poll.id, paused: !poll.paused });
          if (!res || !res.ok) throw new Error(res?.error || 'เปลี่ยนสถานะไม่สำเร็จ');
          await loadAdminPolls();
        } catch (err) { setPollMsg(err.message, 'error'); pauseBtn.disabled = false; }
      });

      const visBtn = document.createElement('button');
      visBtn.type = 'button';
      visBtn.className = 'admin-text-button';
      visBtn.textContent = poll.status === 'เผยแพร่' ? 'ซ่อนจากหน้าแรก' : 'แสดงบนหน้าแรก';
      visBtn.addEventListener('click', async () => {
        visBtn.disabled = true;
        try {
          const res = await window.councilApi({
            action: 'savePoll',
            token: getAdminToken(),
            ...poll,
            status: poll.status === 'เผยแพร่' ? 'ซ่อน' : 'เผยแพร่'
          });
          if (!res || !res.ok) throw new Error(res?.error || 'อัปเดตการแสดงผลไม่สำเร็จ');
          await loadAdminPolls();
        } catch (err) { setPollMsg(err.message, 'error'); visBtn.disabled = false; }
      });

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'admin-text-button';
      editBtn.textContent = 'แก้ไข';
      editBtn.addEventListener('click', () => editPoll(poll));

      const resetBtn = document.createElement('button');
      resetBtn.type = 'button';
      resetBtn.className = 'admin-text-button';
      resetBtn.textContent = 'ล้างคะแนน';
      resetBtn.addEventListener('click', async () => {
        if (!confirm(`ล้างคะแนนโหวตทั้งหมดของ "${poll.title}" ใช่ไหม?`)) return;
        resetBtn.disabled = true;
        try {
          const res = await window.councilApi({ action: 'resetPollVotes', token: getAdminToken(), id: poll.id });
          if (!res || !res.ok) throw new Error(res?.error || 'ล้างคะแนนไม่สำเร็จ');
          clearLocalVoted(poll.id);
          await loadAdminPolls();
          setPollMsg('ล้างคะแนนโหวตเรียบร้อยแล้ว', 'success');
        } catch (err) { setPollMsg(err.message, 'error'); resetBtn.disabled = false; }
      });

      const deleteBtn = document.createElement('button');
      deleteBtn.type = 'button';
      deleteBtn.className = 'admin-text-button danger';
      deleteBtn.textContent = 'ลบ';
      deleteBtn.addEventListener('click', async () => {
        if (!confirm(`ลบหัวข้อโหวต "${poll.title}" ใช่ไหม?`)) return;
        deleteBtn.disabled = true;
        try {
          const res = await window.councilApi({ action: 'deletePoll', token: getAdminToken(), id: poll.id });
          if (!res || !res.ok) throw new Error(res?.error || 'ลบหัวข้อโหวตไม่สำเร็จ');
          clearLocalVoted(poll.id);
          if ($id('pollId').value === poll.id) resetPollForm();
          await loadAdminPolls();
        } catch (err) { setPollMsg(err.message, 'error'); deleteBtn.disabled = false; }
      });

      actions.append(pauseBtn, visBtn, editBtn, resetBtn, deleteBtn);
      card.append(actions);
      frag.append(card);
    });
    adminPollList.replaceChildren(frag);
  }

  async function loadAdminPolls() {
    const token = getAdminToken();
    if (!token || typeof window.councilApi !== 'function') return;
    try {
      const result = await window.councilApi({ action: 'listPolls', token });
      if (result && result.ok) renderAdminPolls(result.polls || []);
    } catch (error) {
      const empty = document.createElement('div');
      empty.className = 'admin-empty';
      empty.textContent = error?.message || 'โหลดรายการโหวตไม่สำเร็จ';
      adminPollList.replaceChildren(empty);
    }
  }

  $id('pollAntiSpamMode')?.addEventListener('change', syncCodeToolsVisibility);
  $id('pollCodesInput')?.addEventListener('input', updateCodeSummary);

  document.querySelectorAll('[data-poll-preset]').forEach(btn => {
    btn.addEventListener('click', () => applyTimePreset(btn.dataset.pollPreset));
  });

  $id('generatePollCodesBtn')?.addEventListener('click', () => {
    const count = Math.min(500, Math.max(1, Number($id('pollCodeCount')?.value || 10)));
    const current = parseCodesFromTextarea();
    const existingSet = new Set(current.map(c => c.code));
    for (let i = 0; i < count; i += 1) {
      let code = generateCode(6);
      let guard = 0;
      while (existingSet.has(code) && guard < 20) { code = generateCode(6); guard += 1; }
      existingSet.add(code);
      current.push({ code, used: false, usedAt: '' });
    }
    editingCodesCache = current;
    $id('pollCodesInput').value = current.map(c => c.code).join('\n');
    updateCodeSummary();
    setPollMsg(`สุ่มรหัสโหวต 6 หลักเพิ่ม ${count} รหัสแล้ว (อย่าลืมกดบันทึกหัวข้อโหวต)`, 'success');
  });

  $id('copyPollCodesBtn')?.addEventListener('click', async () => {
    const avail = parseCodesFromTextarea().filter(c => !c.used).map(c => c.code);
    if (!avail.length) { setPollMsg('ไม่มีรหัสที่พร้อมใช้งานให้คัดลอก', 'error'); return; }
    try {
      await navigator.clipboard.writeText(avail.join('\n'));
      setPollMsg(`คัดลอกรหัสที่ยังไม่ใช้ ${avail.length} รหัสลงคลิปบอร์ดแล้ว`, 'success');
    } catch {
      setPollMsg('คัดลอกอัตโนมัติไม่ได้ กรุณาคัดลอกจากช่องรหัสด้านล่าง', 'error');
    }
  });

  $id('cancelPollEditButton')?.addEventListener('click', resetPollForm);
  $id('newPollButton')?.addEventListener('click', resetPollForm);

  pollForm.addEventListener('submit', async event => {
    event.preventDefault();
    const token = getAdminToken();
    if (!token) { setPollMsg('กรุณาเข้าสู่ระบบผู้ดูแลก่อน', 'error'); return; }
    const startVal = $id('pollStartAt').value;
    const endVal = $id('pollEndAt').value;
    if (startVal && endVal && parseTimeMs(endVal) <= parseTimeMs(startVal)) {
      setPollMsg('เวลาปิดโหวตต้องอยู่หลังเวลาเปิดโหวต', 'error');
      return;
    }
    const rawLines = ($id('pollOptions').value || '').split('\n').map(s => s.trim()).filter(Boolean).slice(0, 10);
    if (rawLines.length < 2) {
      setPollMsg('กรุณากรอกตัวเลือกอย่างน้อย 2 บรรทัด', 'error');
      return;
    }
    const mode = $id('pollAntiSpamMode').value === 'code' ? 'code' : 'device';
    const codes = mode === 'code' ? parseCodesFromTextarea() : [];
    if (mode === 'code' && !codes.length) {
      setPollMsg('โหมดรหัสใช้ครั้งเดียวต้องสุ่มหรือกรอกรหัสอย่างน้อย 1 รหัส', 'error');
      return;
    }

    const btn = $id('savePollButton');
    btn.disabled = true;
    try {
      const payload = {
        action: 'savePoll',
        token,
        id: $id('pollId').value || undefined,
        title: $id('pollTitle').value.trim(),
        purpose: $id('pollPurpose').value.trim(),
        description: $id('pollDescription').value.trim(),
        options: rawLines.map((label, idx) => ({ id: `opt-${idx}`, label })),
        startAt: startVal,
        endAt: endVal,
        antiSpamMode: mode,
        codes,
        showLiveResults: $id('pollShowLiveResults').checked,
        showResultsAfterEnd: $id('pollShowResultsAfterEnd').checked,
        status: $id('pollStatus').value
      };
      const result = await window.councilApi(payload);
      if (!result || !result.ok) throw new Error(result?.error || 'บันทึกหัวข้อโหวตไม่สำเร็จ');
      resetPollForm();
      await loadAdminPolls();
      setPollMsg('บันทึกหัวข้อโหวตเรียบร้อยแล้ว', 'success');
    } catch (error) {
      setPollMsg(error.message || 'บันทึกหัวข้อโหวตไม่สำเร็จ', 'error');
    } finally {
      btn.disabled = false;
    }
  });

  // Load polls whenever admin logs in, clicks Polls tab, or clicks refresh
  document.querySelector('[data-view="polls"]')?.addEventListener('click', loadAdminPolls);
  $id('refreshButton')?.addEventListener('click', loadAdminPolls);
  window.addEventListener('council-admin-auth', () => {
    if (getAdminToken()) loadAdminPolls();
  });
  resetPollForm();
  if (getAdminToken()) loadAdminPolls();
})();
