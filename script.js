/* URL ระบบอ่านจาก config.js (แก้ค่าที่ config.js ไฟล์เดียว) */
const COUNCIL_API_URL = window.COUNCIL_API_URL || '';
const publicPostImageLightbox = document.getElementById('publicPostImageLightbox');
if (publicPostImageLightbox) {
  const lightboxImage = document.getElementById('publicPostImageLightboxImage');
  document.getElementById('closePublicPostImageLightbox')?.addEventListener('click', () => publicPostImageLightbox.close());
  publicPostImageLightbox.addEventListener('click', event => { if (event.target === publicPostImageLightbox) publicPostImageLightbox.close(); });
  publicPostImageLightbox.addEventListener('close', () => lightboxImage.removeAttribute('src'));
}

function openPublicPostImage(image) {
  if (!publicPostImageLightbox || !image.currentSrc && !image.src) return;
  const lightboxImage = document.getElementById('publicPostImageLightboxImage');
  lightboxImage.src = image.currentSrc || image.src;
  lightboxImage.alt = image.alt || 'รูปประกาศขนาดเต็ม';
  publicPostImageLightbox.showModal();
}

let policyLoadInFlight = null;
let lastPolicyLoadAt = 0;
async function loadPublicPolicies(force = false) {
  const container = document.getElementById('policyList');
  if (!container || !COUNCIL_API_URL) return;
  if (!force && lastPolicyLoadAt && Date.now() - lastPolicyLoadAt < 12000) return;
  if (policyLoadInFlight) return policyLoadInFlight;
  policyLoadInFlight = (async () => {
  try {
    const result = await apiFetch(COUNCIL_API_URL, { action: 'publicPolicies' });
    lastPolicyLoadAt = Date.now();
    const allPolicies = result.policies || [];
    const previewLimit = Number(container.dataset.previewLimit || 0);
    const policies = previewLimit > 0 ? allPolicies.slice(0, previewLimit) : allPolicies;
    if (!policies.length) {
      container.innerHTML = '<p class="policy-empty">นโยบายที่เผยแพร่จะแสดงที่นี่</p>';
      return;
    }
    const cards = document.createElement('div');
    cards.className = 'policy-cards';
    policies.forEach((policy, index) => {
      const card = document.createElement('article');
      card.className = 'policy-card';
      const inlinePolicyImg = /^data:image\/(jpeg|jpg|png|webp|gif|avif);base64,/i.test(String(policy.imageDataUrl || policy.imageUrl || '')) ? (policy.imageDataUrl || policy.imageUrl) : '';
      const hasHttpPolicyImg = /^https?:\/\//i.test(String(policy.imageUrl || ''));
      if (inlinePolicyImg || policy.hasImage || hasHttpPolicyImg) {
        const image = document.createElement('img');
        image.className = 'policy-card-image';
        image.hidden = true;
        image.alt = `ภาพประกอบนโยบาย: ${policy.title || ''}`;
        image.loading = 'eager';
        image.decoding = 'async';
        image.referrerPolicy = 'no-referrer';
        image.tabIndex = 0;
        image.setAttribute('role', 'button');
        image.setAttribute('aria-label', `ขยายภาพนโยบาย: ${policy.title || ''}`);
        image.addEventListener('click', () => openPublicPostImage(image));
        image.addEventListener('keydown', event => {
          if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openPublicPostImage(image); }
        });
        let triedApiFallback = false;
        const loadPolicyImageViaApi = () => {
          if (triedApiFallback || !policy.id) { image.remove(); return; }
          triedApiFallback = true;
          apiFetch(COUNCIL_API_URL, { action: 'publicPolicyImage', id: policy.id })
            .then(imageResult => {
              if (/^data:image\/(jpeg|jpg|png|webp|gif|avif);base64,/i.test(String(imageResult.dataUrl || ''))) {
                image.src = imageResult.dataUrl;
              } else {
                image.remove();
              }
            })
            .catch(() => image.remove());
        };
        image.addEventListener('load', () => {
          if (image.naturalWidth > 0) image.hidden = false;
          else loadPolicyImageViaApi();
        });
        image.addEventListener('error', () => {
          loadPolicyImageViaApi();
        });
        card.append(image);
        if (inlinePolicyImg) {
          image.src = inlinePolicyImg;
        } else if (policy.hasImage) {
          const triggerLoad = () => {
            if (observer) {
              observer.unobserve(card);
              observer.disconnect();
            }
            loadPolicyImageViaApi();
          };
          const observer = 'IntersectionObserver' in window ? new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) triggerLoad(); }) : null;
          if (observer) observer.observe(card); else triggerLoad();
        } else if (hasHttpPolicyImg) {
          image.src = policy.imageUrl;
        }
      }
      const number = document.createElement('span');
      number.className = 'policy-card-number';
      number.textContent = String(index + 1).padStart(2, '0');
      const title = document.createElement('h3');
      title.textContent = policy.title || '';
      const content = document.createElement('p');
      content.textContent = policy.content || '';
      card.append(number, title, content);
      cards.append(card);
    });
    container.replaceChildren(cards);
  } catch (error) {
    container.innerHTML = '<p class="policy-empty">โหลดนโยบายไม่สำเร็จ กรุณาลองใหม่ภายหลัง</p>';
  } finally {
    policyLoadInFlight = null;
  }
  })();
  return policyLoadInFlight;
}
loadPublicPolicies(true);

