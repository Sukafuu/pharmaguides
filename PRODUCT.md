# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primäre Zielgruppe:** Menschen, die sich bei akuten oder wiederkehrenden gesundheitlichen Beschwerden selbstmedikativ orientieren möchten, Symptome verstehen wollen und nach verschiedenen, verlässlichen Behandlungsmöglichkeiten suchen.
- **Nutzungssituation:** Im Alltag zu Hause oder unterwegs; vor dem Gang in die Apotheke oder zur Arztpraxis. Nutzer suchen in Momenten der Verunsicherung oder Unwohlsein schnelle, verständliche Antworten ohne Hürden.

## Product Purpose

PharmaGuides bietet allgemeinverständliche, evidenzbasierte Leitfäden und strukturierte Übersichten zur Selbstmedikation. Die Plattform existiert, um Ratsuchenden Orientierung im Dschungel von Symptomen, Wirkstoffen und Hausmitteln zu geben – objektiv, ohne medizinisches Fachchinesisch und mit klaren Grenzen, wann ärztliche Hilfe zwingend erforderlich ist. Erfolg bedeutet: Ratsuchende verstehen ihre Symptome in wenigen Minuten und finden eine sichere, wissenschaftlich belegte Lösung für ihr Anliegen.

## Positioning

Verständliche Evidenz statt Werbeversprechen oder unübersichtlicher Fachinformation: PharmaGuides bereitet medizinische und pharmazeutische Leitlinien so auf, dass Laien sie mühelos verstehen und sicher anwenden können. Jeder Guide bietet praxistaugliche Lösungswege, fundierte Quellenbelege und klare Abgrenzungen, welche Maßnahmen nachweislich helfen und welche nicht.

## Operating Context

- Schnelle Stichwortsuche und indikationsbezogenes Filtern nach Themen und Labels (z. B. Erkältung, Schmerz, Magen-Darm).
- Nutzung vorwiegend auf Smartphones und Desktops im akuten Bedarfsfall.
- Dient als Orientierungshilfe zur Vorbereitung auf das Apothekengespräch oder zur Klärung, ob ein Arztbesuch notwendig ist.

## Capabilities and Constraints

- **Such- und Filtersystem:** Fehlertolerante Client-Side-Suche (Fuse.js) mit Umlaute-Normalisierung und UND-verknüpften Label-Filtern; Filter und Suchanfragen sind direkt in der URL teilbar.
- **Evidenz & Quellen:** Jeder Guide enthält nachprüfbare Quellenangaben und Leitlinienverweise.
- **Red Flags & Grenzen:** Jeder Beratungs-Guide benennt zwingend Warnzeichen und Abbruchkriterien der Selbstmedikation.
- **Architektur:** Statische Jekyll-Seite auf GitHub Pages; blitzschnell, werbefrei, ohne Tracking, ohne Login oder Paywall.

## Brand Commitments

- **Name:** PharmaGuides.
- **Tonalität:** Empathisch, seriös, laienverständlich, lösungsorientiert und wissenschaftlich fundiert.
- **Design-Richtung:** Orientiert an Apples Human Interface Guidelines (klare Hierarchie, Depth & Materials, Obsidian-Dark-Mode & dezenter Smaragd-Akzent, Barrierefreiheit nach WCAG AA).

## Evidence on Hand

- Bestehende Guide-Dateien und Vorlagen unter `_guides/` (`beratung-bei-erkaeltung.md`, `lagerung-von-arzneimitteln.md`, `guide-vorlage.md`).
- Such- und Filtersystem unter `guides/index.html` und `assets/js/search.js`.

## Product Principles

1. **Verständlichkeit vor Fachjargon:** Komplexe medizinisch-pharmazeutische Zusammenhänge werden so übersetzt, dass jeder Ratsuchende sie sofort versteht.
2. **Lösungsorientiert mit Quellen:** Jeder Leitfaden führt zu konkreten, evidenzbasierten Lösungsoptionen und belegt diese transparent mit Quellen.
3. **Sicherheit und Grenzen aufzeigen:** Klare Warnsignale ("Red Flags") und die ehrliche Kennzeichnung der Grenzen der Selbstmedikation schützen Ratsuchende vor Fehlentscheidungen.
4. **Hürdenloser, barrierefreier Zugang:** Sofortige Ladezeiten, keine Registrierung, keine Werbung und ein barrierearmes Leseerlebnis auf allen Geräten.

## Accessibility & Inclusion

- Barrierefreie Typografie und Kontraste (WCAG AA/AAA-Orientierung).
- Vollständige Tastaturbedienbarkeit von Suche und Filterung.
- Screenreader-Unterstützung mit semantischem HTML5 und `aria-live`-Regionen.
- Respektierung von Benutzereinstellungen wie `prefers-reduced-motion` und `prefers-color-scheme`.
