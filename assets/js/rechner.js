/* Rechner: Peptid-Rekonstitution & Isotretinoin-Kumulativdosis */
(function () {
  "use strict";

  const fmt = (value, digits = 1) =>
    value.toLocaleString("de-DE", { maximumFractionDigits: digits });

  // Liest eine positive Zahl (Komma oder Punkt als Dezimaltrenner); markiert ungültige Felder.
  function readNumber(input, { allowZero = false } = {}) {
    const raw = input.value.trim().replace(/\s/g, "").replace(",", ".");
    const value = raw === "" ? NaN : Number(raw);
    const valid = Number.isFinite(value) && (allowZero ? value >= 0 : value > 0);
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
})();
