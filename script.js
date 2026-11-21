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

async function loadPublicPolicies() {
  const container = document.getElementById('policyList');
  if (!container || !COUNCIL_API_URL) return;
  try {
    const result = await apiFetch(COUNCIL_API_URL, { action: 'publicPolicies' });
    const policies = result.policies || [];
    if (!policies.length) {
      container.innerHTML = '<p class="policy-empty">นโยบายที่เผยแพร่จะแสดงที่นี่</p>';
      return;
    }
    const cards = document.createElement('div');
    cards.className = 'policy-cards';
    policies.forEach((policy, index) => {
      const card = document.createElement('article');
      card.className = 'policy-card';
      if (/^data:image\/(jpeg|png|webp);base64,/i.test(String(policy.imageDataUrl || ''))) {
        const image = document.createElement('img');
        image.className = 'policy-card-image';
        image.src = policy.imageDataUrl;
        image.alt = `ภาพประกอบนโยบาย: ${policy.title || ''}`;
        image.loading = 'lazy';
        image.tabIndex = 0;
        image.setAttribute('role', 'button');
        image.setAttribute('aria-label', `ขยายภาพนโยบาย: ${policy.title || ''}`);
        image.addEventListener('click', () => openPublicPostImage(image));
        image.addEventListener('keydown', event => {
          if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openPublicPostImage(image); }
        });
        card.append(image);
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
  }
}
loadPublicPolicies();

// ประกาศที่เผยแพร่จากหน้าผู้ดูแลจะแสดงตรงส่วนข่าวสารนี้โดยอัตโนมัติ
async function loadPublicAnnouncements() {
  const banner = document.getElementById('newsBanner');
  if (!banner || !COUNCIL_API_URL) return;
  try {
    const result = await apiFetch(COUNCIL_API_URL, { action: 'publicAnnouncements' });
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
      if (/^https?:\/\//i.test(String(post.imageUrl || ''))) {
        const image = document.createElement('img');
        image.className = 'announcement-image';
        image.alt = 'รูปภาพประกาศ';
        image.loading = 'lazy';
        image.referrerPolicy = 'no-referrer';
        image.tabIndex = 0;
        image.setAttribute('role', 'button');
        image.setAttribute('aria-label', `เปิดรูปประกาศขนาดเต็ม: ${post.title || ''}`);
        image.addEventListener('click', () => openPublicPostImage(image));
        image.addEventListener('keydown', event => {
          if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openPublicPostImage(image); }
        });

        const imageLink = document.createElement('a');
        imageLink.className = 'announcement-image-link';
        imageLink.href = post.imageUrl;
        imageLink.target = '_blank';
        imageLink.rel = 'noopener noreferrer';
        imageLink.textContent = 'เปิดดูรูปภาพประกาศ ↗';
        imageLink.hidden = true;

        const originalUrl = new URL(post.imageUrl);
        const imageId = originalUrl.searchParams.get('id');
        image.addEventListener('error', () => {
          image.hidden = true;
          imageLink.hidden = false;
        });
        image.addEventListener('load', () => {
          image.hidden = false;
          imageLink.hidden = true;
        });
        imageLink.href = originalUrl.toString();
        article.append(image, imageLink);
        if (/^data:image\/(jpeg|png|webp);base64,/i.test(String(post.imageDataUrl || ''))) {
          image.src = post.imageDataUrl;
        } else if (imageId) {
          apiFetch(COUNCIL_API_URL, { action: 'publicAnnouncementImage', id: imageId })
            .then((imageResult) => { image.src = imageResult.dataUrl; })
            .catch(() => { imageLink.hidden = false; });
        } else {
          imageLink.hidden = false;
        }
      }
      const links = Array.isArray(post.links) ? post.links : String(post.links || '').split(/[\n,]+/);
      links.map(value => String(value || '').trim()).filter(value => /^https?:\/\//i.test(value)).forEach((url, index) => {
        const link = document.createElement('a'); link.className = 'announcement-attachment-link'; link.href = url; link.textContent = `เปิดลิงก์แนบ ${index + 1} ↗`; link.target = '_blank'; link.rel = 'noopener noreferrer'; article.append(link);
      });
      list.append(article);
    });
    banner.replaceChildren(list);
    banner.classList.add('news-posts-live');
  } catch (error) {
    // หากระบบประกาศยังไม่พร้อม ให้แสดงข้อความอธิบายเริ่มต้นต่อไป
  }
}
loadPublicAnnouncements();

function renderPostText(container, text) {
  String(text || '').split(/(https?:\/\/[^\s]+)/g).forEach((part) => {
    if (!/^https?:\/\//i.test(part)) { container.append(document.createTextNode(part)); return; }
    const url = part.replace(/[),.!?\]]+$/g, '');
    const link = document.createElement('a'); link.href = url; link.textContent = url; link.target = '_blank'; link.rel = 'noopener noreferrer';
    container.append(link, document.createTextNode(part.slice(url.length)));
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

menuToggle?.addEventListener('click', () => {
  const open = navLinks?.classList.toggle('open') ?? false;
  menuToggle.setAttribute('aria-expanded', String(open));
});

navLinks?.querySelectorAll('a').forEach((link) => link.addEventListener('click', () => {
  navLinks.classList.remove('open');
  menuToggle?.setAttribute('aria-expanded', 'false');
}));

menuToggle?.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    navLinks?.classList.remove('open');
    menuToggle.setAttribute('aria-expanded', 'false');
  }
});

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

// Active navigation highlight
if ('IntersectionObserver' in window) {
  const sectionObserver = new IntersectionObserver((entries) => entries.forEach((entry) => {
    if (!entry.isIntersecting) return;
    const current = document.querySelector(`.nav-menu a[href="#${entry.target.id}"]`) ||
                    document.querySelector(`.nav-links a[href="#${entry.target.id}"]`);
    if (!current) return;
    document.querySelectorAll('.nav-menu .nav-item, .nav-links a[href^="#"]').forEach((link) => {
      link.classList.toggle('active', link === current);
      link.classList.toggle('is-current', link === current);
    });
  }), { rootMargin: '-32% 0px -58% 0px' });
  document.querySelectorAll('main section[id]').forEach((section) => sectionObserver.observe(section));
}

// Form Submission handling
complaintForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!feedback) return;
  const submitButton = complaintForm.querySelector('button[type="submit"]');

  if (!COUNCIL_API_URL) {
    feedback.textContent = 'ยังไม่ได้ตั้งค่า URL ของระบบรับข้อเสนอแนะ กรุณาติดต่อผู้ดูแลระบบ';
    feedback.className = 'form-status error';
    return;
  }

  submitButton.disabled = true;
  feedback.textContent = 'กำลังส่งข้อมูล…';
  feedback.className = 'form-status';
  const data = Object.fromEntries(new FormData(complaintForm).entries());
  data.anonymous = anonymousCheckbox?.checked ?? true;
  try {
    const result = await apiFetch(COUNCIL_API_URL, { action: 'submit', ...data });
    feedback.textContent = 'ได้รับข้อมูลเรียบร้อยแล้ว ขอบคุณที่ร่วมเป็นเสียงสำคัญในการพัฒนาโรงเรียน';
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
