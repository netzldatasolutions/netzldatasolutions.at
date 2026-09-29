# Förderradar

## Bestandsaufnahme und Architektur

Stand der Einrichtung: 29.09.2026. Das Repository war auf `staging` und zu Beginn sauber.

- Website: statisches HTML, Manrope, gemeinsame `staging.css` und `staging.js`, kein npm-Build und kein Framework.
- Alter KI-Fördercheck: dynamisches Chat-Widget in `staging.js`, lokale Chat-Historie und POST an `/api/funding-chat/message`. Der Node-Contact-Service rief dafür die OpenAI Responses API mit Websuche auf. Es gab keine strukturierte Förderdatenquelle und keinen Quellenjob.
- Wiederverwendet: Layout, Navigation, Footer, Kontakt-CTA, Farben, Typografie und der bestehende Node-Test-Runner. Der neue Projektcheck läuft vollständig im Browser und ist über den Förderradar erreichbar. Der schwebende Chat-Einstieg und seine Styles wurden entfernt. Die alte Chat-Historie wird beim nächsten Seitenaufruf entfernt. Der alte Backend-Code bleibt für mögliche bestehende Integrationen erhalten; die Website ruft ihn nicht mehr auf. Der Postmark-Service ist unverändert.
- Hosting: Die **tatsächlich aktivierte** Nginx-Konfiguration für `www.netzldatasolutions.at` und `staging.netzldatasolutions.at` verwendet `/home/deploy/apps/netzldatasolutions.at` als Root. Die frühere Angabe zu GitHub Pages in AGENTS.md war überholt. `.html` wird auf die kurze URL umgeleitet, `/foerderungen` funktioniert über das vorhandene `try_files`. Keine Nginx-Änderung, DNS-Änderung oder Service-Neustart erforderlich.

```text
offizielle Webseiten und PDF-Richtlinien
  -> begrenzter Fetch, HTML-/PDF-Extraktion, Inhaltshashes
  -> unverändert: nur Prüfmetadaten
  -> Änderungen / neue Programme: Codex mit strukturiertem Ergebnis
  -> Quellenbelege, Datenvalidierung, Tests, statische Generierung
  -> unveränderliches Datenpaket, atomarer Austausch der HTML-Dateien
  -> HTTP-Prüfung, Git-Commit der eigenen Inhaltsänderungen
```

## Dateien und Datenmodell

| Datei | Zweck |
| --- | --- |
| `data/promotions.json` | Zentrale, versionierte Programmdaten |
| `data/funding-sources.json` | Offizielle Domains und täglich geprüfte Förderübersichten |
| `data/promotions-history.json` | Interne fachliche Historie mit Vorher-/Nachher-Werten und Quellen, ohne Abschnitt auf der Website |
| `assets/js/funding-core.js` | Gemeinsame Regeln, Auswahl und Förderberechnungen |
| `assets/js/funding.js` | Lokaler Projektcheck und sichtbare Prüfzeitpunkte |
| `assets/js/funding-carousel.js` | Horizontale Förderkarten, Tastatur, separater Positionsstreifen und adaptive Höhe |
| `assets/css/funding.css` | Ergänzung des bestehenden Designs |
| `templates/foerderungen.html` | Vorlage für die Detailseite |
| `scripts/funding/build.mjs` | Statische Generierung von Homepage-Section, Detailseite und Datenpaket |
| `scripts/check-funding.mjs` | Täglicher Ablauf und Entdeckung |
| `scripts/funding/semantic.mjs` | Begrenzte Codex-Analyse ohne Schreibrechte und ohne Shell-Tools |
| `scripts/funding/validate.mjs` | Strikte Validierung und Belegprüfung |
| `scripts/funding/publish.mjs` | Tests, Veröffentlichung, HTTP-Prüfung und Rollback |

Programme haben dauerhafte IDs. Status ist ausschließlich `upcoming`, `open`, `exhausted`, `closed`, `announced` oder `unknown`. Geldwerte sind Euro; `null` bedeutet unbekannt, nicht null Euro. Quoten liegen zwischen 0 und 100. Datumswerte sind ISO-Daten, bei bekannten Uhrzeiten vollständige ISO-Zeitstempel einschließlich Zeitzone. `max_project_volume` ist eine tatsächliche Ausschlussgrenze, nicht bloß eine Obergrenze anerkannter Kosten.

