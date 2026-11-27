(() => {
  const STORAGE_KEY = 'council-staging-committee-v1';
  const groups = {
    executive: 'ฝ่ายบริหาร',
    department: 'หัวหน้าฝ่าย',
    member: 'คณะกรรมการ'
  };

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
  async function ensureMembers() {
    const existing = readMembers();
    if (existing) return existing;
    let defaults = [];
    if (document.querySelector('.executive-grid')) defaults = parseCards(document);
    else {
      const response = await fetch('team.html', { cache: 'no-store' });
      if (!response.ok) throw new Error('โหลดรายชื่อเริ่มต้นไม่สำเร็จ');
      const template = new DOMParser().parseFromString(await response.text(), 'text/html');
      defaults = parseCards(template);
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(defaults));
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
        if (member.photo) {
          const image = document.createElement('img'); image.src = member.photo; image.alt = `รูปของ ${member.name}`; image.loading = 'lazy'; portrait.append(image);
        } else {
          const initials = document.createElement('span'); initials.textContent = member.name.trim().slice(0, 1); portrait.append(initials);
        }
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
    portraitBox.replaceChildren();
    if (member.photo) {
      const img = document.createElement('img');
      img.src = member.photo;
      img.alt = `รูปของ ${member.name}`;
      portraitBox.append(img);
    } else {
      const initial = document.createElement('span');
      initial.textContent = (member.name || 'ส').trim().slice(0, 1);
      portraitBox.append(initial);
    }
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
  const escapeText = (value) => String(value || '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);

  function compressPhoto(file) {
    return createImageBitmap(file).then(bitmap => {
      const scale = Math.min(1, 900 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      return canvas.toDataURL('image/jpeg', 0.82);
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

    function showPreview(src) {
      if (src) { image.src = src; preview.classList.remove('admin-hidden'); }
      else { image.removeAttribute('src'); preview.classList.add('admin-hidden'); }
    }

    function resetForm() {
      form.reset(); $('committeeId').value = ''; $('committeePhotoData').value = '';
      $('committeeEditorTitle').textContent = isEn ? 'Add Member' : 'เพิ่มคณะกรรมการ';
      $('saveCommitteeButton').innerHTML = isEn ? 'Save Member <span aria-hidden="true">↗</span>' : 'บันทึกข้อมูล <span aria-hidden="true">↗</span>';
      $('cancelCommitteeEdit').classList.add('admin-hidden'); $('committeeMessage').textContent = '';
      showPreview('');
    }

    function save(action, detail) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(members));
      renderAdmin();
      window.CouncilStagingAudit?.(isEn ? 'Committee' : 'คณะกรรมการ', action, detail);
      document.dispatchEvent(new CustomEvent('committee:updated', { detail: members }));
    }

    function editMember(member) {
      $('committeeId').value = member.id;
      $('committeeGroup').value = member.group;
      $('committeeName').value = member.name;
      $('committeePosition').value = member.position;
      $('committeeClass').value = member.schoolClass || '';
      if ($('committeeMotto')) $('committeeMotto').value = member.motto || '';
      if ($('committeeBio')) $('committeeBio').value = member.bio || '';
      if ($('committeeContact')) $('committeeContact').value = member.contact || '';
      $('committeePhotoData').value = member.photo || '';
      $('committeeEditorTitle').textContent = isEn ? 'Edit Member' : 'แก้ไขข้อมูลคณะกรรมการ';
      $('saveCommitteeButton').innerHTML = isEn ? 'Save Changes <span aria-hidden="true">↗</span>' : 'บันทึกการแก้ไข <span aria-hidden="true">↗</span>';
      $('cancelCommitteeEdit').classList.remove('admin-hidden');
      $('committeeMessage').textContent = '';
      showPreview(member.photo || '');
      $('committeeName').focus();
    }

    function renderAdmin() {
      if (!members.length) { list.innerHTML = `<div class="admin-empty">${isEn ? 'No members yet. Click "Add Member" to start.' : 'ยังไม่มีรายชื่อ กด “เพิ่มรายชื่อ” เพื่อเริ่มต้น'}</div>`; return; }
      list.replaceChildren(...members.map(member => {
        const row = document.createElement('article'); row.className = 'committee-admin-row';
        const portrait = document.createElement('div'); portrait.className = 'committee-admin-portrait';
        if (member.photo) { const photo = document.createElement('img'); photo.src = member.photo; photo.alt = `${isEn ? 'Photo of' : 'รูปของ'} ${member.name}`; portrait.append(photo); }
        else { portrait.textContent = (member.name || (isEn ? 'M' : 'สภา')).trim().slice(0, 1); }
        const details = document.createElement('div'); details.className = 'committee-admin-details';
        const name = document.createElement('strong'); name.textContent = member.name || (isEn ? 'Unnamed' : 'ยังไม่ระบุชื่อ');
        const bioTag = member.bio ? (isEn ? ' · Bio added' : ' · มีประวัติแล้ว') : '';
        const role = document.createElement('span'); role.textContent = `${member.position || adminGroups[member.group]} · ${adminGroups[member.group]}${bioTag}`;
        details.append(name, role);
        const actions = document.createElement('div'); actions.className = 'committee-admin-actions';
        const edit = document.createElement('button'); edit.type = 'button'; edit.className = 'admin-text-button'; edit.textContent = isEn ? 'Edit' : 'แก้ไข'; edit.setAttribute('aria-label', `${isEn ? 'Edit' : 'แก้ไข'} ${member.name || 'member'}`); edit.addEventListener('click', () => editMember(member));
        const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'admin-text-button danger'; remove.textContent = isEn ? 'Delete' : 'ลบ'; remove.setAttribute('aria-label', `${isEn ? 'Delete' : 'ลบ'} ${member.name || 'member'}`); remove.addEventListener('click', () => {
          if (!confirm(isEn ? `Remove ${member.name || 'this member'}?` : `ลบ ${member.name || 'รายชื่อนี้'} ออกจากรายชื่อหรือไม่?`)) return;
          members = members.filter(entry => entry.id !== member.id); save(isEn ? 'Deleted' : 'ลบ', member.name);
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
        $('committeePhotoData').value = data; showPreview(data); $('committeeMessage').textContent = isEn ? 'Portrait ready' : 'เตรียมรูปพร้อมแล้ว';
      } catch { $('committeeMessage').textContent = isEn ? 'Unable to open this image file' : 'เปิดไฟล์รูปนี้ไม่ได้ กรุณาเลือกไฟล์อื่น'; }
    });
    $('removeCommitteePhoto').addEventListener('click', () => { $('committeePhotoData').value = ''; $('committeePhoto').value = ''; showPreview(''); });
    $('cancelCommitteeEdit').addEventListener('click', resetForm);
    $('addCommitteeButton').addEventListener('click', () => { resetForm(); $('committeeName').focus(); });
    form.addEventListener('submit', event => {
      event.preventDefault();
      const button = $('saveCommitteeButton'); button.disabled = true;
      try {
        const id = $('committeeId').value || (crypto.randomUUID?.() || `member-${Date.now()}`);
        const current = members.find(member => member.id === id);
        const member = {
          id, group: $('committeeGroup').value, name: $('committeeName').value.trim(),
          position: $('committeePosition').value.trim(), schoolClass: $('committeeClass').value.trim(),
          motto: ($('committeeMotto')?.value || '').trim(),
          bio: ($('committeeBio')?.value || '').trim(),
          contact: ($('committeeContact')?.value || '').trim(),
          photo: $('committeePhotoData').value || ''
        };
        if (current) members = members.map(entry => entry.id === id ? member : entry);
        else members.push(member);
        save(current ? (isEn ? 'Updated' : 'แก้ไข') : (isEn ? 'Added' : 'เพิ่ม'), member.name); resetForm(); $('committeeMessage').textContent = isEn ? 'Saved' : 'บันทึกข้อมูลเรียบร้อยแล้ว';
      } catch (error) {
        $('committeeMessage').textContent = error?.name === 'QuotaExceededError' ? (isEn ? 'Browser storage is full; try a smaller photo' : 'พื้นที่เก็บข้อมูลในเบราว์เซอร์เต็ม ลองใช้รูปที่เล็กลง') : (isEn ? 'Failed to save' : 'บันทึกไม่สำเร็จ');
      } finally { button.disabled = false; }
    });

    ensureMembers().then(data => { members = data; renderAdmin(); }).catch(() => { list.innerHTML = `<div class="admin-empty">${isEn ? 'Failed to load initial roster' : 'โหลดรายชื่อเริ่มต้นไม่สำเร็จ'}</div>`; });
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
    ensureMembers().then(sync).catch(() => sync([]));
    addEventListener('storage', event => { if (event.key === STORAGE_KEY) sync(readMembers() || []); });
    document.addEventListener('committee:updated', event => sync(event.detail || []));
  }
  initProfileModal();
  initAdmin();
  initTeam();
})();