// ประกาศที่เผยแพร่จากหน้าผู้ดูแลจะแสดงตรงส่วนข่าวสารนี้โดยอัตโนมัติ
function parsePublicHttpUrl(value) {
  try {
    const url = new URL(String(value || ''));
    return url.protocol === 'http:' || url.protocol === 'https:' ? url : null;
  } catch { return null; }
}
let announcementLoadInFlight = null;
let lastAnnouncementLoadAt = 0;
async function loadPublicAnnouncements(force = false) {
  const banner = document.getElementById('newsBanner');
  if (!banner || !COUNCIL_API_URL) return;
  if (!force && lastAnnouncementLoadAt && Date.now() - lastAnnouncementLoadAt < 12000) return;
  if (announcementLoadInFlight) return announcementLoadInFlight;
  announcementLoadInFlight = (async () => {
  try {
    const result = await apiFetch(COUNCIL_API_URL, { action: 'publicAnnouncements' });
    lastAnnouncementLoadAt = Date.now();
    const posts = result.announcements || [];
    if (!posts.length) return;
    const list = document.createElement('div');
    list.className = 'news-post-list';
    posts.forEach((post) => {
      const article = document.createElement('article');
      article.className = 'news-post-card';
      const meta = document.createElement('div');
      meta.className = 'news-post-meta';
      const tag = document.createElement('span');
      tag.className = 'news-tag';
      tag.textContent = 'ข่าวจากสภา';
      const date = document.createElement('time');
      date.textContent = post.date || '';
      meta.append(tag, date);
      const heading = document.createElement('h3');
      heading.textContent = post.title || '';
      const content = document.createElement('p');
      renderPostText(content, post.content || '');
      article.append(meta, heading, content);
      const safeImageUrl = parsePublicHttpUrl(post.imageUrl);
      const inlineImageData = /^data:image\/(jpeg|jpg|png|webp|gif|avif);base64,/i.test(String(post.imageDataUrl || post.imageUrl || '')) ? (post.imageDataUrl || post.imageUrl) : '';
      const hasDeferredImage = Boolean(post.hasImage && (post.imageId || post.id));
      if (safeImageUrl || inlineImageData || hasDeferredImage) {
        const image = document.createElement('img');
        image.className = 'announcement-image';
        image.hidden = true;
        image.alt = 'รูปภาพประกาศ';
        image.loading = 'eager';
        image.decoding = 'async';
        image.referrerPolicy = 'no-referrer';
        image.tabIndex = 0;
        image.setAttribute('role', 'button');
        image.setAttribute('aria-label', `เปิดรูปประกาศขนาดเต็ม: ${post.title || ''}`);
        image.addEventListener('click', () => openPublicPostImage(image));
        image.addEventListener('keydown', event => {
          if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openPublicPostImage(image); }
        });
        article.append(image);

        let imageLink = null;
        if (safeImageUrl) {
          imageLink = document.createElement('a');
          imageLink.className = 'announcement-image-link';
          imageLink.href = safeImageUrl.href;
          imageLink.target = '_blank';
          imageLink.rel = 'noopener noreferrer';
          imageLink.textContent = 'เปิดดูรูปภาพประกาศ ↗';
          imageLink.hidden = true;
          article.append(imageLink);
        }
        image.addEventListener('error', () => {
          image.hidden = true;
          if (imageLink) imageLink.hidden = false;
        });
        image.addEventListener('load', () => {
          if (image.naturalWidth > 0) {
            image.hidden = false;
            if (imageLink) imageLink.hidden = true;
          } else {
            image.hidden = true;
            if (imageLink) imageLink.hidden = false;
          }
        });

        if (inlineImageData) {
          image.src = inlineImageData;
        } else if (hasDeferredImage) {
          apiFetch(COUNCIL_API_URL, { action: 'publicAnnouncementImage', id: post.imageId || post.id })
            .then(imageResult => {
              if (/^data:image\/(jpeg|jpg|png|webp|gif|avif);base64,/i.test(String(imageResult.dataUrl || ''))) {
                image.src = imageResult.dataUrl;
              } else {
                image.remove();
                if (imageLink) imageLink.hidden = false;
              }
            })
            .catch(() => {
              image.remove();
              if (imageLink) imageLink.hidden = false;
            });
        } else {
          const imageId = safeImageUrl.searchParams.get('id');
          if (imageId) {
            apiFetch(COUNCIL_API_URL, { action: 'publicAnnouncementImage', id: imageId })
              .then(imageResult => {
                if (/^data:image\/(jpeg|jpg|png|webp|gif|avif);base64,/i.test(String(imageResult.dataUrl || ''))) {
                  image.src = imageResult.dataUrl;
                } else {
                  image.remove();
                  if (imageLink) imageLink.hidden = false;
                }
              })
              .catch(() => {
                image.remove();
                if (imageLink) imageLink.hidden = false;
              });
          } else {
            image.src = safeImageUrl.href;
          }
        }
      }
      const links = Array.isArray(post.links) ? post.links : String(post.links || '').split(/[\n,]+/);
      links.map(value => parsePublicHttpUrl(value)?.href || '').filter(Boolean).forEach((url, index) => {
        const link = document.createElement('a'); link.className = 'announcement-attachment-link'; link.href = url; link.textContent = `เปิดลิงก์แนบ ${index + 1} ↗`; link.target = '_blank'; link.rel = 'noopener noreferrer'; article.append(link);
      });
      list.append(article);
    });
    banner.replaceChildren(list);
    banner.classList.add('news-posts-live');
  } catch (error) {
    // หากระบบประกาศยังไม่พร้อม ให้แสดงข้อความอธิบายเริ่มต้นต่อไป
  } finally {
    announcementLoadInFlight = null;
  }
  })();
  return announcementLoadInFlight;
}
loadPublicAnnouncements(true);
window.addEventListener('storage', (event) => {
  if (!event.key || event.key === 'council-staging-policies-v1') loadPublicPolicies(true);
  if (!event.key || event.key === 'council-staging-announcements-v1') loadPublicAnnouncements(true);
});
window.addEventListener('focus', () => {
  loadPublicPolicies(false);
  loadPublicAnnouncements(false);
});