`sources` enthält offizielle HTTPS-Quellen. `evidence` ordnet kurze wörtliche Belegstellen den einzelnen Feldern zu. Veröffentlichte neue Zahlen müssen auch numerisch in ihren zugeordneten Belegen vorkommen; Fristen und Uhrzeiten werden ebenfalls gegen die Belege geprüft. Die Zitate müssen in unabhängig abgerufenen Quellen vorhanden sein. Die semantische Zuordnung bleibt eine Modellentscheidung; die Validierung ersetzt keine Entscheidung der Förderstelle.

`confidence=high` bedeutet eindeutige Ableitung, `medium` benötigt eine dokumentierte Interpretation in `uncertainty`. Beide können automatisch veröffentlicht werden. `low` wird abgewiesen; zunächst werden weitere offizielle Quellen angefordert. `relevance` unterscheidet unmittelbare und bedingte NDS-Relevanz. `conditions`, `cost_basis` und `relevance_reason` erklären wichtige Einschränkungen. Für Staffelungen, Drittleistungslimits oder unvollständig darstellbare Kostenregeln bleibt `calculation_allowed=false`.

`last_changed` ändert sich nur bei einer fachlichen Änderung. `verified_at` hält eine versionierte Ausgangsprüfung fest. Die laufenden `last_checked`-Werte stehen getrennt im privaten Betriebszustand und in `assets/data/funding-checks.json` (Git-ignoriert). Der Browser übernimmt Prüfmetadaten nur für das passende Inhalts-Datenpaket. Unveränderte Prüfungen erzeugen weder Commit noch HTML-Neubau. Mehr als 14 Tage ungeprüfte Programme werden nicht mehr im Projektcheck empfohlen. Verstrichene Endfristen schließen das Matching auch bei ausgefallenem Timer; ein angekündigter Start allein öffnet ein Programm nicht automatisch.

Die Homepage wählt bis zu drei offene oder bevorstehende Programme deterministisch nach Status, direkter NDS-Relevanz, Themenbreite, Niederösterreich-Bezug und Quote. Es gibt keine Obergrenze für die vollständige Programmliste.

Die Förderkarten auf Homepage und Detailseite stehen in horizontalen Karussells mit nativem Scroll-Snap. Auf dem Smartphone füllt eine Karte den sichtbaren Bereich und rastet mittig ein, auch am Anfang und Ende. Die Breite ist auf den Container begrenzt. Inline-Containment und Clipping am Abschnitt verhindern, dass die Karten die Dokumentbreite vergrößern. Es gibt keine Pfeile, Zähler oder automatischen Wechsel. Wischen, Scrollen und Tastatursteuerung bleiben möglich.

Der innere Scrollbereich behält seine natürliche Höhe. Ein äußerer, geclippter Ausschnitt bestimmt den Platzbedarf der Seite und passt sich nur den sichtbaren Karten an. Nach `scrollend` oder einer kurzen Scrollpause wird diese äußere Höhe sanft angepasst, bei `prefers-reduced-motion` ohne Animation. Aufgeklappte Bedingungen und nachgeladene Schriften werden mit `ResizeObserver` berücksichtigt. Der native Scrollbalken wird erst bei aktiver JavaScript-Erweiterung ausgeblendet. Ein separater, rein visueller grüner Positionsstreifen liegt außerhalb des Ausschnitts mit festem Abstand darunter. Er kann dadurch nicht in den Kartentext hineinragen. Direkte Links zu einem Programm zeigen die passende Karte innerhalb des Karussells. Ohne JavaScript bleiben alle Karten mit natürlicher Höhe und nativem Scrollbalken erreichbar. Die Bedienung hängt nicht vom erfolgreichen Laden der Förderdaten ab.

Öffentliche Fördertexte beschreiben die möglicherweise förderbare Leistung direkt, ohne NDS-Selbstbezug und ohne Semikolons. Bedingungen werden als kurze Absätze dargestellt. Die semantische Auswertung prüft diese Schreibregeln vor der Übernahme. Wörtliche Quellenbelege werden dabei nicht umgeschrieben.

## Initiale Auswahl und Quellen

