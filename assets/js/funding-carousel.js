// Native horizontal scrolling remains usable without JavaScript or funding-data requests.
export function initFundingCarousels() {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  for (const carousel of document.querySelectorAll('[data-funding-carousel]')) {
    const track = carousel.querySelector('.funding-carousel-track');
    const cards = [...track.querySelectorAll('.funding-card')];
    const controls = carousel.querySelector('[data-carousel-controls]');
    const previous = carousel.querySelector('[data-carousel-prev]');
    const next = carousel.querySelector('[data-carousel-next]');
    const position = carousel.querySelector('[data-carousel-position]');
    let frame = 0;
    let announceTimer;

    const update = () => {
      frame = 0;
      const viewport = track.getBoundingClientRect();
      const visible = cards.map((card, index) => ({ card, index, rect: card.getBoundingClientRect() }))
        .filter(({ rect }) => Math.min(rect.right, viewport.right) - Math.max(rect.left, viewport.left) > rect.width / 2);
      // An expanded off-screen card must not leave a tall empty area on the phone.
      if (visible.length) track.style.height = `${Math.ceil(Math.max(...visible.map(({ card }) => card.offsetHeight))) + 30}px`;
      const maxScroll = track.scrollWidth - track.clientWidth;
      controls.hidden = maxScroll < 2;
      previous.setAttribute('aria-disabled', String(track.scrollLeft < 2));
      next.setAttribute('aria-disabled', String(track.scrollLeft >= maxScroll - 2));
      clearTimeout(announceTimer);
      announceTimer = setTimeout(() => {
        if (!visible.length) return;
        const first = visible[0].index + 1, last = visible.at(-1).index + 1;
        position.textContent = `${first === last ? first : `${first}–${last}`} von ${cards.length} Förderungen`;
      }, 150);
    };
    const scheduleUpdate = () => { if (!frame) frame = requestAnimationFrame(update); };
    const moveTo = left => track.scrollTo({ left, behavior: reducedMotion.matches ? 'auto' : 'smooth' });
    const step = direction => {
      const button = direction < 0 ? previous : next;
      if (button.getAttribute('aria-disabled') === 'true') return;
      const distance = cards.length > 1 ? cards[1].offsetLeft - cards[0].offsetLeft : track.clientWidth;
      moveTo(track.scrollLeft + direction * distance);
    };
    previous.addEventListener('click', () => step(-1));
    next.addEventListener('click', () => step(1));
    track.addEventListener('scroll', scheduleUpdate, { passive: true });
    track.addEventListener('keydown', event => {
      if (event.target !== track || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      if (event.key === 'Home') moveTo(0);
      else if (event.key === 'End') moveTo(track.scrollWidth);
      else step(event.key === 'ArrowLeft' ? -1 : 1);
    });
    // Anchor links from the project check must reveal the matching card as well.
    const revealHash = () => {
      let id;
      try { id = decodeURIComponent(location.hash.slice(1)); } catch { return; }
      const card = cards.find(item => item.id === id);
      if (!card) return;
      track.scrollTo({ left: card.offsetLeft - cards[0].offsetLeft, behavior: 'auto' });
      update();
    };
    track.addEventListener('focusin', scheduleUpdate);
    track.addEventListener('toggle', scheduleUpdate, true);
    if ('ResizeObserver' in window) {
      const observer = new ResizeObserver(scheduleUpdate);
      cards.forEach(card => observer.observe(card));
      // Width changes are sufficient; do not observe the height we adjust ourselves.
      let width = 0;
      new ResizeObserver(entries => {
        const nextWidth = entries[0].contentRect.width;
        if (nextWidth !== width) { width = nextWidth; scheduleUpdate(); }
      }).observe(track);
    }
    window.addEventListener('resize', scheduleUpdate, { passive: true });
    window.addEventListener('hashchange', revealHash);
    revealHash();
    update();
  }
}