function renderPostText(container, text) {
  String(text || '').split(/(https?:\/\/[^\s]+)/g).forEach((part) => {
    if (!/^https?:\/\//i.test(part)) { container.append(document.createTextNode(part)); return; }
    const rawUrl = part.replace(/[),.!?\]]+$/g, '');
    const parsed = parsePublicHttpUrl(rawUrl);
    if (!parsed) { container.append(document.createTextNode(part)); return; }
    const link = document.createElement('a'); link.href = parsed.href; link.textContent = rawUrl; link.target = '_blank'; link.rel = 'noopener noreferrer';
    container.append(link, document.createTextNode(part.slice(rawUrl.length)));
  });
}

// ส่งข้อมูลไประบบหลังพร้อม timeout และข้อความแจ้งเตือนที่เข้าใจง่าย
async function apiFetch(url, payload) {
  if (!url) throw new Error('ยังไม่ได้ตั้งค่า URL ของระบบ Google Apps Script ใน config.js');
  try {
    const result = await window.councilApi(payload);
    if (!result || !result.ok) throw new Error(result?.error || 'ระบบไม่สามารถดำเนินการได้');
    return result;
  } catch (error) {
    throw error;
  }
}

const anonymousCheckbox = document.getElementById('anonymous');
const contactFields = document.getElementById('contactFields');
const complaintForm = document.getElementById('complaintForm');
const feedback = document.getElementById('formFeedback');
const menuToggle = document.querySelector('.menu-toggle');
const navLinks = document.querySelector('.nav-menu') || document.querySelector('.nav-links');

if (anonymousCheckbox && contactFields) {
  anonymousCheckbox.addEventListener('change', () => {
    contactFields.classList.toggle('hidden', anonymousCheckbox.checked);
  });
}

const setMobileMenuOpen = (open) => {
  if (!navLinks || !menuToggle) return;
  navLinks.classList.toggle('open', open);
  menuToggle.setAttribute('aria-expanded', String(open));
  menuToggle.setAttribute('aria-label', open ? 'ปิดเมนู' : 'เปิดเมนู');
};