- [digi4Wirtschaft, Land NÖ](https://www.noe.gv.at/noe/Wirtschaft-Tourismus-Technologie/Impulsprogramm_digi4Wirtschaft.html), einschließlich verlinktem Programmdokument.
- [Digitalisierung, Wirtschaftsagentur Wien](https://wirtschaftsagentur.at/aktuelle-foerderungen-der-wirtschaftsagentur-wien/foerderung-digitalisierung/).
- [Burgenland Digital](https://wirtschaftsagentur-burgenland.at/foerderung/burgenlanddigital/), einschließlich Richtlinie, als geschlossen gekennzeichnet.
- [KMU.DIGITAL](https://www.kmudigital.at/), FAQ und offizielle aws-Umsetzungsrichtlinie, als ausgeschöpft gekennzeichnet.
- [FFG Öko-Scheck 2026](https://www.ffg.at/ausschreibung/oekoscheck2026), einschließlich Ausschreibungsleitfaden; bedingt relevant, externe Leistungen begrenzt.
- [Energiemanagement für Betriebe, KPC](https://www.umweltfoerderung.at/betriebe/energiemanagement-fuer-betriebe) und [Klima- und Energiefonds](https://www.klimafonds.gv.at/foerderung/energiemanagement-betriebe-2026/), einschließlich Leitfaden. Die erste Darstellung ist ausdrücklich auf KMU beschränkt.

Der erste autonome Entdeckungslauf hat zusätzlich [Innovation, Wirtschaftsagentur Wien](https://wirtschaftsagentur.at/aktuelle-foerderungen-der-wirtschaftsagentur-wien/foerderung-innovation/) aufgenommen und veröffentlicht. Die spätere Richtlinienprüfung ergänzte Bedingungen und gestaffelte Quoten automatisch. Die Darstellung bleibt wegen der unterschiedlichen Quoten und Boni ohne pauschale Berechnung.

FFG-Innovationsscheck wurde geprüft, aber nicht als normale NDS-Umsetzungsförderung aufgenommen: Die geförderte Leistung muss von einer Forschungseinrichtung kommen. Allgemeine aws-Finanzierungen und reine Energie-Hardware-Förderungen gehören nicht automatisch in die Auswahl.

## Täglicher Ablauf und Entdeckung

1. Exklusiven Prozess-Lock nehmen. Ein abgebrochener Prozess hinterlässt keinen dauerhaften aktiven Lock; beim nächsten Lauf wird die PID geprüft.
2. Alle bekannten Primärquellen sowie zusätzlich benötigte Richtlinien abrufen. Vier gleichzeitige Requests, je 25 Sekunden Timeout, begrenzte Antwortgrößen und Redirects. Redirect-Ziele müssen ebenfalls offizielle öffentliche HTTPS-Adressen sein.
3. HTML-Inhalte mit dem Python-Standardparser extrahieren. Navigation, Footer, Scripts und typische Cookie-/Consent-Bereiche werden entfernt. PDFs werden mit `pypdf` extrahiert. Text und relevante Richtlinienlinks ergeben den Prüfhash. Eine reine Layout- oder Tracking-Codeänderung löst normalerweise keine Modellanfrage aus; bei verbleibenden redaktionellen Unterschieden kann Codex „unverändert“ entscheiden.
4. Geänderte Quellen, neue Richtlinienlinks und erreichte Fristen semantisch prüfen. Codex darf selbst weitere offizielle Quellen anfordern. Bis zu fünf Analyseschritte einschließlich Nachrecherche und Selbstkorrektur bei Validierungsfehlern. Keine tägliche Modellanfrage pro unverändertem Programm.
5. Förderübersichten der konfigurierten Institutionen abrufen. Passende Links anhand von Titel und URL in eine dauerhafte Warteschlange aufnehmen. Bei Kandidaten auch verlinkte Detailseiten verfolgen (bis zu zwei weitere Ebenen), damit eine Dachinitiative nicht die darunterliegenden Programme verdeckt. Codex prüft die tatsächliche NDS-Relevanz und alle wesentlichen Bedingungen. Neue relevante Programme dürfen automatisch in dieselbe Datenbasis gelangen.
6. Standardmäßig höchstens vier neue Kandidaten und insgesamt 18 Modellaufrufe pro Lauf. Die Warteschlange geht nicht verloren. Diese Arbeitsgrenzen beschränken Kosten und Laufzeit, nicht die Gesamtzahl veröffentlichbarer Programme. Bereits verworfene Kandidaten werden nach 30 Tagen auf neue Inhalte geprüft. Fehlerhafte Kandidaten werden mit Wartezeiten erneut versucht, damit sie andere nicht blockieren.
7. Datensatz gegen die vorherige Version validieren. Programme dürfen nicht gelöscht werden; Einstellungen werden mit einem Status dokumentiert. Leere Antworten, kaputte Parser, fehlende Belege und ungültige Werte bleiben ohne Veröffentlichung.
8. Bei inhaltlichen Änderungen Tests und Generator ausführen, statische Dateien prüfen, veröffentlichen, HTTP-Resultate verifizieren und eigene Dateien committen. Andere Programme können aktualisiert werden, obwohl eine Quelle ausgefallen ist.

Neue Förderungen können nur auf den beobachteten Katalogen und verlinkten offiziellen Seiten entdeckt werden. Es besteht keine Vollständigkeitsgarantie für alle österreichischen Programme. Neue offizielle Institutionen werden über die explizite Domainliste ergänzt; das Modell kann die Vertrauensgrenze nicht selbst erweitern. Suchmaschinen- und Beratungsseiten liefern keine veröffentlichbaren Fakten.

## Codex und Laufzeit

Node 18 oder neuer und Python 3. Die einzige Zusatzabhängigkeit ist `pypdf`, in einer separaten Umgebung außerhalb des Webroots. Kein npm-Paket erforderlich. `assets/js/package.json` kennzeichnet die gemeinsam verwendeten `.js`-Dateien für Node als ES-Module. Die `.js`-Endung nutzt den vorhandenen korrekten JavaScript-MIME-Typ in Nginx.

```bash
cd /home/deploy/apps/netzldatasolutions.at
python3 -m venv /home/deploy/.local/share/nds-funding/venv
/home/deploy/.local/share/nds-funding/venv/bin/pip install -r scripts/funding/requirements.txt
codex login status
```

Codex wird über die bereits angemeldete CLI mit `codex exec`, `--output-schema`, `--ephemeral`, `--ignore-user-config` und read-only Sandbox aufgerufen. Shell und Websuche sind in diesem Analyseprozess abgeschaltet. Das Modell erhält nur offizielle Quellentexte und strukturierte Daten; es schreibt selbst nichts ins Repository. Zusätzliche URLs werden durch den kontrollierten Fetcher geladen. Die Auswertung von Quellentexten ist ausdrücklich von Anweisungen getrennt. Keine Kontakt-/Postmark-Secrets und keine Projektcheck-Eingaben werden übergeben. Siehe [offizielle Dokumentation zum nichtinteraktiven Modus](https://developers.openai.com/codex/noninteractive/).

Die vorhandene CLI-Anmeldung wird genutzt; es wird kein zusätzlicher API-Schlüssel eingerichtet. Kontingent oder Anmeldung können dennoch eine erneute Anmeldung erfordern. Ohne Modellzugang laufen unveränderte Quellenprüfungen weiter; interpretierungsbedürftige Änderungen bleiben zurückgestellt.

Optionale Konfiguration: `deploy/funding.env.example` nach `.env.funding` kopieren und anpassen. Diese Datei wird nicht durch diesen Job ausgegeben. Sie ist Git-ignoriert und durch die bestehende Nginx-Dotfile-Regel geschützt. Die bestehende `.env` des Contact-Service wird weder geladen noch verändert.

## systemd und Zeitzone

Der Server läuft in `Etc/UTC`. Der Benutzer `deploy` verfügt bereits über `Linger=yes`. Deshalb werden **systemd-Benutzereinheiten** verwendet; sie laufen auch ohne aktive SSH-Sitzung. Der Timer nennt `Europe/Vienna` ausdrücklich und berücksichtigt Sommer-/Winterzeit. Zielzeit 06:30 Uhr mit bis zu 90 Sekunden Streuung; `Persistent=true` holt einen verpassten Lauf nach.

Auf diesem Server sind Service und Timer bereits installiert und der Timer aktiviert. Ein vollständiger Service-Lauf einschließlich autonomer Entdeckung und Veröffentlichung war erfolgreich. Die folgenden Befehle dienen einer erneuten Installation beziehungsweise späteren Unit-Änderungen.

```bash
mkdir -p /home/deploy/.config/systemd/user
cp deploy/netzldatasolutions-funding.service /home/deploy/.config/systemd/user/
cp deploy/netzldatasolutions-funding.timer /home/deploy/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now netzldatasolutions-funding.timer
systemctl --user list-timers netzldatasolutions-funding.timer
```

Für einen neuen Server ohne Linger benötigt einmalig ein Administrator `sudo loginctl enable-linger deploy`. Das ist auf diesem Server bereits erfüllt.

```bash
systemctl --user start netzldatasolutions-funding.service
systemctl --user status netzldatasolutions-funding.service --no-pager
journalctl --user -u netzldatasolutions-funding.service -n 60 --no-pager
cat /home/deploy/.local/state/nds-funding/review.txt
```

Es werden keine E-Mails, Slack-Nachrichten oder anderen Benachrichtigungen versendet. Fehler sind als systemd-Fehler, Journal-Einträge und kompakter Review-Bericht verfügbar.

## Veröffentlichung und Rollback

Der Generator baut zunächst außerhalb des Webroots. Jede Seite verweist auf ein unveränderliches JSON-Paket unter `assets/data/funding/<sha256>.json`. Erst nach Validierung und Tests wird dieses bereitgestellt; danach werden Homepage, Detailseite und Quelldaten jeweils per Rename ausgetauscht. So verwendet auch während der Veröffentlichung jede einzelne Seite ein konsistentes Datenpaket.

Die Live-Domain muss die neue Inhaltskennung auf Homepage, Detailseite und Datenpaket zurückgeben. Andernfalls werden alle betroffenen Dateien zurückgesetzt. Ein Commit enthält ausschließlich die erzeugten Förderdateien. Unverwandte staged Änderungen werden nicht mitcommittet. Lokale Änderungen an betroffenen Veröffentlichungsdateien verhindern ein Überschreiben; der Kandidat bleibt privat für die Fehleranalyse erhalten.

Es ist weder ein Push noch ein Merge erforderlich, weil Nginx bereits dieses Verzeichnis ausliefert. Die Git-Historie ist lokal der technische Audit-Trail; bestehende externe Git-/Server-Backups bleiben davon unabhängig. Vorhandene Datenpakete werden beibehalten, damit bereits geladene Seiten konsistent bleiben.

## Tests und lokale Arbeit

```bash
node --test tests/funding.test.mjs tests/contact-server.test.mjs
node --check assets/js/staging.js
node --check assets/js/funding.js
node scripts/funding/build.mjs --out /tmp/nds-funding-preview
python3 scripts/funding/check-site.py /tmp/nds-funding-preview "$PWD"
git diff --check
```

Der statische Check kontrolliert IDs, Fragmentziele, lokale Assets, Platzhalter und CSS. Kein Browser, keine Screenshots, keine automatisierten Klicks.

```bash
# Quellen und Entdeckung prüfen, keine KI und keine Veröffentlichung:
node scripts/check-funding.mjs --dry-run --no-model

# Mit KI prüfen; Kandidaten privat bauen, keine Veröffentlichung/Commits:
node scripts/check-funding.mjs --dry-run

# Regulärer autonomer Lauf:
node scripts/check-funding.mjs
```

`--seed-baseline` ist ausschließlich für die einmalige Einrichtung nach bewusst geprüfter Erstbefüllung gedacht: Es lädt alle Quellen, verifiziert die gespeicherten Belege und initialisiert die Hashes. Es interpretiert den Quelleninhalt nicht erneut und darf deshalb nicht zum Abnicken unbekannter Quellenänderungen verwendet werden.

Die Test-Förderdaten sind fest auf einen historischen Stand eingefroren. Eine automatische Änderung der echten Förderquote macht dadurch keine Rechentests unbrauchbar. Getestet werden insbesondere ungültige Daten, erfundene Zahlen/Belege, Löschschutz, Matching, Stichtage, Budgetüberschneidungen, semantische Selbstkorrektur, Quellenausfälle und Deployment-Rollback.

## Fehler und seltene manuelle Eingriffe

Betriebsdateien liegen unter `/home/deploy/.local/state/nds-funding`, außerhalb des Nginx-Roots:

- `state.json`: akzeptierte Quellenhashes, letzte erfolgreiche Prüfung, Entdeckungswarteschlange, Fehlerzähler.
- `snapshots/`: anhand des Inhalts adressierte extrahierte Quellen als technische Belege.
- `last-run.json`: kompakte Zusammenfassung.
- `review.json` und `review.txt`: ungelöste Probleme nach drei Versuchen; Deployment-Probleme sofort.
- `pending-candidate.json`: nicht veröffentlichte Daten bei einem Deployment-Fehler.

Eine vorübergehend ausgefallene Quelle setzt ihren Prüfzeitpunkt nicht fort und löscht keine Förderung. Das letzte gültige Ergebnis bleibt stehen. Manuelles Eingreifen ist bei dauerhaften Quellenausfällen, echten Widersprüchen, wiederholt unbestimmbaren Bedingungen, nicht abbildbarer Förderstruktur, fehlgeschlagenen Tests/Deployments oder verlorener CLI-Anmeldung erforderlich. Normale Frist-, Quoten-, Status- und Richtlinienänderungen benötigen keine Freigabe.

Für neue Quellen die Institution in `official_domains` und eine passende Förderübersicht in `catalogs` ergänzen. Neue Programme benötigen keine neue Parserimplementierung: Nach Entdeckung folgt dieselbe quellengestützte Analyse und Validierung. Bei stark veränderten Weblayouts zuerst `extract.py` prüfen. Bei nicht auslesbaren gescannten PDFs bleibt der letzte gültige Stand erhalten; der Job veröffentlicht keine geratenen Werte.
