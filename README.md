# PharmaGuides

Jekyll-Seite für GitHub Pages: https://sukafuu.github.io/pharmaguides/

## Neuen Guide anlegen

Datei `_guides/<url-name>.md` anlegen (Dateiname = URL, ohne Umlaute/Leerzeichen):

```yaml
---
title: Titel des Guides
description: Ein Satz für die Übersicht.
date: 2026-10-30
labels: [Beratung, Atemwege]
---

Inhalt in Markdown …
```

- `labels` sind frei wählbar; alle verwendeten Labels erscheinen automatisch als Filter.
- Commit + Push auf `main` → GitHub Pages baut die Seite neu (1–2 Minuten).

## Neuen Compound anlegen

Datei `_compounds/<url-name>.md` anlegen. Sie wird automatisch unter `/compounds/<url-name>/` gerendert und in der Compound-Übersicht angezeigt:

```yaml
---
title: Wirkstoffname
description: Ein Satz für die Übersicht.
date: 2026-10-30
labels: [Wirkstoffgruppe, Anwendungsweg]
---
```

- Jeder Compound erhält einen Abgabestatus (Deutschland) als Label: `Frei verkäuflich`, `Apothekenpflichtig`, `Verschreibungspflichtig` oder `Nicht zugelassen` (kein zugelassenes Humanarzneimittel). Hängt der Status von der Darreichungsform ab (z. B. Minoxidil topisch/oral), sind mehrere erlaubt.
- Facetten-Gruppen und ihre Reihenfolge stehen in `_data/compound_facets.yml`.
- Signalwege stehen in `_data/pathways.yml` und speisen das Flowchart je Compound sowie das Gesamtnetzwerk unter `/compounds/netzwerk/` (`assets/js/pathway-network.js`, Auswahl teilbar per `?c=slug,slug`). Gleiche Bezeichnung = gleicher Knoten – für Schnittmengen Signalwege und Wirkungen einheitlich benennen.

## Suche

`/guides/` durchsucht Titel, Labels, Beschreibung und Volltext (Fuse.js, lokal unter `assets/vendor/`):
fehlertolerant, ignoriert Umlaute/Akzente, mehrere Wörter = alle müssen vorkommen.
Labels werden UND-verknüpft gefiltert. Suche, Filter und Sortierung stehen in der URL und sind teilbar.

## Design

Orientiert an Apples Human Interface Guidelines (Depth, Materials & Hierarchy):
- **Tiefe & Atmosphäre**: Kein flaches Schwarz (`#000000`), sondern ein tiefes Mitternachts-Obsidian (`#0c0e12`) mit dezentem, atmosphärischem Umgebungslicht (Smaragd-Akzentlicht am oberen Horizont).
- **Materialien & Vibrancy**: Transparente Frosted-Glass-Oberflächen (`backdrop-filter: blur(24px) saturate(...)`), 1px transluzente Konturen mit spekularem Kantenlicht und mehrschichtige Tiefenschatten.
- **Interaktion & Haptik**: Flüssige Übergänge (Apple-Federungskurve), dezente Hover-Elevationen, taktile Kapsel-Filter und dynamischer Spotlight-Fokus.
- **Barrierefreiheit**: Helles und dunkles Erscheinungsbild, WCAG AA/AAA-Kontraste, optimiert für `prefers-contrast: more`, `prefers-reduced-motion` und `prefers-reduced-transparency`.

## Lokal testen (optional)

Voraussetzung: Ruby (Windows: RubyInstaller inkl. MSYS2-DevKit, `ridk install 2 3`).

```sh
bundle install      # einmalig
npm run serve       # = bundle exec jekyll serve --livereload
```

→ http://localhost:4000/pharmaguides/ — Änderungen werden automatisch neu gebaut, der Browser lädt selbst neu.
Lokal wird **nicht** verschlüsselt (das passiert nur im Deploy-Workflow). Änderungen an `_config.yml` erfordern einen Neustart.

## Passwortschutz auf GitHub Pages (Build-Zeit-Verschlüsselung)

Da GitHub Pages nur statische Dateien ausliefert, schützt der Workflow `.github/workflows/pages.yml` die gebaute Website beim Deploy über `scripts/encrypt-site.js` mit **AES-256-GCM** (PBKDF2-SHA256, 600.000 Iterationen):

1. Unter GitHub **Settings → Pages → Build and deployment** als Quelle **GitHub Actions** auswählen.
2. Unter **Settings → Secrets and variables → Actions** das Secret **`SITE_PASSWORD`** (mindestens 8 Zeichen) anlegen.
3. Optional: Die Repository-Variable **`SITE_LOCK_ENABLED`** steuert, ob verschlüsselt wird (Standard: `true`, also eingeschaltet). Nach einer Änderung den Workflow neu starten.

Alle geschützten HTML-Seiten (`index.html`, `/guides/`, `/compounds/`, `/rechner/`) sowie `search.json` liegen auf GitHub Pages ausschließlich verschlüsselt vor. Direkte HTTP-Abrufe (`fetch`, `curl`) oder direkte Links liefern ohne Passwort nur Chiffretext. Nach dem Entsperren wird ausschließlich der abgeleitete Sitzungsschlüssel in einem Browser-Sitzungscookie gespeichert (gültig bis zum Schließen des Browsers).

**Wichtiger Hinweis zu GitHub-Repositories:** Solange das GitHub-Repository selbst *Public* ist, sind die Quelldateien unter `_guides/` und `_compounds/` im Repository einsehbar. Für vollständige Vertraulichkeit muss das Repository auf *Private* gestellt sein (bzw. hinter dem Node.js-Proxy betrieben werden).

## Optional: Betrieb hinter dem Node.js-Proxy (`server.js`)

Alternativ zu GitHub Pages lässt sich die Seite hinter dem enthaltenen Node.js-Server betreiben:

1. Die Jekyll-Seite bauen (`_site/`) oder über einen internen Origin bereitstellen.
2. Server mit Node.js 18 oder neuer starten (`npm start`, optional mit `UPSTREAM_URL=https://interner-origin.example`).
3. Umgebungsvariable `SITE_PASSWORD` (mindestens 8 Zeichen) setzen; ohne sie startet der Server nicht. Mit `SITE_LOCK_ENABLED=false` wird der Schutz abgeschaltet.

Der Proxy hält Besucher-Sitzungen in einem `HttpOnly`-Sitzungscookie (ohne persistente Ablaufzeit, gültig bis zum Schließen des Browsers), verhindert Pfad-Traversals und setzt `Cache-Control: no-store` auf alle geschützten Antworten.
