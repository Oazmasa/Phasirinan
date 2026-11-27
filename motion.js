(() => {
  const progressBar = document.getElementById('scrollProgress');
  let frame = 0;

  // Scroll Progress
  const updateProgress = () => {
    if (!progressBar) return;
    const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
    const progress = maxScroll > 0 ? Math.min(1, Math.max(0, window.scrollY / maxScroll)) : 0;
    progressBar.style.transform = `scaleX(${progress})`;
  };

  const scheduleProgress = () => {
    if (frame) return;
    frame = window.requestAnimationFrame(() => {
      updateProgress();
      frame = 0;
    });
  };

  updateProgress();
  window.addEventListener('scroll', scheduleProgress, { passive: true });
  window.addEventListener('resize', scheduleProgress, { passive: true });
  window.addEventListener('pageshow', scheduleProgress);

  // =========================================================================
  // Cinematic Video Loop with Fade-In / Fade-Out Logic via requestAnimationFrame
  // Specifications:
  // - Continuously monitor currentTime and duration via requestAnimationFrame
  // - Fade in over 0.5s at the start (opacity 0 to 1)
  // - Fade out over 0.5s before the end (opacity 1 to 0)
  // - On ended: set opacity 0, wait 100ms, currentTime = 0, play()
  // =========================================================================
  const heroVideo = document.getElementById('heroVideo');

  if (heroVideo) {
    const FADE_DURATION = 0.5; // seconds
    let isLooping = false;
    let videoAnimFrame = 0;

    const monitorVideoFade = () => {
      videoAnimFrame = 0;
      if (document.hidden || heroVideo.paused || isLooping) return;
      if (heroVideo.duration && !heroVideo.paused && !isLooping) {
        const currentTime = heroVideo.currentTime;
        const duration = heroVideo.duration;

        let opacity = 1;

        if (currentTime < FADE_DURATION) {
          // Fade in over 0.5s at the start (opacity 0 to 1)
          opacity = Math.max(0, Math.min(1, currentTime / FADE_DURATION));
        } else if (duration - currentTime < FADE_DURATION) {
          // Fade out over 0.5s before the end (opacity 1 to 0)
          opacity = Math.max(0, Math.min(1, (duration - currentTime) / FADE_DURATION));
        } else {
          opacity = 1;
        }

        heroVideo.style.opacity = String(opacity);
      }

      videoAnimFrame = window.requestAnimationFrame(monitorVideoFade);
    };

    const startVideoMonitor = () => {
      if (!videoAnimFrame && !document.hidden && !heroVideo.paused && !isLooping) {
        videoAnimFrame = window.requestAnimationFrame(monitorVideoFade);
      }
    };
    const stopVideoMonitor = () => {
      if (videoAnimFrame) window.cancelAnimationFrame(videoAnimFrame);
      videoAnimFrame = 0;
    };
    heroVideo.addEventListener('play', startVideoMonitor);
    heroVideo.addEventListener('pause', stopVideoMonitor);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) stopVideoMonitor();
      else startVideoMonitor();
    });

    // On ended event: set opacity to 0, wait 100ms, reset currentTime = 0, then play() again
    heroVideo.addEventListener('ended', () => {
      isLooping = true;
      stopVideoMonitor();
      heroVideo.style.opacity = '0';

      setTimeout(() => {
        heroVideo.currentTime = 0;
        const playPromise = heroVideo.play();
        if (playPromise !== undefined) {
          playPromise
            .then(() => {
              isLooping = false;
              startVideoMonitor();
            })
            .catch(() => {
              isLooping = false;
            });
        } else {
          isLooping = false;
          startVideoMonitor();
        }
      }, 100);
    });

    // Start video playback
    heroVideo.style.opacity = '0';
    const initPlay = heroVideo.play();
    if (initPlay !== undefined) {
      initPlay
        .then(() => {
              startVideoMonitor();
        })
        .catch(() => {
          // Fallback if browser requires interaction
          window.addEventListener(
            'pointerdown',
            () => {
              heroVideo.play().then(() => {
              startVideoMonitor();
              });
            },
            { once: true }
          );
        });
    }
  }

  // =========================================================================
  // Full-Page Dreamy Silver Bokeh, Floating Stardust & 4-Point Sparkle Canvas
  // Gives the whole website a soft glowing mist & glittering stardust feel.
  // =========================================================================
  const starCanvas = document.getElementById('ambientStarfield') || document.getElementById('heroStarfield');
  if (starCanvas && starCanvas.getContext) {
    const ctx = starCanvas.getContext('2d');
    let width = 0;
    let height = 0;
    let dpr = 1;
    let particles = [];
    let bokehs = [];
    let pointerX = 0;
    let pointerY = 0;
    let targetX = 0;
    let targetY = 0;
    let starRaf = 0;

    const buildStars = () => {
      width = Math.max(320, Math.round(window.innerWidth));
      height = Math.max(420, Math.round(window.innerHeight));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      starCanvas.width = Math.round(width * dpr);
      starCanvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Soft dreamy glowing bokeh orbs ("ฟุ้ง ๆ")
      const bokehCount = Math.min(26, Math.max(14, Math.round(width / 75)));
      bokehs = Array.from({ length: bokehCount }, (_, idx) => ({
        x: Math.random() * width,
        y: Math.random() * height,
        r: Math.random() * 44 + 18,
        depth: Math.random() * 0.6 + 0.15,
        phase: Math.random() * Math.PI * 2,
        speed: Math.random() * 0.008 + 0.004,
        driftY: -(Math.random() * 0.16 + 0.05),
        driftX: (Math.random() - 0.5) * 0.12,
        hue: idx % 3 === 0 ? '218, 232, 255' : idx % 3 === 1 ? '200, 196, 255' : '242, 246, 255'
      }));

      // Floating luminous stardust flecks & 4-point diamond glints ("ฟริ้ง ๆ / สะเก็ดฟุ้ง ๆ")
      const count = Math.min(135, Math.max(65, Math.round((width * height) / 9800)));
      particles = Array.from({ length: count }, (_, idx) => ({
        x: Math.random() * width,
        y: Math.random() * height,
        r: Math.random() * 1.65 + 0.4,
        depth: Math.random() * 1.0 + 0.2,
        phase: Math.random() * Math.PI * 2,
        speed: Math.random() * 0.028 + 0.01,
        driftY: -(Math.random() * 0.24 + 0.07),
        driftX: (Math.random() - 0.5) * 0.14,
        swayAmp: Math.random() * 0.35 + 0.1,
        sparkle: idx % 6 === 0,
        hue: idx % 3 === 0 ? '220, 234, 255' : idx % 3 === 1 ? '255, 255, 255' : '204, 210, 255'
      }));
    };

    const drawFourPointStar = (x, y, size, alpha, color) => {
      ctx.save();
      ctx.translate(x, y);
      // Soft halo around sparkle
      const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, size * 1.35);
      glow.addColorStop(0, `rgba(${color}, ${(alpha * 0.55).toFixed(3)})`);
      glow.addColorStop(1, `rgba(${color}, 0)`);
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, size * 1.35, 0, Math.PI * 2);
      ctx.fill();

      // Crisp 4-point star glint
      ctx.fillStyle = `rgba(${color}, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(0, -size);
      ctx.quadraticCurveTo(0, 0, size, 0);
      ctx.quadraticCurveTo(0, 0, 0, size);
      ctx.quadraticCurveTo(0, 0, -size, 0);
      ctx.quadraticCurveTo(0, 0, 0, -size);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    const renderStars = () => {
      starRaf = 0;
      if (document.hidden) return;
      pointerX += (targetX - pointerX) * 0.04;
      pointerY += (targetY - pointerY) * 0.04;
      ctx.clearRect(0, 0, width, height);

      // 1. Dreamy soft bokeh glows
      for (let i = 0; i < bokehs.length; i += 1) {
        const b = bokehs[i];
        b.phase += b.speed;
        b.x += b.driftX + Math.sin(b.phase) * 0.08;
        b.y += b.driftY;
        if (b.y < -b.r * 2) { b.y = height + b.r * 2; b.x = Math.random() * width; }
        if (b.x < -b.r * 2) b.x = width + b.r * 2;
        if (b.x > width + b.r * 2) b.x = -b.r * 2;

        const pulse = 0.04 + 0.055 * (0.5 + 0.5 * Math.sin(b.phase));
        const bx = b.x + pointerX * b.depth * 24;
        const by = b.y + pointerY * b.depth * 18;
        const grad = ctx.createRadialGradient(bx, by, 0, bx, by, b.r);
        grad.addColorStop(0, `rgba(${b.hue}, ${pulse.toFixed(3)})`);
        grad.addColorStop(0.55, `rgba(${b.hue}, ${(pulse * 0.42).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${b.hue}, 0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(bx, by, b.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // 2. Floating stardust flecks & glittering 4-point sparkles
      for (let i = 0; i < particles.length; i += 1) {
        const s = particles[i];
        s.phase += s.speed;
        s.x += s.driftX + Math.sin(s.phase * 0.7) * s.swayAmp;
        s.y += s.driftY;
        if (s.y < -16) { s.y = height + 16; s.x = Math.random() * width; }
        if (s.x < -16) s.x = width + 16;
        if (s.x > width + 16) s.x = -16;

        const twinkle = 0.22 + 0.78 * (0.5 + 0.5 * Math.sin(s.phase));
        const px = s.x + pointerX * s.depth * 18;
        const py = s.y + pointerY * s.depth * 12;

        if (s.sparkle) {
          const size = (4.8 + s.r * 4.2) * (0.62 + 0.38 * twinkle);
          drawFourPointStar(px, py, size, twinkle * 0.92, s.hue);
        } else {
          // Soft glowing stardust fleck
          const halo = ctx.createRadialGradient(px, py, 0, px, py, s.r * 3.4);
          halo.addColorStop(0, `rgba(${s.hue}, ${(twinkle * 0.9).toFixed(3)})`);
          halo.addColorStop(0.45, `rgba(${s.hue}, ${(twinkle * 0.32).toFixed(3)})`);
          halo.addColorStop(1, `rgba(${s.hue}, 0)`);
          ctx.fillStyle = halo;
          ctx.beginPath();
          ctx.arc(px, py, s.r * 3.4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      starRaf = window.requestAnimationFrame(renderStars);
    };

    const startStars = () => {
      if (!starRaf && !document.hidden) starRaf = window.requestAnimationFrame(renderStars);
    };

    buildStars();
    startStars();
    window.addEventListener('resize', buildStars, { passive: true });
    window.addEventListener('pointermove', (e) => {
      targetX = (e.clientX / window.innerWidth - 0.5) * 2;
      targetY = (e.clientY / window.innerHeight - 0.5) * 2;
    }, { passive: true });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && starRaf) {
        window.cancelAnimationFrame(starRaf);
        starRaf = 0;
      } else {
        startStars();
      }
    });
  }

  // =========================================================================
  // Committee Portrait Scroll Scale-Up Pop Animation (team.html)
  // Scales committee cards & photos smoothly from small to full size on scroll.
  // =========================================================================
  const reduceMotion = false;
  const committeeGrids = document.querySelectorAll('.committee-grid');

  if (committeeGrids.length && !reduceMotion && 'IntersectionObserver' in window) {
    const popObserver = new IntersectionObserver(
      (entries, observer) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add('pop-in');
          observer.unobserve(entry.target);
        });
      },
      { threshold: 0.14, rootMargin: '0px 0px -36px 0px' }
    );

    const bindGridCards = (grid) => {
      const columns = Math.max(1, getComputedStyle(grid).gridTemplateColumns.split(' ').length);
      grid.querySelectorAll('.committee-card:not(.pop-ready)').forEach((card, index) => {
        const delay = (index % columns) * 65;
        card.style.setProperty('--pop-delay', `${delay}ms`);
        card.classList.add('pop-ready');
        popObserver.observe(card);
      });
    };

    committeeGrids.forEach((grid) => {
      bindGridCards(grid);
      const watcher = new MutationObserver(() => bindGridCards(grid));
      watcher.observe(grid, { childList: true });
    });
  }

  // =========================================================================
  // Signature Button Effects: Magnetic Pull + Cursor Spotlight + Click Ripple
  // =========================================================================
  const interactiveBtnSelector =
    '.hero-primary-btn, .hero-secondary-btn, .nav-cta-btn, .submit-btn, .button-dark, .button-light, .admin-primary-button, .admin-secondary-button';
  const magneticSelectors = '.hero-primary-btn, .nav-cta-btn, .button-dark, .button-light, .admin-primary-button';

  if (!reduceMotion) {
    const finePointer = window.matchMedia('(pointer: fine)').matches;

    document.addEventListener('pointermove', (event) => {
      if (!finePointer) return;
      const btn = event.target.closest?.(interactiveBtnSelector);
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const relX = event.clientX - rect.left;
      const relY = event.clientY - rect.top;
      btn.style.setProperty('--mx', `${relX.toFixed(1)}px`);
      btn.style.setProperty('--my', `${relY.toFixed(1)}px`);
      if (btn.matches(magneticSelectors) && !btn.disabled) {
        const dx = ((relX - rect.width / 2) / (rect.width / 2)) * 4;
        const dy = ((relY - rect.height / 2) / (rect.height / 2)) * 3;
        btn.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(1.03)`;
      }
    }, { passive: true });

    document.addEventListener('pointerout', (event) => {
      const btn = event.target.closest?.(magneticSelectors);
      if (!btn || btn.contains(event.relatedTarget)) return;
      btn.style.transform = '';
    }, { passive: true });

    document.addEventListener('pointerdown', (event) => {
      const btn = event.target.closest?.(interactiveBtnSelector);
      if (!btn || btn.disabled) return;
      const rect = btn.getBoundingClientRect();
      const size = Math.max(rect.width, rect.height);
      const ripple = document.createElement('span');
      ripple.className = 'btn-ripple';
      ripple.style.width = `${size}px`;
      ripple.style.height = `${size}px`;
      ripple.style.left = `${event.clientX - rect.left}px`;
      ripple.style.top = `${event.clientY - rect.top}px`;
      btn.appendChild(ripple);
      ripple.addEventListener('animationend', () => ripple.remove(), { once: true });
    }, { passive: true });
  }

  // =========================================================================
  // Cinematic Scroll-Reveal Unveil (Text, Cards & Image Curtain Reveal)
  // Automatically watches dynamic Policy, News & Event lists via MutationObserver
  // =========================================================================
  if (!reduceMotion && 'IntersectionObserver' in window) {
    const srObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('sr-visible');
          } else if (!entry.target.classList.contains('sr-media') && entry.boundingClientRect.top > window.innerHeight * 0.92) {
            entry.target.classList.remove('sr-visible');
          }
        });
      },
      { threshold: 0.04, rootMargin: '40px 0px 40px 0px' }
    );

    const itemSelector = [
      '.section-kicker',
      '.about-lead h1',
      '.about-lead h2',
      '.lead-text',
      '.section-heading',
      '.policy-card',
      '.news-banner',
      '.news-post-card',
      '.public-event-card',
      '.team-card-banner',
      '.voice-info h1',
      '.voice-info h2',
      '.voice-desc',
      '.privacy-badge',
      '.form-wrapper',
      '.directory-heading'
    ].join(', ');

    const mediaSelector = '.policy-card-image, .announcement-image';

    const bindScrollReveal = (root = document) => {
      const items = root.querySelectorAll(itemSelector);
      items.forEach((el, idx) => {
        if (el.classList.contains('sr-item') || el.classList.contains('sr-visible')) return;
        const groupIndex = el.parentElement
          ? Array.from(el.parentElement.children).indexOf(el)
          : idx;
        const delay = Math.min(Math.max(0, groupIndex) * 75, 260);
        el.style.setProperty('--sr-delay', `${delay}ms`);
        el.classList.add('sr-item');
        srObserver.observe(el);
        // Safety fallback so dynamically added items already in view never stay hidden
        const rect = el.getBoundingClientRect();
        if (rect.top < window.innerHeight + 60) {
          requestAnimationFrame(() => el.classList.add('sr-visible'));
        }
      });

      const medias = root.querySelectorAll(mediaSelector);
      medias.forEach((img, idx) => {
        if (img.classList.contains('sr-media') || img.classList.contains('sr-visible')) return;
        img.style.setProperty('--sr-delay', `${Math.min(idx * 60, 180)}ms`);
        img.classList.add('sr-media');
        srObserver.observe(img);
        // Always ensure images become 100% crisp even if tall or loaded lazily
        const showImg = () => img.classList.add('sr-visible');
        if (img.complete) requestAnimationFrame(showImg);
        else img.addEventListener('load', showImg, { once: true });
        setTimeout(showImg, 700);
      });
    };

    bindScrollReveal(document);

    // Watch dynamic containers (policies, announcements, events)
    ['policyList', 'newsBanner', 'publicEvents'].forEach((id) => {
      const container = document.getElementById(id);
      if (!container) return;
      const obs = new MutationObserver(() => bindScrollReveal(container));
      obs.observe(container, { childList: true, subtree: true });
    });

    // Subtle Hero Scroll Drift (smooth depth on scroll down)
    const heroContent = document.querySelector('.hero-content');
    if (heroContent) {
      let heroFrame = 0;
      const updateHeroDrift = () => {
        heroFrame = 0;
        const y = window.scrollY;
        if (y > 700) return;
        const ratio = Math.min(1, y / 560);
        heroContent.style.transform = `translate3d(0, ${(y * 0.14).toFixed(1)}px, 0)`;
        heroContent.style.opacity = String(Math.max(0.15, 1 - ratio * 0.85));
      };
      window.addEventListener('scroll', () => {
        if (!heroFrame) heroFrame = window.requestAnimationFrame(updateHeroDrift);
      }, { passive: true });
    }
  }
})();
