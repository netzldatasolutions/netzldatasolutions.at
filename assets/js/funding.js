import { matchPrograms, effectiveStatus, STATUSES, euro, escapeHtml as h } from './funding-core.js';
import { initFundingCarousels } from './funding-carousel.js';

initFundingCarousels();

const manifest = document.querySelector('meta[name="funding-data"]');
const loadStatus = document.getElementById('funding-load-status');
const form = document.getElementById('funding-project-form');
const formatChecked = value => new Intl.DateTimeFormat('de-AT', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Vienna' }).format(new Date(value));
async function loadJson(url) {
  const response = await fetch(url, { cache: 'no-cache', credentials: 'same-origin', signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw new Error('Förderdaten derzeit nicht erreichbar.');
  return response.json();
}
if (manifest) {
  try {
    const [data, health] = await Promise.all([loadJson(manifest.content), loadJson('/assets/data/funding-checks.json').catch(() => ({ programs: {} }))]);
    const checks = health.programs || {};
    for (const p of data.programs) {
      const compatibleCheck = checks[p.id]?.content_hash === data.content_hash ? checks[p.id] : null;
      if (!compatibleCheck) delete checks[p.id];
      const lastChecked = compatibleCheck?.last_checked || p.verified_at;
      const old = Date.now() - Date.parse(lastChecked) > 14 * 86400000;
      document.querySelectorAll(`[data-funding-checked="${p.id}"]`).forEach(node => {
        node.textContent = `Zuletzt geprüft: ${formatChecked(lastChecked)} Uhr${old ? '. Erneute Prüfung ausständig.' : compatibleCheck?.error ? '. Letzte erneute Prüfung nicht vollständig möglich.' : ''}`;
      });
      document.querySelectorAll(`[data-funding-status="${p.id}"]`).forEach(node => {
        const status = old && ['open','upcoming'].includes(effectiveStatus(p)) ? 'unknown' : effectiveStatus(p);
        node.className = `funding-status funding-status-${status}`; node.textContent = STATUSES[status];
      });
    }
    if (form) {
      form.querySelector('[data-funding-submit]').disabled = false;
      loadStatus.textContent = '';
      form.addEventListener('submit', event => {
        event.preventDefault(); if (!form.reportValidity()) return;
        const input = Object.fromEntries(new FormData(form));
        const matches = matchPrograms(data.programs, input, new Date(), checks);
        const results = document.getElementById('funding-results');
        results.innerHTML = `<h3>${matches.length ? 'Diese Programme könnten passen' : 'Kein passender aktueller Treffer'}</h3>` + (matches.length ? matches.map(({ program: p, status, costs, amount, budgetConditional }) => `<article class="funding-result"><h3>${h(p.name)} <span class="funding-status funding-status-${status}">${STATUSES[status]}</span></h3><p>${h(p.relevance_reason)}</p>${amount !== null ? `<p>Rechenbeispiel innerhalb Ihrer Budgetspanne: Bei ${h(euro(costs))} grundsätzlich förderbaren Projektkosten wären mit bis zu ${p.funding_rate} % Förderung höchstens ${h(euro(amount))} möglich. Ihr tatsächliches Projektvolumen kann abweichen.</p>` : `<p>Eine pauschale Berechnung wäre hier ungenau. ${h(p.cost_basis)}</p>`}${status === 'upcoming' ? '<p>Die Einreichung ist noch nicht geöffnet. Vor der Beauftragung den Start und die Bedingungen prüfen.</p>' : ''}${budgetConditional ? '<p>Ihre Budgetspanne überschneidet sich nur teilweise mit den zulässigen Projektkosten. Entscheidend ist die genaue förderbare Summe.</p>' : ''}<div class="funding-conditions">${p.conditions.map(c => `<p>${h(c)}</p>`).join('')}</div><a href="#${h(p.id)}">Programmdetails und offizielle Quellen →</a></article>`).join('') : `<p>${input.stage === 'started' ? 'Ein bereits begonnenes oder beauftragtes Projekt erfüllt häufig die Bedingung „Antrag vor Projektstart“ nicht. Ob eine Ausnahme gilt, muss die Förderstelle bestätigen.' : 'In unserer Auswahl ist für diese Angaben derzeit keine passende, ausreichend aktuell geprüfte Förderung erfasst. Daraus lässt sich nicht ableiten, dass Ihr Vorhaben grundsätzlich nicht förderbar ist.'}</p>`)
          + '<p class="funding-note">Unverbindliche Orientierung, keine Förderzusage. Förderfähigkeit, Kosten und weitere Voraussetzungen entscheidet die Förderstelle.</p><a class="button button-primary" href="/#kontakt">Projekt unverbindlich besprechen ↗</a>';
        results.focus({ preventScroll: true });
        results.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
      });
    }
  } catch {
    if (loadStatus) loadStatus.innerHTML = 'Der Projektcheck ist gerade nicht verfügbar. Die Förderübersicht und Quellen bleiben zugänglich. <button type="button" id="funding-retry">Erneut laden</button>';
    document.getElementById('funding-retry')?.addEventListener('click', () => location.reload());
  }
}
