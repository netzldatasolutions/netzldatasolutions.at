// The native scroller keeps its natural height. Only its outer viewport is resized.
export function carouselStep(stops, current, direction) {
  const closest = stops.reduce((best, value, index) => Math.abs(value - current) < Math.abs(stops[best] - current) ? index : best, 0);
  return stops[Math.max(0, Math.min(stops.length - 1, closest + direction))] || 0;
}

export function carouselLayout(cards, scrollLeft, viewportWidth, scrollWidth) {
  const maximum = Math.max(0, scrollWidth - viewportWidth);
  const left = Math.max(0, Math.min(maximum, scrollLeft));
  const overlap = card => Math.max(0, Math.min(card.left + card.width, left + viewportWidth) - Math.max(card.left, left));
  let visible = cards.filter(card => overlap(card) >= card.width / 2 && card.width > 0);
  // Fractional positions and gaps may leave no card more than halfway in view.
  if (!visible.length && cards.length) visible = [cards.reduce((best, card) => overlap(card) > overlap(best) ? card : best)];
  const thumbWidth = scrollWidth > 0 ? Math.min(100, viewportWidth / scrollWidth * 100) : 100;
  return {
    height: visible.length ? Math.ceil(Math.max(...visible.map(card => card.height))) + 2 : 0,
    scrollable: maximum > 1 && viewportWidth > 0,
    thumbWidth,
    thumbLeft: maximum > 0 ? left / maximum * (100 - thumbWidth) : 0
  };
}

export function initFundingCarousels() {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  for (const carousel of document.querySelectorAll('[data-funding-carousel]')) {
    const viewport = carousel.querySelector('.funding-carousel-viewport');
    const track = carousel.querySelector('.funding-carousel-track');
    const progress = carousel.querySelector('.funding-carousel-progress');
    // Previously loaded HTML remains usable while a new generated page is published.
    if (!viewport || !track || !progress) continue;
    const thumb = progress.querySelector('span');
    const cards = [...track.querySelectorAll('.funding-card')];
    let timer;
    let frame = 0;
    let touching = false;
    let scrolling = false;

    const measure = () => carouselLayout(cards.map(card => ({
      left: card.offsetLeft, width: card.offsetWidth, height: card.offsetHeight
    })), track.scrollLeft, track.clientWidth, track.scrollWidth);
    const refresh = () => {
      frame = 0;
      const layout = measure();
      progress.hidden = !layout.scrollable;
      thumb.style.width = `${layout.thumbWidth}%`;
      thumb.style.left = `${layout.thumbLeft}%`;
      if (!touching && !scrolling && layout.height > 0) {
        const height = `${layout.height}px`;
        if (viewport.style.height !== height) viewport.style.height = height;
      }
    };
    const queueRefresh = () => { if (!frame) frame = requestAnimationFrame(refresh); };
    const finishScroll = () => {
      if (touching) return;
      clearTimeout(timer);
      scrolling = false;
      queueRefresh();
    };
    const settle = () => {
      clearTimeout(timer);
      timer = setTimeout(finishScroll, 200);
    };
    const stops = () => {
      const maximum = Math.max(0, track.scrollWidth - track.clientWidth);
      return [...new Set(cards.map(card => Math.min(maximum, Math.max(0, card.offsetLeft))))];
    };
    track.addEventListener('touchstart', () => { touching = true; clearTimeout(timer); }, { passive: true });
    const release = () => { touching = false; settle(); };
    track.addEventListener('touchend', release, { passive: true });
    track.addEventListener('touchcancel', release, { passive: true });
    track.addEventListener('scroll', () => { scrolling = true; queueRefresh(); settle(); }, { passive: true });
    track.addEventListener('scrollend', finishScroll);
    track.addEventListener('keydown', event => {
      if (event.target !== track || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const positions = stops();
      const left = event.key === 'Home' ? 0 : event.key === 'End' ? positions.at(-1)
        : carouselStep(positions, track.scrollLeft, event.key === 'ArrowLeft' ? -1 : 1);
      scrolling = true;
      track.scrollTo({ left, behavior: reducedMotion.matches ? 'auto' : 'smooth' });
      settle();
    });
    const revealHash = () => {
      let id;
      try { id = decodeURIComponent(location.hash.slice(1)); } catch { return; }
      const card = cards.find(item => item.id === id);
      if (!card) return;
      const maximum = Math.max(0, track.scrollWidth - track.clientWidth);
      track.scrollTo({ left: Math.min(maximum, Math.max(0, card.offsetLeft)), behavior: 'auto' });
      scrolling = false;
      refresh();
    };
    track.addEventListener('focusin', queueRefresh);
    track.addEventListener('toggle', queueRefresh, true);
    if ('ResizeObserver' in window) {
      const observer = new ResizeObserver(queueRefresh);
      cards.forEach(card => observer.observe(card));
      // Track geometry does not depend on the height of the clipped outer viewport.
      observer.observe(track);
    }
    window.addEventListener('resize', queueRefresh, { passive: true });
    window.addEventListener('hashchange', revealHash);
    document.fonts?.ready.then(queueRefresh);
    // Set the first height before enabling transitions and hiding the native scrollbar.
    revealHash();
    refresh();
    requestAnimationFrame(() => {
      carousel.setAttribute('data-carousel-ready', '');
      queueRefresh();
    });
  }
}
