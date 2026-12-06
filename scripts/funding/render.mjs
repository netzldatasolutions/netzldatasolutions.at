import { STATUSES, REGIONS, TOPICS, escapeHtml as h, euro, dateText, effectiveStatus, estimate, selectRadar, rank } from '../../assets/js/funding-core.js';

export const disclaimer = 'Die Angaben dienen als erste Orientierung. Förderbedingungen können sich ändern. Über die tatsächliche Förderfähigkeit entscheidet die jeweilige Förderstelle. Prüfen Sie die offiziellen Bedingungen vor Projektstart.';
export function amountText(p) {
  return p.funding_rate !== null ? `Bis zu ${p.funding_rate} % Förderung${p.max_funding !== null ? `, maximal ${euro(p.max_funding)}` : ''}` : p.max_funding !== null ? `Maximal ${euro(p.max_funding)}, Quote siehe Bedingungen` : 'Förderhöhe laut offiziellen Bedingungen';
}
export function renderTeaser(programs, now) {
  if (!programs.length) return '<p>Derzeit ist kein offenes Programm bestätigt. Alle erfassten Förderungen finden Sie in der Übersicht.</p>';
  return `<ul class="funding-teaser" aria-label="Ausgewählte Förderprogramme">${programs.map(p => { const status = effectiveStatus(p, now); return `<li><a href="/foerderungen#${h(p.id)}"><span class="funding-teaser-region">${p.regions.map(r => h(REGIONS[r])).join(', ')}</span><strong>${h(p.name)}</strong><span class="funding-teaser-amount">${h(amountText(p))}</span><span class="funding-status funding-status-${status}" data-funding-status="${h(p.id)}">${STATUSES[status]}</span><span class="funding-teaser-arrow" aria-hidden="true">→</span></a></li>`; }).join('')}</ul>`;
}
export function renderCarousel(programs, { id, label, compact = false, now } = {}) {
  if (!programs.length) return '<p>Derzeit ist kein offenes Programm bestätigt. Alle erfassten Förderungen finden Sie in der Übersicht.</p>';
  return `<div class="funding-carousel${compact ? ' funding-carousel-compact' : ''}" data-funding-carousel role="region" aria-roledescription="Karussell" aria-label="${h(label)}">
    <div class="funding-carousel-viewport"><div class="funding-carousel-track" id="${h(id)}" tabindex="0" aria-label="${h(label)}, seitlich blättern">${programs.map(p => renderCard(p, { compact, now })).join('')}</div></div>
    <div class="funding-carousel-progress" aria-hidden="true" hidden><span></span></div>
  </div>`;
}
export function renderCard(p, { compact = false, now = new Date() } = {}) {
  const status = effectiveStatus(p, now);
  const period = `${p.valid_from ? `Ab ${dateText(p.valid_from)}` : 'Beginn nicht angegeben'}${p.valid_until ? ` bis ${dateText(p.valid_until)}` : ', Ende nicht angegeben'}`;
  const deadlineTime = p.valid_until?.includes('T') ? `, ${new Intl.DateTimeFormat('de-AT', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Vienna' }).format(new Date(p.valid_until))} Uhr` : '';
  const amount = amountText(p);
  const exampleCosts = Math.max(15000, p.min_project_volume || 0);
  const example = ['open', 'upcoming'].includes(status) ? estimate(p, exampleCosts) : null;
  return `<article class="funding-card" id="${compact ? 'radar-' : ''}${h(p.id)}">
    <div class="funding-card-top"><span class="funding-region">${p.regions.map(r => h(REGIONS[r])).join(', ')}</span><span class="funding-status funding-status-${status}" data-funding-status="${h(p.id)}">${STATUSES[status]}</span></div>
    <h3>${h(p.name)}</h3><p class="funding-provider">${h(p.provider)}</p>
    <p class="funding-amount">${h(amount)}</p>
    <p>${h(p.summary)}</p>
    <dl class="funding-facts"><div><dt>Projektkosten</dt><dd>${p.min_project_volume !== null ? `Ab ${h(euro(p.min_project_volume))}` : 'Mindestbetrag nicht angegeben'}${p.max_project_volume !== null ? `, höchstens ${h(euro(p.max_project_volume))}` : ''}</dd></div><div><dt>Einreichung</dt><dd>${h(period + deadlineTime)}</dd></div></dl>
    <p class="funding-fit">${h(p.relevance_reason)}</p>
    ${compact ? `<p class="funding-condition">${h(p.conditions[0])}</p>${p.relevance === 'conditional' ? `<p class="funding-cost-basis">${h(p.cost_basis)}</p>` : ''}` : `${p.application_before_project_start === true ? '<p class="funding-condition">Antrag vor Projektbeginn erforderlich.</p>' : ''}<details class="funding-requirements"><summary>Voraussetzungen und förderbare Kosten</summary><div class="funding-conditions">${p.conditions.map(c => `<p>${h(c)}</p>`).join('')}</div><p class="funding-cost-basis">Kostenbasis: ${h(p.cost_basis)}</p></details>`}
    ${example !== null ? `<p class="funding-example">Rechenbeispiel: ${h(euro(exampleCosts))} anerkannte Kosten → bis zu ${h(euro(example))} Förderung.</p>` : ''}
    <div class="funding-card-links">${compact ? `<a href="/foerderungen#${h(p.id)}">Bedingungen ansehen <span aria-hidden="true">↗</span></a>` : ''}<a href="${h(p.sources[0])}" rel="noopener noreferrer" target="_blank">Offizielle Quelle <span class="sr-only">(öffnet in neuem Tab)</span><span aria-hidden="true">↗</span></a>${!compact && p.sources.length > 1 ? `<details><summary>Weitere Belege</summary><ul>${p.sources.slice(1).map((url,i) => `<li><a href="${h(url)}" rel="noopener noreferrer" target="_blank">Quelle ${i + 2}: ${h(new URL(url).hostname)}<span class="sr-only"> (öffnet in neuem Tab)</span></a></li>`).join('')}</ul></details>` : ''}</div>
    <p class="funding-checked" data-funding-checked="${h(p.id)}">Zuletzt geprüft: ${h(dateText(p.verified_at))}</p>
    ${!compact ? `<p class="funding-changed">Letzte inhaltliche Änderung: ${h(dateText(p.last_changed))}</p>` : ''}
  </article>`;
}
export function renderRadar(programs, now) {
  return `<section class="section funding-radar" id="foerderradar" aria-labelledby="funding-title"><div class="shell">
    <div class="section-heading"><p class="eyebrow">Förderungen für Ihr Vorhaben</p><h2 id="funding-title">Förder<em>radar.</em></h2><p>Für Digitalisierung, Daten und Automatisierung gibt es laufend passende Programme. Eine Auswahl, regelmäßig anhand offizieller Quellen geprüft.</p></div>
    ${renderTeaser(selectRadar(programs, now), now)}
    <div class="funding-actions"><a class="button button-dark" href="/foerderungen#projektcheck">Projektcheck starten <span aria-hidden="true">↗</span></a><a class="text-link" href="/foerderungen">Alle Förderungen ansehen →</a></div>
    <p class="funding-note">${disclaimer}</p>
  </div></section>`;
}
export function renderCheck() {
  const select = (name, label, options) => `<label for="funding-${name}">${label}<select id="funding-${name}" name="${name}" required><option value="">Bitte auswählen</option>${options.map(([value, title]) => `<option value="${value}">${h(title)}</option>`).join('')}</select></label>`;
  return `<section class="section funding-project" id="projektcheck" aria-labelledby="project-title"><div class="shell funding-project-layout"><div><p class="eyebrow">Fünf kurze Angaben</p><h2 id="project-title">Passt eine Förderung<br>zu Ihrem Projekt?</h2><p>Der Projektcheck vergleicht Ihre Angaben mit den erfassten Förderbedingungen. Ihre Auswahl bleibt im Browser.</p><p class="funding-note">Die Beschäftigtenzahl ist eine erste Einordnung. Für den KMU-Status zählen auch Umsatz, Bilanz und verbundene Unternehmen.</p></div>
    <div><form id="funding-project-form" class="funding-project-form">
    ${select('region','Standort', [['noe','Niederösterreich'],['wien','Wien'],['burgenland','Burgenland'],['other','Anderes Bundesland']])}
    ${select('topic','Projektart', [...Object.entries(TOPICS),['other','Anderes Vorhaben']])}
    ${select('budget','Geplantes Projektvolumen', [['under5000','Unter 5.000 €'],['from5000','5.000 bis unter 10.000 €'],['from10000','10.000 bis unter 30.000 €'],['from30000','30.000 bis 100.000 €'],['over100000','Über 100.000 €']])}
    ${select('size','Unternehmensgröße', [['epu','EPU'],['micro','Unter 10 Beschäftigte'],['small','10 bis unter 50 Beschäftigte'],['medium','50 bis unter 250 Beschäftigte'],['large','250 oder mehr Beschäftigte']])}
    ${select('stage','Projektstatus', [['planned','Noch nicht begonnen oder beauftragt'],['started','Bereits begonnen oder beauftragt']])}
    <button class="button button-primary" type="submit" disabled data-funding-submit>Fördermöglichkeiten prüfen →</button><p class="funding-note">Unverbindliche Orientierung, keine Förderzusage.</p>
    </form><noscript><p>Der Projektcheck benötigt JavaScript. Die Förderinformationen können Sie auch ohne JavaScript lesen.</p></noscript><p id="funding-load-status" role="status">Der Projektcheck wird geladen.</p>
    <div id="funding-results" class="funding-results" tabindex="-1" aria-label="Ergebnis des Projektchecks"></div></div></div></section>`;
}
export function renderListing(programs, now) {
  const sorted = [...programs].sort((a,b) => rank(b,now) - rank(a,now) || a.id.localeCompare(b.id));
  const active = sorted.filter(p => !['closed','exhausted'].includes(effectiveStatus(p,now)));
  const inactive = sorted.filter(p => ['closed','exhausted'].includes(effectiveStatus(p,now)));
  return `<section class="section funding-list" aria-labelledby="funding-list-title"><div class="shell"><h2 id="funding-list-title">Programme im Überblick</h2><p>Eine Auswahl für Digitalisierung, Automatisierung und Datenprojekte in Niederösterreich, Wien, Burgenland und ganz Österreich.</p>${renderCarousel(active, { id: 'aktuelle-programme', label: 'Aktuelle Förderprogramme', now })}${inactive.length ? `<h2 class="funding-inactive-title">Derzeit nicht beantragbar</h2><p>Diese Programme beobachten wir auf Änderungen und mögliche Nachfolgeangebote.</p>${renderCarousel(inactive, { id: 'pausierte-programme', label: 'Derzeit nicht beantragbare Förderprogramme', now })}` : ''}<p class="funding-note">${disclaimer}</p></div></section>`;
}
