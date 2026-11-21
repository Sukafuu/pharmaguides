/* Rechner: Peptid-Rekonstitution, Isotretinoin-Kumulativdosis, Kalorienbedarf & freies Testosteron */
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

  const localDateString = (date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  };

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

  /* --- Glas-Slider ---------------------------------------------------
     Natives <input type="range"> übernimmt Wert, Rasten, Tastatur und Screenreader.
     Darüber liegt ein Glas-Knopf, der per Feder dem Wert folgt, beim Ziehen
     elastisch in Zugrichtung nachgibt und sich mit der Geschwindigkeit dehnt. */
  function initGlassSlider(root) {
    const input = root.querySelector('input[type="range"]');
    const thumb = root.querySelector(".glass-slider-thumb");
    const fill = root.querySelector(".glass-slider-fill");
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const min = Number(input.min);
    const max = Number(input.max);
    const MAX_GIVE = 14; // px, so weit gibt der Knopf höchstens nach
    let x = 0, velocity = 0, press = 0, give = 0, dragging = false, frame = 0;

    const restX = () => {
      const width = root.clientWidth;
      const thumbWidth = thumb.offsetWidth;
      return thumbWidth / 2 + ((input.value - min) / (max - min)) * (width - thumbWidth);
    };

    function render(stretch) {
      const base = 1 + 0.25 * press;
      thumb.style.transform = `translateX(${x}px) scale(${base * (1 + stretch)}, ${base * (1 - stretch * 0.45)})`;
      fill.style.width = `${Math.max(x, 0)}px`;
    }

    function step() {
      const target = restX() + (dragging ? give : 0);
      const pressTarget = dragging ? 1 : 0;
      if (reducedMotion.matches) {
        x = target;
        velocity = 0;
        press = pressTarget;
      } else {
        velocity = (velocity + (target - x) * 0.2) * 0.7;
        x += velocity;
        press += (pressTarget - press) * 0.25;
      }
      const stretch = reducedMotion.matches ? 0 : Math.min(Math.abs(velocity) * 0.03 + Math.abs(give) / 70, 0.4);
      render(stretch);

      const settled = Math.abs(target - x) < 0.1 && Math.abs(velocity) < 0.05 && Math.abs(pressTarget - press) < 0.01;
      if (settled) {
        x = target;
        press = pressTarget;
        render(Math.abs(give) / 70);
        frame = 0;
      } else {
        frame = requestAnimationFrame(step);
      }
    }

    const kick = () => {
      if (!frame) frame = requestAnimationFrame(step);
    };

    function onMove(event) {
      // Abstand Zeiger ↔ eingerastete Position, weich begrenzt (Gummiband)
      const offset = event.clientX - root.getBoundingClientRect().left - restX();
      give = Math.sign(offset) * MAX_GIVE * (1 - Math.exp(-Math.abs(offset) / (MAX_GIVE * 2.5)));
      kick();
    }

    function release() {
      dragging = false;
      give = 0;
      root.classList.remove("is-active");
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
      kick();
    }

    input.addEventListener("pointerdown", (event) => {
      dragging = true;
      root.classList.add("is-active");
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", release);
      window.addEventListener("pointercancel", release);
      onMove(event);
    });
    input.addEventListener("input", kick);
    new ResizeObserver(() => {
      x = restX();
      render(0);
    }).observe(root);

    x = restX();
    render(0);
  }

  document.querySelectorAll("[data-glass-slider]").forEach(initGlassSlider);

  /* --- Peptid-Rechner ------------------------------------------------ */
  const peptide = document.getElementById("peptide-calc");
  if (peptide) {
    const doseUnitLabel = peptide.querySelector("[data-dose-unit]");
    const syringeInput = peptide.elements.syringe;
    const syringeVolumeInput = peptide.elements.syringeVolume;

    function syncSyringeControl(source, target, convert) {
      const sync = () => {
        const value = convert(source.value);
        if (target.value !== value) {
          target.value = value;
          target.dispatchEvent(new Event("input"));
        }
      };
      source.addEventListener("input", sync);
      source.addEventListener("change", sync);
    }

    syncSyringeControl(syringeInput, syringeVolumeInput, (value) => (Number(value) / 100).toFixed(2));
    syncSyringeControl(syringeVolumeInput, syringeInput, (value) => String(Math.round(Number(value) * 100)));

    bind(peptide, function () {
      const amountMg = readNumber(peptide.elements.amount);
      const waterMl = readNumber(peptide.elements.water);
      const doseInput = readNumber(peptide.elements.dose);
      const doseUnit = checked(peptide, "doseUnit");
      const syringeUnits = Number(syringeInput.value);
      const syringeVolume = Number(syringeVolumeInput.value);
      const syringeVolumeLabel = `${fmt(syringeVolume, 2)} ml`;
      const syringeLabel = `${syringeUnits} IE · ${syringeVolumeLabel}`;

      doseUnitLabel.textContent = doseUnit;
      setText("pep-syringe-out", syringeLabel);
      setText("pep-syringe-volume-out", syringeVolumeLabel);
      syringeInput.setAttribute("aria-valuetext", syringeLabel.replace(" ·", ","));
      syringeVolumeInput.setAttribute("aria-valuetext", syringeVolumeLabel);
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
    const startDateInput = iso.elements.startDate;
    startDateInput.value = localDateString(new Date());
    bind(iso, function () {
      const weight = readNumber(iso.elements.weight);
      const daily = readNumber(iso.elements.daily);
      const takenDaysInput = iso.elements.taken;
      const takenDaysValue = readNumber(takenDaysInput, { allowZero: true });
      const takenTotalInput = iso.elements.takenTotal;
      const useTotal = takenTotalInput.value.trim() !== "";
      const takenTotal = useTotal ? readNumber(takenTotalInput, { allowZero: true }) : null;
      if (!useTotal) takenTotalInput.setAttribute("aria-invalid", "false");
      const takenDays = takenDaysValue !== null && Number.isInteger(takenDaysValue) ? takenDaysValue : null;
      if (takenDaysValue !== null && takenDays === null) takenDaysInput.setAttribute("aria-invalid", "true");
      // Gesamtmenge (Fallback bei wechselnden Dosen) hat Vorrang; Einnahmetage gelten dann nicht.
      if (useTotal) takenDaysInput.setAttribute("aria-invalid", "false");
      const takenValid = useTotal ? takenTotal !== null : takenDays !== null;
      const targetPerKg = Number(checked(iso, "target"));
      const startDate = startDateInput.value ? new Date(`${startDateInput.value}T00:00:00`) : null;
      const validStartDate = startDate && Number.isFinite(startDate.getTime());

      if (weight === null || daily === null || !takenValid || !validStartDate) {
        ["iso-months", "iso-days", "iso-total", "iso-taken-mg", "iso-remaining", "iso-mgkg", "iso-range", "iso-meter-max"].forEach((id) => setText(id, "–"));
        const endDateOutput = document.getElementById("iso-end-date");
        endDateOutput.removeAttribute("datetime");
        endDateOutput.textContent = "–";
        setText("iso-formula", "");
        setMeter("iso-meter", 0);
        showCallout("iso-rating", "Bitte Körpergewicht und Tagesdosis größer als 0, bisherige Einnahmetage als ganze Zahl ab 0 bzw. Gesamtmenge ab 0 mg und ein gültiges Berechnungsdatum eingeben.", true);
        return;
      }

      const total = weight * targetPerKg;
      const taken = useTotal ? takenTotal : takenDays * daily;
      const remaining = Math.max(total - taken, 0);
      const days = Math.ceil(remaining / daily);
      const months = days / 30.44;
      const mgPerKg = daily / weight;
      const endDate = new Date(startDate);
      endDate.setDate(endDate.getDate() + days);

      setText("iso-months", fmt(months));
      setText("iso-days", fmt(days, 0));
      const endDateOutput = document.getElementById("iso-end-date");
      endDateOutput.dateTime = localDateString(endDate);
      endDateOutput.textContent = new Intl.DateTimeFormat("de-DE", { dateStyle: "long" }).format(endDate);
      setText("iso-total", fmt(total, 0));
      setText("iso-taken-mg", fmt(taken, 0));
      setText("iso-remaining", fmt(remaining, 0));
      setText("iso-mgkg", fmt(mgPerKg, 2));
      setText("iso-range", `${fmt(weight * 0.3, 0)}–${fmt(weight * 0.5, 0)}`);
      setText("iso-meter-max", `${fmt(total, 0)} mg`);
      setText("iso-duration-label", taken > 0 ? "Verbleibende Therapiedauer" : "Voraussichtliche Therapiedauer");
      setMeter("iso-meter", taken / total);
      setText(
        "iso-formula",
        `${fmt(weight)} kg × ${targetPerKg} mg/kg = ${fmt(total, 0)} mg · ` +
        (useTotal
          ? `${fmt(taken, 0)} mg eingenommen (Gesamtmenge) · `
          : `${fmt(takenDays, 0)} Tage × ${fmt(daily)} mg/Tag = ${fmt(taken, 0)} mg eingenommen · `) +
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
    const TEF_SHARE = 0.085;
    const KCAL_PER_G = { protein: 4.1, carbs: 4.1, fat: 9.3 };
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
          weeklyKcal += met * weight * (minutes / 60) * perWeek;
        }
      });
      return valid ? weeklyKcal / 7 : null;
    }

    // Eiweiß und Fett nach fettfreier Masse (mit Obergrenze), Kohlenhydrate füllen den Rest.
    function splitMacros(target, leanMass, male) {
      const protein = Math.min(leanMass * 2.36, 200);
      const fat = Math.min(leanMass * (male ? 1.15 : 1.25), male ? 85 : 95);
      const carbs = Math.max(target - protein * KCAL_PER_G.protein - fat * KCAL_PER_G.fat, 0) / KCAL_PER_G.carbs;
      return { protein, carbs, fat };
    }

    function setMacros(macros) {
      const kcalOf = macros && Object.fromEntries(Object.keys(MACROS).map((name) => [name, macros[name] * KCAL_PER_G[name]]));
      const total = kcalOf && kcalOf.protein + kcalOf.carbs + kcalOf.fat;
      Object.entries(MACROS).forEach(([name, label]) => {
        const share = macros ? kcalOf[name] / total : 0;
        const grams = macros ? fmt(macros[name], 1) : "–";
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

      // Ohne gemessenen KFA: Schätzung über den BMI (Deurenberg, Erwachsene).
      const bmi = method === "katch" ? 0 : weight / (height / 100) ** 2;
      const fatPercent = method === "katch"
        ? Math.round(bodyfat)
        : Math.round(Math.min(Math.max(1.2 * bmi + 0.23 * age - (male ? 16.2 : 5.4), 0), 75));
      const leanMass = weight * (1 - fatPercent / 100);
      const bmr = Math.round(19.7 * leanMass + 413);
      const kfaFormula = method === "katch"
        ? ""
        : `KFA: 1,2 × BMI ${fmt(bmi)} + 0,23 × ${fmt(age, 0)} − ${male ? "16,2" : "5,4"} ≈ ${fmt(fatPercent, 0)} % · `;
      const bmrFormula = `19,7 × ${fmt(leanMass)} kg fettfreie Masse + 413 = ${kcalText(bmr)} kcal`;

      const stepsKcal = Math.round(steps * weight * 0.00051);
      const fidgetKcal = Math.round(bmr * fidgetShare);
      const trainingKcal = Math.round(training);
      const subtotal = bmr + stepsKcal + fidgetKcal + trainingKcal;
      const tefKcal = Math.round(subtotal * TEF_SHARE);
      const tdee = subtotal + tefKcal;
      const delta = Math.round((tdee * Number(goal)) / 10) * 10;
      const target = tdee + delta;

      setText("kcal-goal-label", `Kalorienbedarf zum ${goalNames[goal]}`);
      setText("kcal-target", kcalText(target));
      setText("kcal-bmr", kcalText(bmr));
      setText("kcal-steps-out", kcalText(stepsKcal));
      setText("kcal-fidget-out", kcalText(fidgetKcal));
      setText("kcal-training-out", kcalText(trainingKcal));
      setText("kcal-tef", kcalText(tefKcal));
      setText("kcal-tdee", kcalText(tdee));
      setMacros(splitMacros(target, leanMass, male));
      setText(
        "kcal-goal-sub",
        delta === 0
          ? "Entspricht Ihrem Gesamtumsatz."
          : `${delta > 0 ? "+" : "−"}${kcalText(Math.abs(delta))} kcal pro Tag ≈ ${fmt((Math.abs(delta) * 7) / KCAL_PER_KG_FAT, 2)} kg pro Woche`
      );
      setText(
        "kcal-formula",
        `${kfaFormula}Grundumsatz: ${bmrFormula} · ` +
        `Schritte: ${fmt(steps, 0)} × ${fmt(weight)} kg × 0,00051 = ${kcalText(stepsKcal)} kcal · ` +
        `Gesamtumsatz: (${kcalText(bmr)} + ${kcalText(stepsKcal)} + ${kcalText(fidgetKcal)} + ${kcalText(trainingKcal)}) × 1,085 = ${kcalText(tdee)} kcal`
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

  /* --- Freies-Testosteron-Rechner (Vermeulen 1999) ------------------- */
  const ft = document.getElementById("ft-calc");
  if (ft) {
    const KTS = 1e9; // Assoziationskonstante Testosteron–SHBG (l/mol)
    const KTA = 36000; // Assoziationskonstante Testosteron–Albumin (l/mol)
    const MWA = 69000; // Molekulargewicht Albumin (g/mol)
    const UG_TO_NMOL = 3.467; // 1 µg/l Testosteron = 3,467 nmol/l

    bind(ft, function () {
      const albumin = readNumber(ft.elements.albumin);
      const testosteron = readNumber(ft.elements.total, { allowZero: true });
      const shbg = readNumber(ft.elements.shbg, { allowZero: true });

      if (albumin === null || testosteron === null || shbg === null) {
        ["ft-free", "ft-bio"].forEach((id) => setText(id, "–"));
        setText("ft-formula", "");
        showCallout("ft-rating", "Bitte die markierten Felder prüfen: Albumin größer als 0, Testosteron und SHBG ab 0.", true);
        return;
      }

      const tNmol = testosteron * UG_TO_NMOL;
      const n = KTA * (albumin / MWA) + 1;
      const a = KTS * n;
      const b = shbg - tNmol + n;
      const c = -tNmol / KTS;
      const freeM = (Math.sqrt(b * b - 4 * a * c) - b) / (2 * a);
      const free = Math.round(((freeM * KTS) / UG_TO_NMOL) * 1000) / 1000;
      const bio = Math.round(((n * freeM * KTS) / UG_TO_NMOL) * 1000) / 1000;

      setText("ft-free", fmt(free, 3));
      setText("ft-bio", fmt(bio, 3));
      setText(
        "ft-formula",
        `TT = ${fmt(testosteron, 3)} µg/l × 3,467 = ${fmt(tNmol, 3)} nmol/l · ` +
        `N = 36.000 × ${fmt(albumin, 2)} g/l ÷ 69.000 + 1 = ${fmt(n, 3)} · ` +
        `b = ${fmt(shbg, 2)} − ${fmt(tNmol, 3)} + ${fmt(n, 3)} = ${fmt(b, 3)} · ` +
        `FT = ${fmt(free, 3)} µg/l · BAT = ${fmt(n, 3)} × FT = ${fmt(bio, 3)} µg/l`
      );
      showCallout("ft-rating", "");
    });
  }
})();
