---
title: Hormone
order: 15
description: Hormonwerte schwanken nach Tageszeit, Zyklus und Alter stark. Geschlechtshormone und Cortisol am besten morgens zwischen 7 und 10 Uhr abnehmen lassen.
markers:
- name: Testosteron (gesamt)
  meaning: Wichtigstes männliches Geschlechtshormon, auch bei Frauen in kleinen Mengen vorhanden. Beeinflusst Muskelmasse, Libido, Stimmung, Blutbildung und Knochen.
  ranges:
  - label: Männer
    value: 2,5–8,4 ng/ml (8,6–29 nmol/l)
  - label: Frauen
    value: 0,1–0,5 ng/ml (0,3–1,7 nmol/l)
  high: Testosteron- oder Anabolika-Gabe; bei Frauen polyzystisches Ovarsyndrom (PCOS) oder selten Tumoren.
  low: Übergewicht, Schlafmangel, Alter, Opioide, Anabolika-Absetzen, Hypogonadismus, starkes Kaloriendefizit.
- name: Freies Testosteron
  meaning: Nicht an SHBG gebundener, biologisch aktiver Anteil. Wird meist aus Gesamttestosteron, SHBG und Albumin berechnet.
  ranges:
  - label: Männer
    value: ca. 50–210 pg/ml (berechnet, laborabhängig)
  high: Testosteron- oder Anabolika-Gabe, niedriges SHBG.
  low: Hypogonadismus, hohes SHBG.
- name: Sexualhormon-bindendes Globulin
  abbr: SHBG
  meaning: Transporteiweiß für Testosteron und Östradiol. Bestimmt, wie viel Hormon frei verfügbar ist.
  ranges:
  - label: Männer
    value: 18–54 nmol/l
  - label: Frauen (prämenopausal)
    value: 30–130 nmol/l
  high: Alter, Schilddrüsenüberfunktion, Lebererkrankung, Östrogene, „Pille“, starkes Kaloriendefizit.
  low: Übergewicht, Insulinresistenz, Anabolika, PCOS, Schilddrüsenunterfunktion.
- name: Östradiol
  abbr: E2
  meaning: Wichtigstes weibliches Geschlechtshormon. Bei Männern entsteht es aus Testosteron und ist für Knochen, Libido und Fettstoffwechsel nötig.
  ranges:
  - label: Männer
    value: 11–43 pg/ml (40–160 pmol/l)
  - label: Frauen
    value: zyklusabhängig ca. 30–400 pg/ml
  - label: Frauen (postmenopausal)
    value: "< 30 pg/ml"
  high: Bei Männern Übergewicht, Testosteron- oder Anabolika-Gabe, Lebererkrankung; kann Brustwachstum (Gynäkomastie) auslösen.
  low: Wechseljahre, Untergewicht, Leistungssport, Aromatasehemmer.
- name: Luteinisierendes Hormon
  abbr: LH
  meaning: Steuerhormon der Hirnanhangdrüse. Regt beim Mann die Testosteronbildung an und löst bei der Frau den Eisprung aus.
  ranges:
  - label: Männer
    value: 1,7–8,6 U/l
  - label: Frauen (Follikelphase)
    value: 2,4–12,6 U/l
  - label: Frauen (Zyklusmitte)
    value: 14–96 U/l
  - label: Frauen (postmenopausal)
    value: 7,7–59 U/l
  high: Versagen der Hoden oder Eierstöcke, Wechseljahre, PCOS (LH/FSH-Verhältnis erhöht).
  low: Testosteron- oder Anabolika-Gabe (Unterdrückung der eigenen Bildung), Störung der Hirnanhangdrüse, Untergewicht, Leistungssport.
- name: Follikelstimulierendes Hormon
  abbr: FSH
  meaning: Steuerhormon der Hirnanhangdrüse. Fördert beim Mann die Spermienbildung und bei der Frau die Eizellreifung.
  ranges:
  - label: Männer
    value: 1,5–12,4 U/l
  - label: Frauen (Follikelphase)
    value: 3,5–12,5 U/l
  - label: Frauen (postmenopausal)
    value: 25,8–134,8 U/l
  high: Wechseljahre, Schädigung der Hoden oder Eierstöcke.
  low: Testosteron- oder Anabolika-Gabe, Störung der Hirnanhangdrüse, Schwangerschaft.
- name: Prolaktin
  abbr: PRL
  meaning: Hormon der Hirnanhangdrüse, das die Milchbildung anregt. Hohe Werte unterdrücken die Geschlechtshormone.
  ranges:
  - label: Männer
    value: 4–15 ng/ml (86–324 mU/l)
  - label: Frauen
    value: 4,8–23,3 ng/ml (102–496 mU/l)
  high: Stress, Schwangerschaft und Stillzeit, Neuroleptika, Metoclopramid, Schilddrüsenunterfunktion, gutartige Tumoren der Hirnanhangdrüse (Prolaktinom), Nierenschwäche.
  low: Dopaminagonisten (z. B. Cabergolin), selten Ausfall der Hirnanhangdrüse.
- name: Cortisol (morgens)
  meaning: Stresshormon der Nebenniere mit ausgeprägtem Tagesrhythmus – morgens am höchsten, nachts am niedrigsten.
  ranges:
  - label: 7–10 Uhr
    value: 6,2–19,4 µg/dl (172–537 nmol/l)
  high: Akuter Stress, Schlafmangel, „Pille“ (mehr Bindungseiweiß), Kortisontherapie, Cushing-Syndrom.
  low: Nebenniereninsuffizienz (Morbus Addison), nach Absetzen einer längeren Kortisontherapie. Kann lebensbedrohlich sein.
- name: DHEA-S
  meaning: Vorstufe der Geschlechtshormone aus der Nebenniere. Nimmt mit dem Alter kontinuierlich ab.
  ranges:
  - label: Männer 25–34 J.
    value: 160–450 µg/dl
  - label: Frauen 25–34 J.
    value: 100–340 µg/dl
  high: PCOS, Nebennierentumoren, angeborene Störungen der Nebenniere, DHEA-Einnahme.
  low: Alter, Nebenniereninsuffizienz, Kortisontherapie.
- name: Insulinähnlicher Wachstumsfaktor 1
  abbr: IGF-1
  meaning: Wird in der Leber unter dem Einfluss von Wachstumshormon gebildet. Bildet die Wachstumshormon-Ausschüttung über den Tag gemittelt ab.
  ranges:
  - label: 20–30 J.
    value: ca. 115–360 ng/ml
  - label: 50–60 J.
    value: ca. 70–250 ng/ml (stark alters- und laborabhängig)
  high: Akromegalie, Gabe von Wachstumshormon oder GH-freisetzenden Peptiden, Schwangerschaft, Pubertät.
  low: Wachstumshormonmangel, Mangelernährung, Lebererkrankung, Schilddrüsenunterfunktion, schlecht eingestellter Diabetes.
- name: Prostataspezifisches Antigen
  abbr: PSA
  meaning: Eiweiß der Prostata. Dient zur Früherkennung und Verlaufskontrolle von Prostatakrebs, ist aber nicht krebsspezifisch.
  ranges:
  - label: Männer
    value: "< 4 ng/ml (ab ca. 45 J. als Verlaufswert sinnvoll)"
  high: Gutartige Prostatavergrößerung, Prostataentzündung, Prostatakrebs, Radfahren oder Samenerguss kurz vor der Messung, Testosterongabe.
  low: 5-Alpha-Reduktase-Hemmer (Finasterid, Dutasterid) halbieren den Wert etwa.
---