menuToggle?.addEventListener('click', (event) => {
  event.stopPropagation();
  const nextOpen = !navLinks?.classList.contains('open');
  setMobileMenuOpen(nextOpen);
});

navLinks?.querySelectorAll('a').forEach((link) => link.addEventListener('click', () => {
  setMobileMenuOpen(false);
}));

document.addEventListener('click', (event) => {
  if (!navLinks?.classList.contains('open')) return;
  const target = event.target;
  if (navLinks.contains(target) || menuToggle?.contains(target)) return;
  setMobileMenuOpen(false);
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && navLinks?.classList.contains('open')) {
    setMobileMenuOpen(false);
    menuToggle?.focus();
  }
});

// Anonymous visitor analytics ping (no login required, throttled to protect quota)
(() => {
  if (!COUNCIL_API_URL || typeof window.councilApi !== 'function') return;
  try {
    const cachedCfg = JSON.parse(localStorage.getItem(window.COUNCIL_ENVIRONMENT === 'staging' ? 'council-staging-dev-config-v1' : 'council-public-sys-config-v1') || 'null');
    if (cachedCfg?.features?.analytics === false) return;
    const idKey = 'council-anon-visitor-id';
    let visitorId = localStorage.getItem(idKey) || '';
    if (!/^[A-Za-z0-9_-]{8,80}$/.test(visitorId)) {
      visitorId = crypto.randomUUID ? crypto.randomUUID() : `v-${Date.now()}-${Math.random().toString(16).slice(2)}`;
      localStorage.setItem(idKey, visitorId);
    }
    const page = (window.location.pathname.split('/').pop() || 'index.html').slice(0, 60);
    const pingKey = `council-visit-ping-${page}`;
    const lastPing = Number(sessionStorage.getItem(pingKey) || '0');
    const throttleMs = window.COUNCIL_ENVIRONMENT === 'staging' ? 15000 : 180000;
    if (Date.now() - lastPing < throttleMs) return;
    sessionStorage.setItem(pingKey, String(Date.now()));
    window.councilApi({ action: 'trackVisit', visitorId, page }).catch(() => {});
  } catch { /* Silent when storage is restricted */ }
})();

// Reveal animations on scroll
const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
if (!prefersReducedMotion && 'IntersectionObserver' in window) {
  document.querySelectorAll('.reveal').forEach((element) => {
    element.classList.add('will-reveal');
  });
  const revealObserver = new IntersectionObserver((entries, observer) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -28px 0px' });
  document.querySelectorAll('.reveal.will-reveal').forEach((element) => revealObserver.observe(element));
}

// Counter animation
const countTargets = document.querySelectorAll('[data-count-to]');
if (prefersReducedMotion || !('IntersectionObserver' in window)) {
  countTargets.forEach((element) => { element.textContent = element.dataset.countTo; });
} else {
  countTargets.forEach((element) => { element.textContent = '0'; });
  const countObserver = new IntersectionObserver((entries, observer) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      const element = entry.target;
      const target = Number(element.dataset.countTo);
      const duration = 850;
      let startTime = 0;
      const tick = (time) => {
        if (!startTime) startTime = time;
        const progress = Math.min((time - startTime) / duration, 1);
        const eased = 1 - Math.pow(1 - progress, 3);
        element.textContent = String(Math.round(target * eased));
        if (progress < 1) window.requestAnimationFrame(tick);
      };
      window.requestAnimationFrame(tick);
      observer.unobserve(element);
    });
  }, { threshold: 0.5 });
  countTargets.forEach((element) => countObserver.observe(element));
}

