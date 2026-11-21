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

    // On ended event: set opacity to 0, wait 100ms, reset currentTime = 0, then play() again
    heroVideo.addEventListener('ended', () => {
      isLooping = true;
      heroVideo.style.opacity = '0';

      setTimeout(() => {
        heroVideo.currentTime = 0;
        const playPromise = heroVideo.play();
        if (playPromise !== undefined) {
          playPromise
            .then(() => {
              isLooping = false;
            })
            .catch(() => {
              isLooping = false;
            });
        } else {
          isLooping = false;
        }
      }, 100);
    });

    // Start video playback
    heroVideo.style.opacity = '0';
    const initPlay = heroVideo.play();
    if (initPlay !== undefined) {
      initPlay
        .then(() => {
          videoAnimFrame = window.requestAnimationFrame(monitorVideoFade);
        })
        .catch(() => {
          // Fallback if browser requires interaction
          window.addEventListener(
            'pointerdown',
            () => {
              heroVideo.play().then(() => {
                videoAnimFrame = window.requestAnimationFrame(monitorVideoFade);
              });
            },
            { once: true }
          );
        });
    }
  }
})();
