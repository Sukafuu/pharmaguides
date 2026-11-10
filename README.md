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

Ruby installieren, dann `gem install bundler jekyll` und `jekyll serve` → http://localhost:4000/pharmaguides/

## Admin-Bereich

Unter `/admin/` kann beim ersten Besuch ein Admin-Passwort festgelegt werden. Danach lassen sich dort das Admin-Passwort ändern und ein Website-Passwort aktivieren oder deaktivieren.

Die Einstellungen werden ausschließlich im `localStorage` des jeweiligen Browsers gespeichert. Der Website-Schutz ist deshalb nur eine clientseitige Zugriffssperre für diese statische GitHub-Pages-Seite und kein Ersatz für serverseitige Authentifizierung: Die HTML-Dateien bleiben technisch öffentlich erreichbar.
