(() => {
  const STORAGE_KEY = 'council-staging-committee-v1';
  const groups = {
    executive: 'ฝ่ายบริหาร',
    department: 'หัวหน้าฝ่าย',
    member: 'คณะกรรมการ'
  };
  const photoCache = new Map();
  const isLiveApi = () => Boolean(window.COUNCIL_API_URL && typeof window.councilApi === 'function' && window.COUNCIL_ENVIRONMENT !== 'staging');
  const getAdminToken = () => sessionStorage.getItem('councilAdminToken') || '';

  function isActualMember(member) {
    const name = String(member?.name || '').trim();
    return name.length > 1 && !/^(ชื่อ\s*[-–]?\s*นามสกุล|กรอกชื่อ|ตัวอย่าง|ผู้สมัคร|ไม่ระบุ)$/i.test(name);
  }

  function readMembers() {
    try {
      const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      return Array.isArray(value) ? value.filter(isActualMember) : null;
    } catch { return null; }
  }

  function writeMembersCache(members) {
    try {
      const compact = isLiveApi()
        ? members.map(m => ({ ...m, photo: m.photo && m.photo.length < 35000 ? m.photo : '' }))
        : members;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(compact));
    } catch { /* Ignore quota limits on cache */ }
  }

  function loadDeferredPhoto(member, container) {
    if (!member) return;
    const cached = member.photo || photoCache.get(member.id) || '';
    if (cached) {
      const img = document.createElement('img');
      img.src = cached;
      img.alt = `รูปของ ${member.name}`;
      img.loading = 'lazy';
      container.replaceChildren(img);
      return;
    }
    const initials = document.createElement('span');
    initials.textContent = (member.name || 'ส').trim().slice(0, 1);
    container.replaceChildren(initials);
    if (!member.hasPhoto || !isLiveApi()) return;
    window.councilApi({ action: 'publicCommitteePhoto', id: member.id })
      .then(res => {
        if (res?.ok && res.dataUrl) {
          photoCache.set(member.id, res.dataUrl);
          member.photo = res.dataUrl;
          const img = document.createElement('img');
          img.src = res.dataUrl;
          img.alt = `รูปของ ${member.name}`;
          img.loading = 'lazy';
          container.replaceChildren(img);
        }
      })
      .catch(() => {});
  }

  function parseCards(root) {
    return [
      ['executive', '.executive-grid'],
      ['department', '.department-grid'],
      ['member', '.member-grid']
    ].flatMap(([group, selector]) => Array.from(root.querySelectorAll(`${selector} .committee-card`), card => {
      const sequence = card.querySelector('.member-sequence')?.textContent.trim().match(/^\d+/)?.[0] || '';
      const classValue = card.querySelector('.member-class span')?.textContent.trim() || '';
      return {
        id: `member-${sequence}`,
        group,
        name: card.querySelector('h3')?.textContent.trim() || '',
        position: card.querySelector('p')?.textContent.trim() || '',
        schoolClass: /^_+$/.test(classValue) ? '' : classValue,
        photo: ''
      };
    })).filter(isActualMember);
  }

  async function fetchRemoteMembers(forAdmin = false) {
    if (!isLiveApi()) return null;
    try {
      const token = getAdminToken();
      const payload = forAdmin && token ? { action: 'listCommittee', token } : { action: 'publicCommittee' };
      const res = await window.councilApi(payload);
      if (res?.ok && Array.isArray(res.members)) {
        const clean = res.members.filter(isActualMember).map(m => ({
          ...m,
          photo: photoCache.get(m.id) || m.photo || ''
        }));
        writeMembersCache(clean);
        return clean;
      }
    } catch { /* Fall back to local cache if Apps Script has not been re-deployed yet */ }
    return null;
  }

  async function ensureMembers(forAdmin = false) {
    if (isLiveApi()) {
      const remote = await fetchRemoteMembers(forAdmin);
      if (remote) return remote;
    }
    const existing = readMembers();
    if (existing) return existing;
    let defaults = [];
    if (document.querySelector('.executive-grid')) defaults = parseCards(document);
    else {
      try {
        const response = await fetch('team.html', { cache: 'no-store' });
        if (response.ok) {
          const template = new DOMParser().parseFromString(await response.text(), 'text/html');
          defaults = parseCards(template);
        }
      } catch { /* Ignore */ }
    }
    writeMembersCache(defaults);
    return defaults;
  }

  function renderCounts(members) {
    const actualMembers = members.filter(isActualMember);
    document.querySelectorAll('[data-committee-count]').forEach(element => {
      element.textContent = String(actualMembers.length);
    });
    for (const group of Object.keys(groups)) {
      const count = actualMembers.filter(member => member.group === group).length;
      document.querySelectorAll(`[data-group-count="${group}"]`).forEach(element => {
        element.textContent = String(count) + (element.dataset.countUnit === 'people' ? ' คน' : '');
      });
    }
  }

  function renderTeam(members) {
    members = members.filter(isActualMember);
    const gridByGroup = {
      executive: '.executive-grid',
      department: '.department-grid',
      member: '.member-grid'
    };
    for (const [group, selector] of Object.entries(gridByGroup)) {
      const grid = document.querySelector(selector);
      if (!grid) continue;
      const subset = members.filter(member => member.group === group);
      if (!subset.length) {
        const empty = document.createElement('p');
        empty.className = 'committee-empty';
        empty.textContent = 'ยังไม่มีรายชื่อที่ยืนยันข้อมูลในกลุ่มนี้';
        grid.replaceChildren(empty);
        continue;
      }
      grid.replaceChildren(...subset.map((member, index) => {
        const card = document.createElement('article'); card.className = 'committee-card';
        const number = document.createElement('div'); number.className = 'member-sequence';
        number.append(document.createTextNode(String(index + 1).padStart(2, '0')));
        const badge = document.createElement('span'); badge.textContent = groups[group]; number.append(badge);
        const portrait = document.createElement('div'); portrait.className = 'committee-portrait';
        loadDeferredPhoto(member, portrait);
        const name = document.createElement('h3'); name.textContent = member.name;
        const position = document.createElement('p'); position.textContent = member.position || groups[group];
        const schoolClass = document.createElement('div'); schoolClass.className = 'member-class';
        schoolClass.append(document.createTextNode('ระดับชั้น '));
        const classText = document.createElement('span'); classText.textContent = member.schoolClass || 'ไม่ระบุ'; schoolClass.append(classText);
        const hint = document.createElement('div'); hint.className = 'committee-card-more';
        hint.innerHTML = `<span>${member.bio ? 'อ่านประวัติ' : 'ดูรายละเอียด'}</span><span aria-hidden="true">↗</span>`;
        card.tabIndex = 0;
        card.setAttribute('role', 'button');
        card.setAttribute('aria-label', `อ่านประวัติของ ${member.name}`);
        card.addEventListener('click', () => openMemberProfile(member));
        card.addEventListener('keydown', event => {
          if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openMemberProfile(member); }
        });
        card.append(number, portrait, name, position, schoolClass, hint);
        return card;
      }));
    }
    renderCounts(members);
  }

  function openMemberProfile(member) {
    const dialog = document.getElementById('memberProfileModal');
    if (!dialog) return;
    const portraitBox = document.getElementById('modalMemberPortrait');
    loadDeferredPhoto(member, portraitBox);
    document.getElementById('modalMemberGroup').textContent = groups[member.group] || 'คณะกรรมการ';
    document.getElementById('modalMemberName').textContent = member.name || 'ไม่ระบุชื่อ';
    document.getElementById('modalMemberRole').textContent = member.position || groups[member.group] || '';
    const classEl = document.getElementById('modalMemberClass');
    classEl.textContent = member.schoolClass ? `ระดับชั้น ${member.schoolClass}` : 'โรงเรียนโค้งไผ่วิทยา';

    const mottoEl = document.getElementById('modalMemberMotto');
    if (member.motto && member.motto.trim()) {
      mottoEl.textContent = `“${member.motto.trim()}”`;
      mottoEl.hidden = false;
    } else {
      mottoEl.textContent = '';
      mottoEl.hidden = true;
    }

    const bioEl = document.getElementById('modalMemberBio');
    if (member.bio && member.bio.trim()) {
      bioEl.textContent = member.bio.trim();
      bioEl.classList.remove('is-empty');
    } else {
      bioEl.textContent = 'ยังไม่ได้เพิ่มประวัติส่วนตัว สามารถกรอกรายละเอียดได้จากหน้าศูนย์จัดการ';
      bioEl.classList.add('is-empty');
    }

    const contactWrap = document.getElementById('modalMemberContactWrap');
    const contactEl = document.getElementById('modalMemberContact');
    if (member.contact && member.contact.trim()) {
      contactEl.textContent = member.contact.trim();
      contactWrap.hidden = false;
    } else {
      contactEl.textContent = '';
      contactWrap.hidden = true;
    }

    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }

  function initProfileModal() {
    const dialog = document.getElementById('memberProfileModal');
    if (!dialog) return;
    document.getElementById('closeMemberProfileModal')?.addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', event => {
      if (event.target === dialog) dialog.close();
    });
  }

  function compressPhoto(file) {
    return createImageBitmap(file).then(bitmap => {
      try {
        const scale = Math.min(1, 640 / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas unavailable');
        ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        return canvas.toDataURL('image/jpeg', 0.8);
      } finally {
        bitmap.close();
      }
    });
  }

  function initAdmin() {
    const form = document.getElementById('committeeForm');
    if (!form) return;
    const isEn = document.documentElement.lang === 'en';
    const adminGroups = isEn ? { executive: 'Executive Board', department: 'Department Heads', member: 'Committee Members' } : groups;
    const $ = id => document.getElementById(id);
    const list = $('committeeList');
    const preview = $('committeePhotoPreview');
    const image = $('committeePhotoPreviewImage');
    let members = [];
    let removePhotoFlag = false;

    function showPreview(src) {
      if (src) { image.src = src; preview.classList.remove('admin-hidden'); }
      else { image.removeAttribute('src'); preview.classList.add('admin-hidden'); }
    }

    function resetForm() {
      form.reset(); $('committeeId').value = ''; $('committeePhotoData').value = '';
      removePhotoFlag = false;
      $('committeeEditorTitle').textContent = isEn ? 'Add Member' : 'เพิ่มคณะกรรมการ';
      $('saveCommitteeButton').innerHTML = isEn ? 'Save Member <span aria-hidden="true">↗</span>' : 'บันทึกข้อมูล <span aria-hidden="true">↗</span>';
      $('cancelCommitteeEdit').classList.add('admin-hidden'); $('committeeMessage').textContent = '';
      showPreview('');
    }

    function syncLocal(action, detail) {
      writeMembersCache(members);
      renderAdmin();
      window.CouncilStagingAudit?.(isEn ? 'Committee' : 'คณะกรรมการ', action, detail);
      document.dispatchEvent(new CustomEvent('committee:updated', { detail: members }));
    }

    function editMember(member) {
      removePhotoFlag = false;
      $('committeeId').value = member.id;
      $('committeeGroup').value = member.group;
      $('committeeName').value = member.name;
      $('committeePosition').value = member.position;
      $('committeeClass').value = member.schoolClass || '';
      if ($('committeeMotto')) $('committeeMotto').value = member.motto || '';
      if ($('committeeBio')) $('committeeBio').value = member.bio || '';
      if ($('committeeContact')) $('committeeContact').value = member.contact || '';
      const existingPhoto = member.photo || photoCache.get(member.id) || '';
      $('committeePhotoData').value = existingPhoto;
      $('committeeEditorTitle').textContent = isEn ? 'Edit Member' : 'แก้ไขข้อมูลคณะกรรมการ';
      $('saveCommitteeButton').innerHTML = isEn ? 'Save Changes <span aria-hidden="true">↗</span>' : 'บันทึกการแก้ไข <span aria-hidden="true">↗</span>';
      $('cancelCommitteeEdit').classList.remove('admin-hidden');
      $('committeeMessage').textContent = '';
      showPreview(existingPhoto);
      if (!existingPhoto && member.hasPhoto && isLiveApi()) {
        window.councilApi({ action: 'publicCommitteePhoto', id: member.id }).then(res => {
          if (res?.ok && res.dataUrl && $('committeeId').value === member.id) {
            photoCache.set(member.id, res.dataUrl);
            member.photo = res.dataUrl;
            showPreview(res.dataUrl);
          }
        }).catch(() => {});
      }
      $('committeeName').focus();
    }

    function renderAdmin() {
      if (!members.length) { list.innerHTML = `<div class="admin-empty">${isEn ? 'No members yet. Click "Add Member" to start.' : 'ยังไม่มีรายชื่อ กด “เพิ่มรายชื่อ” เพื่อเริ่มต้น'}</div>`; return; }
      list.replaceChildren(...members.map(member => {
        const row = document.createElement('article'); row.className = 'committee-admin-row';
        const portrait = document.createElement('div'); portrait.className = 'committee-admin-portrait';
        loadDeferredPhoto(member, portrait);
        const details = document.createElement('div'); details.className = 'committee-admin-details';
        const name = document.createElement('strong'); name.textContent = member.name || (isEn ? 'Unnamed' : 'ยังไม่ระบุชื่อ');
        const bioTag = member.bio ? (isEn ? ' · Bio added' : ' · มีประวัติแล้ว') : '';
        const role = document.createElement('span'); role.textContent = `${member.position || adminGroups[member.group]} · ${adminGroups[member.group]}${bioTag}`;
        details.append(name, role);
        const actions = document.createElement('div'); actions.className = 'committee-admin-actions';
        const edit = document.createElement('button'); edit.type = 'button'; edit.className = 'admin-text-button'; edit.textContent = isEn ? 'Edit' : 'แก้ไข'; edit.setAttribute('aria-label', `${isEn ? 'Edit' : 'แก้ไข'} ${member.name || 'member'}`); edit.addEventListener('click', () => editMember(member));
        const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'admin-text-button danger'; remove.textContent = isEn ? 'Delete' : 'ลบ'; remove.setAttribute('aria-label', `${isEn ? 'Delete' : 'ลบ'} ${member.name || 'member'}`); remove.addEventListener('click', async () => {
          if (!confirm(isEn ? `Remove ${member.name || 'this member'}?` : `ลบ ${member.name || 'รายชื่อนี้'} ออกจากรายชื่อหรือไม่?`)) return;
          remove.disabled = true;
          try {
            if (isLiveApi() && getAdminToken()) {
              const res = await window.councilApi({ action: 'deleteCommittee', token: getAdminToken(), id: member.id });
              if (res && res.ok === false && !/ไม่รู้จักคำสั่งนี้/.test(res.error || '')) {
                throw new Error(res.error || 'ลบข้อมูลไม่สำเร็จ');
              }
            }
            members = members.filter(entry => entry.id !== member.id);
            photoCache.delete(member.id);
            syncLocal(isEn ? 'Deleted' : 'ลบ', member.name);
          } catch (err) {
            $('committeeMessage').textContent = err?.message || (isEn ? 'Failed to delete' : 'ลบข้อมูลไม่สำเร็จ');
            remove.disabled = false;
          }
        });
        actions.append(edit, remove); row.append(portrait, details, actions); return row;
      }));
    }

    $('committeePhoto').addEventListener('change', async event => {
      const file = event.currentTarget.files?.[0];
      if (!file) return;
      if (!file.type.startsWith('image/')) { $('committeeMessage').textContent = isEn ? 'Please select an image file only' : 'เลือกไฟล์รูปภาพเท่านั้น'; event.currentTarget.value = ''; return; }
      if (file.size > 15 * 1024 * 1024) { $('committeeMessage').textContent = isEn ? 'Image is too large (max 15 MB)' : 'รูปมีขนาดใหญ่เกินไป (สูงสุด 15 MB)'; event.currentTarget.value = ''; return; }
      try {
        const data = await compressPhoto(file);
        removePhotoFlag = false;
        $('committeePhotoData').value = data; showPreview(data); $('committeeMessage').textContent = isEn ? 'Portrait ready' : 'เตรียมรูปพร้อมแล้ว';
      } catch { $('committeeMessage').textContent = isEn ? 'Unable to open this image file' : 'เปิดไฟล์รูปนี้ไม่ได้ กรุณาเลือกไฟล์อื่น'; }
    });
    $('removeCommitteePhoto').addEventListener('click', () => { removePhotoFlag = true; $('committeePhotoData').value = ''; $('committeePhoto').value = ''; showPreview(''); });
    $('cancelCommitteeEdit').addEventListener('click', resetForm);
    $('addCommitteeButton').addEventListener('click', () => { resetForm(); $('committeeName').focus(); });
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const button = $('saveCommitteeButton'); button.disabled = true;
      $('committeeMessage').textContent = 'กำลังบันทึก…';
      try {
        const id = $('committeeId').value || (crypto.randomUUID?.() || `member-${Date.now()}`);
        const current = members.find(member => member.id === id);
        const photoData = $('committeePhotoData').value || '';
        const member = {
          id, group: $('committeeGroup').value, name: $('committeeName').value.trim(),
          position: $('committeePosition').value.trim(), schoolClass: $('committeeClass').value.trim(),
          motto: ($('committeeMotto')?.value || '').trim(),
          bio: ($('committeeBio')?.value || '').trim(),
          contact: ($('committeeContact')?.value || '').trim(),
          photo: removePhotoFlag ? '' : photoData,
          hasPhoto: removePhotoFlag ? false : Boolean(photoData || current?.hasPhoto)
        };
        let remoteSaved = false;
        if (isLiveApi() && getAdminToken()) {
          try {
            const res = await window.councilApi({
              action: 'saveCommittee', token: getAdminToken(),
              id: member.id, group: member.group, name: member.name, position: member.position,
              schoolClass: member.schoolClass, motto: member.motto, bio: member.bio, contact: member.contact,
              photoData: removePhotoFlag ? '' : (photoData.startsWith('data:image/') ? photoData : ''),
              removePhoto: removePhotoFlag
            });
            if (res?.ok && res.member) {
              member.id = res.member.id;
              member.hasPhoto = Boolean(res.member.hasPhoto);
              if (member.photo) photoCache.set(member.id, member.photo);
              remoteSaved = true;
            }
          } catch (remoteErr) {
            if (!/ไม่รู้จักคำสั่งนี้/.test(remoteErr?.message || '')) throw remoteErr;
          }
        }
        if (current) members = members.map(entry => entry.id === id ? member : entry);
        else members.push(member);
        syncLocal(current ? (isEn ? 'Updated' : 'แก้ไข') : (isEn ? 'Added' : 'เพิ่ม'), member.name);
        resetForm();
        $('committeeMessage').textContent = remoteSaved
          ? 'บันทึกข้อมูลลงระบบแล้ว ทุกคนเห็นตรงกันทันที'
          : (isLiveApi() ? 'บันทึกในเครื่องแล้ว (อัปเดต Code.gs เพื่อซิงก์ทุกเครื่อง)' : 'บันทึกข้อมูลในเว็บทดลองแล้ว');
      } catch (error) {
        $('committeeMessage').textContent = error?.message || (isEn ? 'Failed to save' : 'บันทึกไม่สำเร็จ');
      } finally { button.disabled = false; }
    });

    const refresh = () => ensureMembers(true).then(data => { members = data; renderAdmin(); }).catch(() => { list.innerHTML = `<div class="admin-empty">${isEn ? 'Failed to load initial roster' : 'โหลดรายชื่อเริ่มต้นไม่สำเร็จ'}</div>`; });
    refresh();
    document.getElementById('refreshButton')?.addEventListener('click', refresh);
  }

  function initTeam() {
    const hasDirectory = Boolean(document.querySelector('.executive-grid'));
    const hasCounts = Boolean(document.querySelector('[data-committee-count]'));
    if (!hasDirectory && !hasCounts) return;
    const sync = members => {
      const actualMembers = Array.isArray(members) ? members.filter(isActualMember) : [];
      if (hasDirectory) renderTeam(actualMembers);
      else renderCounts(actualMembers);
    };
    const cached = readMembers();
    if (cached) sync(cached);
    ensureMembers(false).then(data => {
      sync(data);
      document.dispatchEvent(new CustomEvent('committee:updated', { detail: data }));
    }).catch(() => { if (!cached) sync([]); });
    addEventListener('storage', event => { if (event.key === STORAGE_KEY) sync(readMembers() || []); });
    document.addEventListener('committee:updated', event => sync(event.detail || []));
  }
  initProfileModal();
  initAdmin();
  initTeam();
})();