// Active navigation highlight (hash links only)
if ('IntersectionObserver' in window) {
  const sectionObserver = new IntersectionObserver((entries) => entries.forEach((entry) => {
    if (!entry.isIntersecting) return;
    const current = document.querySelector(`.nav-menu a.nav-item[href="#${entry.target.id}"]`) ||
                    document.querySelector(`.nav-links a[href="#${entry.target.id}"]`);
    if (!current) return;
    document.querySelectorAll('.nav-menu .nav-item[href^="#"], .nav-links a[href^="#"]').forEach((link) => {
      const active = link === current;
      link.classList.toggle('active', active);
      link.classList.toggle('is-current', active);
      if (active) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
  }), { rootMargin: '-32% 0px -58% 0px' });
  document.querySelectorAll('main section[id]').forEach((section) => sectionObserver.observe(section));
}

// Form Submission handling with multi-layer anti-spam protection
const feedbackFormLoadedAt = { value: Date.now() };
const FEEDBACK_COOLDOWN_KEY = 'council-feedback-cooldown-until';
const FEEDBACK_COOLDOWN_MS = 10000;

function getFeedbackDeviceId() {
  try {
    const idKey = 'council-anon-visitor-id';
    let id = localStorage.getItem(idKey) || '';
    if (!/^[A-Za-z0-9_-]{8,80}$/.test(id)) {
      id = crypto.randomUUID ? crypto.randomUUID() : `v-${Date.now()}-${Math.random().toString(16).slice(2)}`;
      localStorage.setItem(idKey, id);
    }
    return id;
  } catch {
    return `v-${Date.now()}`;
  }
}

function validateFeedbackContent(title, detail) {
  if (!title || !detail) return 'กรุณากรอกหัวข้อและรายละเอียดให้ครบ';
  if (/(.)\1{9,}/.test(title) || /(.)\1{9,}/.test(detail)) {
    return 'ตรวจพบการพิมพ์ตัวอักษรซ้ำผิดปกติ กรุณากรอกข้อความตามจริง';
  }
  const urlCount = (detail.match(/https?:\/\/[^\s]+/gi) || []).length;
  if (urlCount > 3) return 'เพื่อป้องกันสแปม กรุณาแนบลิงก์ไม่เกิน 3 ลิงก์ต่อ 1 เรื่อง';
  return '';
}

complaintForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!feedback) return;
  const submitButton = complaintForm.querySelector('button[type="submit"]');

  if (!COUNCIL_API_URL) {
    feedback.textContent = 'ยังไม่ได้ตั้งค่า URL ของระบบรับข้อเสนอแนะ กรุณาติดต่อผู้ดูแลระบบ';
    feedback.className = 'form-status error';
    return;
  }

  // Layer 1: Client-side per-device 60s cooldown
  try {
    const cooldownUntil = Number(localStorage.getItem(FEEDBACK_COOLDOWN_KEY) || '0');
    const remainSec = Math.ceil((cooldownUntil - Date.now()) / 1000);
    if (remainSec > 0) {
      feedback.textContent = `เพื่อป้องกันการส่งข้อความซ้ำ กรุณารออีก ${remainSec} วินาทีก่อนส่งเรื่องถัดไป`;
      feedback.className = 'form-status error';
      return;
    }
  } catch {}

  const data = Object.fromEntries(new FormData(complaintForm).entries());
  data.anonymous = anonymousCheckbox?.checked ?? true;
  const title = String(data.title || '').trim();
  const detail = String(data.detail || '').trim();

  // Layer 2: Input quality & anti-gibberish/link-spam validation
  const validationError = validateFeedbackContent(title, detail);
  if (validationError) {
    feedback.textContent = validationError;
    feedback.className = 'form-status error';
    return;
  }

  // Layer 3: Minimum human fill-time check (stops instant automated bots)
  const elapsedMs = Date.now() - feedbackFormLoadedAt.value;
  if (elapsedMs < 2500) {
    feedback.textContent = 'กรุณาตรวจสอบข้อความอีกครั้งแล้วกดส่งใหม่อีกครั้ง';
    feedback.className = 'form-status error';
    return;
  }

  submitButton.disabled = true;
  feedback.textContent = 'กำลังส่งข้อมูล…';
  feedback.className = 'form-status';
  try {
    await apiFetch(COUNCIL_API_URL, {
      action: 'submit',
      ...data,
      deviceId: getFeedbackDeviceId(),
      elapsedMs
    });
    try { localStorage.setItem(FEEDBACK_COOLDOWN_KEY, String(Date.now() + FEEDBACK_COOLDOWN_MS)); } catch {}
    feedbackFormLoadedAt.value = Date.now();
    feedback.textContent = window.COUNCIL_ENVIRONMENT === 'staging'
      ? 'บันทึกข้อมูลไว้ในเว็บทดลองบนเบราว์เซอร์เครื่องนี้แล้ว ไม่ได้ส่งให้สภาจริง'
      : 'ได้รับข้อมูลเรียบร้อยแล้ว ขอบคุณที่ร่วมเป็นเสียงสำคัญในการพัฒนาโรงเรียน';
    feedback.className = 'form-status success';
    complaintForm.reset();
    if (contactFields) contactFields.classList.add('hidden');
  } catch (error) {
    feedback.textContent = error.message || 'เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง';
    feedback.className = 'form-status error';
  } finally {
    submitButton.disabled = false;
  }
});
