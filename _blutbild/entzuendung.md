---
title: Entzündungswerte
order: 3
description: Zeigen, ob im Körper eine Entzündung oder Infektion abläuft – aber nicht, wo.
markers:
- name: C-reaktives Protein
  abbr: CRP
  meaning: In der Leber gebildetes Akute-Phase-Eiweiß. Steigt innerhalb von 6–12 Stunden nach Beginn einer Entzündung und fällt nach Abheilen schnell wieder ab.
  ranges:
  - value: "< 5 mg/l"
  high: Bakterielle Infektionen (oft > 50 mg/l), Virusinfekte (meist mäßig), Autoimmunerkrankungen, Verletzungen, Operationen, Tumoren, nach sehr intensivem Training.
- name: Hochsensitives CRP
  abbr: hs-CRP
  meaning: Misst sehr niedrige CRP-Konzentrationen. Dient zur Abschätzung des Herz-Kreislauf-Risikos durch stille, chronische Gefäßentzündung.
  ranges:
  - label: Niedriges Risiko
    value: "< 1 mg/l"
  - label: Mittleres Risiko
    value: 1–3 mg/l
  - label: Hohes Risiko
    value: "> 3 mg/l"
  high: Übergewicht, Rauchen, Bewegungsmangel, Insulinresistenz, Arteriosklerose. Über 10 mg/l liegt eher eine akute Entzündung vor – dann nicht zur Risikobewertung verwenden.
- name: Blutkörperchensenkungsgeschwindigkeit
  abbr: BSG
  meaning: Wie schnell die roten Blutkörperchen in einem Röhrchen absinken. Unspezifisch und träge, aber nützlich zur Verlaufskontrolle chronischer Entzündungen.
  ranges:
  - label: Männer unter 50 J.
    value: "< 15 mm/h"
  - label: Männer ab 50 J.
    value: "< 20 mm/h"
  - label: Frauen unter 50 J.
    value: "< 20 mm/h"
  - label: Frauen ab 50 J.
    value: "< 30 mm/h"
  high: Infektionen, rheumatische Erkrankungen, Tumoren, Anämie, Schwangerschaft, Plasmozytom (oft > 100 mm/h).
  low: Polyglobulie, Sichelzellanämie – meist ohne Bedeutung.
- name: Procalcitonin
  abbr: PCT
  meaning: Steigt vor allem bei schweren bakteriellen Infektionen deutlich an, bei Virusinfekten kaum. Hilft bei der Entscheidung über Antibiotika.
  ranges:
  - label: Unauffällig
    value: "< 0,05 ng/ml"
  - label: Systemische Infektion unwahrscheinlich
    value: "< 0,5 ng/ml"
  - label: Sepsis wahrscheinlich
    value: "> 2 ng/ml"
  high: Bakterielle Sepsis, schwere Lungenentzündung, große Operationen, Verbrennungen.
---
