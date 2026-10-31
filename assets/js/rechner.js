/* Rechner: Peptid-Rekonstitution, Isotretinoin-Kumulativdosis & Kalorienbedarf */
(function () {
  "use strict";

  const fmt = (value, digits = 1) =>
    value.toLocaleString("de-DE", { maximumFractionDigits: digits });

  // Liest eine positive Zahl (Komma oder Punkt als Dezimaltrenner); markiert ungültige Felder.
  // `integer`: Punkte und Kommas gelten als Tausendertrenner (z. B. „7.000“ Schritte).
  function readNumber(input, { allowZero = false, integer = false, min = -Infinity, max = Infinity } = {}) {
    const compact = input.value.trim().replace(/\s/g, "");
    const raw = integer ? compact.replace(/[.,]/g, "") : compact.replace(",", ".");
    const value = raw === "" ? NaN : Number(raw);
    const valid = Number.isFinite(value) && (allowZero ? value >= 0 : value > 0) && value >= min && value <= max;
    input.setAttribute("aria-invalid", valid ? "false" : "true");
    return valid ? value : null;
  }

  const checked = (form, name) => form.querySelector(`input[name="${name}"]:checked`).value;

  function setText(id, text) {
    document.getElementById(id).textContent = text;
  }

  function setMeter(id, ratio) {
    const fill = document.getElementById(id);
    fill.style.width = `${Math.min(Math.max(ratio, 0), 1) * 100}%`;
    fill.classList.toggle("is-over", ratio > 1);
  }

  function showCallout(id, text, warn = false) {
    const el = document.getElementById(id);
    el.hidden = !text;
    el.textContent = text || "";
    el.classList.toggle("callout-warn", warn);
  }

  function bind(form, update) {
    form.addEventListener("input", update);
    form.addEventListener("change", update);
    form.addEventListener("submit", (event) => event.preventDefault());
    update();
  }

  /* --- Peptid-Rechner ------------------------------------------------ */
  const peptide = document.getElementById("peptide-calc");
  if (peptide) {
    const doseUnitLabel = peptide.querySelector("[data-dose-unit]");

    bind(peptide, function () {
      const amountMg = readNumber(peptide.elements.amount);
      const waterMl = readNumber(peptide.elements.water);
      const doseInput = readNumber(peptide.elements.dose);
      const doseUnit = checked(peptide, "doseUnit");
      const syringeUnits = Number(checked(peptide, "syringe"));

      doseUnitLabel.textContent = doseUnit;
      setText("pep-meter-max", `${syringeUnits} IE`);

      if (amountMg === null || waterMl === null || doseInput === null) {
        ["pep-units", "pep-volume", "pep-conc", "pep-per-unit", "pep-doses"].forEach((id) => setText(id, "–"));
        setText("pep-formula", "");
        setMeter("pep-meter", 0);
        showCallout("pep-warning", "Bitte alle Felder mit einer Zahl größer als 0 ausfüllen.", true);
        return;
      }

      const doseMcg = doseUnit === "mg" ? doseInput * 1000 : doseInput;
      const concMgPerMl = amountMg / waterMl;
      const volumeMl = doseMcg / 1000 / concMgPerMl;
      const units = volumeMl * 100;
      const mcgPerUnit = (concMgPerMl * 1000) / 100;
      const doses = (amountMg * 1000) / doseMcg;

      setText("pep-units", fmt(units));
      setText("pep-volume", fmt(volumeMl, 3));
      setText("pep-conc", fmt(concMgPerMl, 2));
      setText("pep-per-unit", fmt(mcgPerUnit, 1));
      setText("pep-doses", fmt(Math.floor(doses + 1e-9), 0));
      setMeter("pep-meter", units / syringeUnits);
      setText(
        "pep-formula",
        `${fmt(amountMg, 2)} mg ÷ ${fmt(waterMl, 2)} ml = ${fmt(concMgPerMl, 2)} mg/ml · ` +
        `${fmt(doseMcg / 1000, 3)} mg ÷ ${fmt(concMgPerMl, 2)} mg/ml = ${fmt(volumeMl, 3)} ml · ` +
        `${fmt(volumeMl, 3)} ml × 100 = ${fmt(units)} IE`
      );

      let warning = "";
      if (doses < 1) {
        warning = "Die Dosis ist größer als der gesamte Vial-Inhalt.";
      } else if (units > syringeUnits) {
        warning = `Die Dosis passt nicht in eine ${syringeUnits}-IE-Spritze. Größere Spritze wählen oder weniger Wasser verwenden.`;
      } else if (units < 2) {
        warning = "Weniger als 2 Einheiten lassen sich kaum genau abmessen. Mehr Wasser zum Auflösen verwenden.";
      }
      showCallout("pep-warning", warning, true);
    });
  }

  /* --- Isotretinoin-Rechner ------------------------------------------ */
  const iso = document.getElementById("iso-calc");
  if (iso) {
    bind(iso, function () {
      const weight = readNumber(iso.elements.weight);
      const daily = readNumber(iso.elements.daily);
      const taken = readNumber(iso.elements.taken, { allowZero: true });
      const targetPerKg = Number(checked(iso, "target"));

      if (weight === null || daily === null || taken === null) {
        ["iso-months", "iso-days", "iso-total", "iso-remaining", "iso-mgkg", "iso-range", "iso-meter-max"].forEach((id) => setText(id, "–"));
        setText("iso-formula", "");
        setMeter("iso-meter", 0);
        showCallout("iso-rating", "Bitte Körpergewicht und Tagesdosis mit einer Zahl größer als 0 ausfüllen.", true);
        return;
      }

      const total = weight * targetPerKg;
      const remaining = Math.max(total - taken, 0);
      const days = Math.ceil(remaining / daily);
      const months = days / 30.44;
      const mgPerKg = daily / weight;

      setText("iso-months", fmt(months));
      setText("iso-days", fmt(days, 0));
      setText("iso-total", fmt(total, 0));
      setText("iso-remaining", fmt(remaining, 0));
      setText("iso-mgkg", fmt(mgPerKg, 2));
      setText("iso-range", `${fmt(weight * 0.3, 0)}–${fmt(weight * 0.5, 0)}`);
      setText("iso-meter-max", `${fmt(total, 0)} mg`);
      setText("iso-duration-label", taken > 0 ? "Verbleibende Therapiedauer" : "Voraussichtliche Therapiedauer");
      setMeter("iso-meter", taken / total);
      setText(
        "iso-formula",
        `${fmt(weight)} kg × ${targetPerKg} mg/kg = ${fmt(total, 0)} mg · ` +
        `(${fmt(total, 0)} mg − ${fmt(taken, 0)} mg) ÷ ${fmt(daily)} mg/Tag = ${fmt(days, 0)} Tage · ` +
        `${fmt(daily)} mg ÷ ${fmt(weight)} kg = ${fmt(mgPerKg, 2)} mg/kg`
      );

      if (remaining === 0) {
        showCallout("iso-rating", "Die kumulative Zieldosis ist bereits erreicht.");
      } else if (mgPerKg < 0.3) {
        showCallout("iso-rating", "Niedrigdosis (unter 0,3 mg/kg/Tag): gut verträglich, die Therapie dauert entsprechend länger.");
      } else if (mgPerKg <= 0.5) {
        showCallout("iso-rating", "Im empfohlenen Leitlinienbereich von 0,3–0,5 mg/kg/Tag.");
      } else if (mgPerKg <= 1.0) {
        showCallout("iso-rating", "Klassische Standarddosis (0,5–1,0 mg/kg/Tag), meist bei schwerer Akne.");
      } else {
        showCallout("iso-rating", "Über 1,0 mg/kg/Tag liegt oberhalb der üblichen Dosierung. Bitte Eingabe prüfen und mit der Hautarztpraxis abklären.", true);
      }
    });
  }

  /* --- Kalorienbedarfsrechner ---------------------------------------- */
  const kcal = document.getElementById("kcal-calc");
  if (kcal) {
    const trainingList = document.getElementById("kcal-trainings");
    const trainingTemplate = document.getElementById("kcal-training-row");
    const addTraining = document.getElementById("kcal-add-training");
    const methodFields = kcal.querySelectorAll("[data-method]");
    const outputs = ["kcal-target", "kcal-bmr", "kcal-steps-out", "kcal-fidget-out", "kcal-training-out", "kcal-tef", "kcal-tdee"];
    const goalNames = { "-0.2": "Abnehmen", "0": "Halten", "0.1": "Zunehmen" };
    const KCAL_PER_KG_FAT = 7000;
    const FAT_SHARE = 0.25;
    const MACROS = { protein: "Eiweiß", carbs: "Kohlenhydrate", fat: "Fett" };
    let rowId = 0;

    const kcalText = (value) => fmt(Math.round(value), 0);

    function addTrainingRow() {
      const row = trainingTemplate.content.firstElementChild.cloneNode(true);
      rowId += 1;
      row.querySelectorAll("[data-name]").forEach((control) => {
        control.id = `kcal-training-${rowId}-${control.dataset.name}`;
        control.name = control.id;
      });
      row.querySelectorAll("[data-for]").forEach((label) => {
        label.htmlFor = `kcal-training-${rowId}-${label.dataset.for}`;
      });
      trainingList.append(row);
      syncTrainingEmpty();
      return row;
    }

    function syncTrainingEmpty() {
      document.getElementById("kcal-trainings-empty").hidden = trainingList.children.length > 0;
    }

    function syncMethod() {
      const method = checked(kcal, "bmrMethod");
      methodFields.forEach((field) => {
        field.hidden = field.dataset.method !== method;
        if (field.hidden) field.querySelectorAll("input").forEach((input) => input.removeAttribute("aria-invalid"));
      });
    }

    function readTrainings(weight) {
      let valid = true;
      let weeklyKcal = 0;
      trainingList.querySelectorAll(".training-row").forEach((row) => {
        const met = Number(row.querySelector('[data-name="type"]').value);
        const minutes = readNumber(row.querySelector('[data-name="minutes"]'), { integer: true, max: 600 });
        const perWeek = readNumber(row.querySelector('[data-name="perWeek"]'), { integer: true, max: 21 });
        if (minutes === null || perWeek === null) {
          valid = false;
        } else if (weight !== null) {
          // Netto-MET (MET − 1): Der Ruheumsatz steckt bereits im Grundumsatz.
          weeklyKcal += (met - 1) * weight * (minutes / 60) * perWeek;
        }
      });
      return valid ? weeklyKcal / 7 : null;
    }

    // Eiweiß nach Körpergewicht, Fett als Kalorienanteil, Kohlenhydrate füllen den Rest.
    function splitMacros(target, weight, cutting) {
      const protein = weight * (cutting ? 2 : 1.8);
      const fat = (target * FAT_SHARE) / 9;
      const carbs = Math.max(target - protein * 4 - fat * 9, 0) / 4;
      return { protein, carbs, fat };
    }

    function setMacros(macros) {
      const kcalOf = macros && { protein: macros.protein * 4, carbs: macros.carbs * 4, fat: macros.fat * 9 };
      const total = kcalOf && kcalOf.protein + kcalOf.carbs + kcalOf.fat;
      Object.entries(MACROS).forEach(([name, label]) => {
        const share = macros ? kcalOf[name] / total : 0;
        const grams = macros ? fmt(Math.round(macros[name]), 0) : "–";
        const percent = macros ? `${fmt(Math.round(share * 100), 0)} %` : "";
        const bar = document.getElementById(`kcal-${name}-bar`);
        bar.style.flexGrow = share;
        bar.title = macros ? `${label}: ${grams} g · ${percent} der Kalorien` : "";
        setText(`kcal-${name}`, grams);
        setText(`kcal-${name}-share`, percent);
      });
    }

    function calculate() {
      const method = checked(kcal, "bmrMethod");
      const male = checked(kcal, "sex") === "male";
      const weight = readNumber(kcal.elements.weight, { min: 30, max: 300 });
      const age = method === "mifflin" ? readNumber(kcal.elements.age, { min: 15, max: 100 }) : 0;
      const height = method === "mifflin" ? readNumber(kcal.elements.height, { min: 120, max: 230 }) : 0;
      const bodyfat = method === "katch" ? readNumber(kcal.elements.bodyfat, { min: 3, max: 60 }) : 0;
      const steps = readNumber(kcal.elements.steps, { allowZero: true, integer: true, max: 60000 });
      const training = readTrainings(weight);
      const fidgetShare = Number(checked(kcal, "fidget"));
      const goal = checked(kcal, "goal");

      if ([weight, age, height, bodyfat, steps, training].includes(null)) {
        outputs.forEach((id) => setText(id, "–"));
        setMacros(null);
        setText("kcal-goal-sub", "");
        setText("kcal-formula", "");
        showCallout("kcal-note", "Bitte die markierten Felder prüfen: Gewicht 30–300 kg, Alter 15–100 Jahre, Größe 120–230 cm, Körperfettanteil 3–60 %, Trainingsdauer und Häufigkeit größer als 0.", true);
        return false;
      }

      let bmr;
      let bmrFormula;
      if (method === "katch") {
        const leanMass = weight * (1 - bodyfat / 100);
        bmr = 370 + 21.6 * leanMass;
        bmrFormula = `370 + 21,6 × ${fmt(leanMass)} kg fettfreie Masse = ${kcalText(bmr)} kcal`;
      } else {
        bmr = 10 * weight + 6.25 * height - 5 * age + (male ? 5 : -161);
        bmrFormula = `10 × ${fmt(weight)} + 6,25 × ${fmt(height, 0)} − 5 × ${fmt(age, 0)} ${male ? "+ 5" : "− 161"} = ${kcalText(bmr)} kcal`;
      }

      // Netto-Kosten pro Schritt: Der Ruheumsatz steckt bereits im Grundumsatz.
      const stepsKcal = steps * weight * 0.0004;
      const fidgetKcal = bmr * fidgetShare;
      const subtotal = bmr + stepsKcal + fidgetKcal + training;
      const tdee = subtotal * 1.1;
      const roundTen = (value) => Math.round(value / 10) * 10;
      const delta = roundTen(tdee * Number(goal));
      const target = roundTen(tdee) + delta;

      setText("kcal-goal-label", `Kalorienbedarf zum ${goalNames[goal]}`);
      setText("kcal-target", kcalText(target));
      setText("kcal-bmr", kcalText(bmr));
      setText("kcal-steps-out", kcalText(stepsKcal));
      setText("kcal-fidget-out", kcalText(fidgetKcal));
      setText("kcal-training-out", kcalText(training));
      setText("kcal-tef", kcalText(tdee - subtotal));
      setText("kcal-tdee", kcalText(tdee));
      setMacros(splitMacros(target, weight, Number(goal) < 0));
      setText(
        "kcal-goal-sub",
        delta === 0
          ? "Entspricht Ihrem Gesamtumsatz."
          : `${delta > 0 ? "+" : "−"}${kcalText(Math.abs(delta))} kcal pro Tag ≈ ${fmt((Math.abs(delta) * 7) / KCAL_PER_KG_FAT, 2)} kg pro Woche`
      );
      setText(
        "kcal-formula",
        `Grundumsatz: ${bmrFormula} · ` +
        `Schritte: ${fmt(steps, 0)} × ${fmt(weight)} kg × 0,0004 =${kcalText(stepsKcal)} kcal · ` +
        `Gesamtumsatz: (${kcalText(bmr)} + ${kcalText(stepsKcal)} + ${kcalText(fidgetKcal)} + ${kcalText(training)}) × 1,1 = ${kcalText(tdee)} kcal`
      );

      if (target < bmr) {
        showCallout("kcal-note", "Die Zielzufuhr liegt unter dem Grundumsatz. Ein so großes Defizit sollte nicht ohne ärztliche oder ernährungsfachliche Begleitung über längere Zeit eingehalten werden.", true);
      } else {
        showCallout("kcal-note", "");
      }
      return true;
    }

    addTraining.addEventListener("click", () => {
      addTrainingRow().querySelector("select").focus();
      calculate();
    });

    trainingList.addEventListener("click", (event) => {
      const remove = event.target.closest("[data-remove]");
      if (!remove) return;
      remove.closest(".training-row").remove();
      syncTrainingEmpty();
      addTraining.focus();
      calculate();
    });

    kcal.addEventListener("change", (event) => {
      if (event.target.name === "bmrMethod") syncMethod();
    });

    addTrainingRow();
    syncMethod();
    bind(kcal, calculate);
  }
})();
