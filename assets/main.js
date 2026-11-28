'use strict';

// Keep the footer year current.
for (const element of document.querySelectorAll('[data-year]')) {
  element.textContent = String(new Date().getFullYear());
}

// Load project card videos only when they scroll into view, and play them
// muted while visible. Visitors who prefer reduced motion see the poster.
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

for (const video of document.querySelectorAll('.card-video')) {
  const source = video.querySelector('source[data-src]');

  const load = () => {
    if (!source || !source.dataset.src) return;
    source.src = source.dataset.src;
    delete source.dataset.src;
    video.load();
  };

  if (reduceMotion) {
    video.controls = true;
    video.addEventListener('play', load, { once: true });
    load();
    continue;
  }

  if (!('IntersectionObserver' in window)) {
    load();
    video.autoplay = true;
    continue;
  }

  new IntersectionObserver((entries) => {
    if (entries.some((entry) => entry.isIntersecting)) {
      load();
      video.play().catch(() => {});
    } else {
      video.pause();
    }
  }, { rootMargin: '200px 0px' }).observe(video);
}
