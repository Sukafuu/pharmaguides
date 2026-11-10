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

Unter `/admin/` kann beim ersten Besuch ein Admin-Passwort festgelegt werden. Danach lassen sich dort das Admin-Passwort und das Website-Passwort ändern. Der Website-Schutz ist dauerhaft aktiv und kann weder im Panel noch über die API deaktiviert werden.

## Serverbetrieb mit echtem Zugriffsschutz

GitHub Pages kann HTML-Dateien nicht vor direkten Requests schützen. Für den Website-Schutz muss die Seite hinter dem enthaltenen serverseitigen Proxy betrieben werden:

1. Die Jekyll-Seite auf einem nicht öffentlich erreichbaren Origin bauen und bereitstellen.
2. Den Proxy mit Node.js 18 oder neuer starten: `UPSTREAM_URL=https://interner-origin.example npm start`.
3. Die öffentliche Domain ausschließlich auf den Proxy zeigen lassen. Die öffentliche GitHub-Pages-URL darf nicht als paralleler Origin bestehen bleiben.
4. `ACCESS_DATA_FILE` auf einen persistenten, nur für den Server lesbaren Speicher zeigen lassen.

Der Proxy speichert niemals das Passwort selbst, sondern nur einen gesalzenen scrypt-Hash. Nach der Anmeldung wird ausschließlich ein nicht aus dem Passwort ableitbarer, session-only HttpOnly-Token verwendet; er wird nicht in `localStorage` oder `sessionStorage` gespeichert. Der Website-Schutz ist immer aktiv: Jede HTML-Anfrage wird serverseitig geprüft, bevor sie den Origin erreicht. Ohne gültige Sitzung wird der Inhalt nicht vom Origin abgerufen; direkte Fetches und aufgerufene Links umgehen diese Prüfung nicht.

Wird die Seite direkt über GitHub Pages geöffnet, funktioniert der Zugriffsschutz absichtlich nicht: Das Admin-Panel meldet, dass der Proxy fehlt, statt unsichere Browser-Speicherung zu verwenden. GitHub Pages darf deshalb nicht als öffentliche Alternativ-URL bestehen bleiben.
