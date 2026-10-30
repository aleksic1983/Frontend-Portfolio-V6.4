'use strict';
for (const element of document.querySelectorAll('[data-year]')) {
  element.textContent = String(new Date().getFullYear());
}


// Load the portfolio card's video only when it enters the viewport.
const cardVideo = document.querySelector('.real-estate-card-video');
if (cardVideo) {
  const videoSource = cardVideo.querySelector('source[data-src]');
  const loadCardVideo = () => {
    if (cardVideo.dataset.poster) {
      cardVideo.poster = cardVideo.dataset.poster;
      delete cardVideo.dataset.poster;
    }
    if (videoSource && videoSource.dataset.src) {
      videoSource.src = videoSource.dataset.src;
      delete videoSource.dataset.src;
      cardVideo.preload = 'metadata';
      cardVideo.load();
    }
  };

  if ('IntersectionObserver' in window) {
    const videoObserver = new IntersectionObserver((entries) => {
      const isVisible = entries.some((entry) => entry.isIntersecting);
      if (isVisible) {
        loadCardVideo();
        cardVideo.muted = true;
        const playback = cardVideo.play();
        if (playback) playback.catch(() => {});
      } else {
        cardVideo.pause();
      }
    }, { threshold: 0.01 });
    videoObserver.observe(cardVideo);
  } else {
    loadCardVideo();
  }
}
