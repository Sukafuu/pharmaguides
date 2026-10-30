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

## Suche

`/guides/` durchsucht Titel, Labels, Beschreibung und Volltext (Fuse.js, lokal unter `assets/vendor/`):
fehlertolerant, ignoriert Umlaute/Akzente, mehrere Wörter = alle müssen vorkommen.
Labels werden UND-verknüpft gefiltert. Suche, Filter und Sortierung stehen in der URL und sind teilbar.

## Design

Orientiert an Apples Human Interface Guidelines: Systemschrift, gruppierte Listen, Kapsel-Labels,
helles und dunkles Erscheinungsbild nach Systemeinstellung, erhöhter Kontrast und reduzierte
Transparenz werden berücksichtigt. Alle Farb-Tokens stehen mit Kontrastwerten in `assets/css/style.css`.

## Lokal testen (optional)

Ruby installieren, dann `gem install bundler jekyll` und `jekyll serve` → http://localhost:4000/pharmaguides/
