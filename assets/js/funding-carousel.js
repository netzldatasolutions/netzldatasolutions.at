// Native scrolling owns the gesture. Layout changes wait until scrolling has stopped.
export function carouselStep(stops, current, direction) {
  const closest = stops.reduce((best, value, index) => Math.abs(value - current) < Math.abs(stops[best] - current) ? index : best, 0);
  return stops[Math.max(0, Math.min(stops.length - 1, closest + direction))] || 0;
}

export function initFundingCarousels() {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  for (const carousel of document.querySelectorAll('[data-funding-carousel]')) {
    const track = carousel.querySelector('.funding-carousel-track');
    const cards = [...track.querySelectorAll('.funding-card')];
    let timer;
    let touching = false;
    let scrolling = false;

    const stops = () => {
      const max = Math.max(0, track.scrollWidth - track.clientWidth);
      return [...new Set(cards.map(card => Math.min(max, Math.max(0, card.offsetLeft))))];
    };
    const updateHeight = () => {
      if (touching || scrolling) return;
      const left = Math.max(0, track.scrollLeft), right = left + track.clientWidth;
      const visible = cards.filter(card => Math.min(card.offsetLeft + card.offsetWidth, right) - Math.max(card.offsetLeft, left) > card.offsetWidth / 2);
      if (!visible.length) return;
      const height = `${Math.ceil(Math.max(...visible.map(card => card.offsetHeight))) + 30}px`;
      if (track.style.height !== height) track.style.height = height;
    };
    const settle = () => {
      clearTimeout(timer);
      timer = setTimeout(() => { scrolling = false; updateHeight(); }, 220);
    };
    track.addEventListener('touchstart', () => { touching = true; clearTimeout(timer); }, { passive: true });
    track.addEventListener('touchend', () => { touching = false; settle(); }, { passive: true });
    track.addEventListener('touchcancel', () => { touching = false; settle(); }, { passive: true });
    track.addEventListener('scroll', () => { scrolling = true; settle(); }, { passive: true });
    track.addEventListener('keydown', event => {
      if (event.target !== track || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const positions = stops();
      const left = event.key === 'Home' ? 0 : event.key === 'End' ? positions.at(-1)
        : carouselStep(positions, track.scrollLeft, event.key === 'ArrowLeft' ? -1 : 1);
      track.scrollTo({ left, behavior: reducedMotion.matches ? 'auto' : 'smooth' });
    });
    // Reveal programme links within the track without scrolling the document sideways.
    const revealHash = () => {
      let id;
      try { id = decodeURIComponent(location.hash.slice(1)); } catch { return; }
      const card = cards.find(item => item.id === id);
      if (!card) return;
      const max = Math.max(0, track.scrollWidth - track.clientWidth);
      track.scrollTo({ left: Math.min(max, Math.max(0, card.offsetLeft)), behavior: 'auto' });
      settle();
    };
    track.addEventListener('focusin', settle);
    track.addEventListener('toggle', settle, true);
    if ('ResizeObserver' in window) {
      const observer = new ResizeObserver(settle);
      cards.forEach(card => observer.observe(card));
    }
    window.addEventListener('resize', settle, { passive: true });
    window.addEventListener('hashchange', revealHash);
    revealHash();
    updateHeight();
  }
}
