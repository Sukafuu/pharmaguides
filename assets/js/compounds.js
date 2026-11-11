(function () {
  "use strict";
  const list = document.getElementById("compound-list");
  if (!list) return;

  const cards = [...list.querySelectorAll(".compound-entry")];
  const buttons = [...document.querySelectorAll("[data-filter]")];
  const query = document.getElementById("compound-query");
  const count = document.getElementById("compound-count");
  const empty = document.getElementById("compound-empty");
  const jump = document.getElementById("compound-jump");
  const classOrder = list.dataset.classOrder.split("|");
  const facetLabels = new Set(list.dataset.facetLabels.split("|"));
  const FALLBACK = "Weitere Wirkstoffe";
  const normalize = (text) => text.toLocaleLowerCase("de-DE").normalize("NFD").replace(/[̀-ͯ]/g, "");
  const slug = (text) => "kategorie-" + normalize(text).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

  // Ohne Klassenfilter: nach Wirkstoffklasse gruppieren (Fallback: erstes Einsatzgebiet).
  // Mit Klassenfilter wäre das redundant, dann nach Einsatzgebiet gruppieren.
  // Aktiv gefilterte Labels werden bevorzugt, damit die Karte unter dem gesuchten Begriff erscheint.
  function groupOf(labels, groups) {
    const prefer = (candidates, active = []) => candidates.find((label) => active.includes(label)) || candidates[0];
    const areas = labels.filter((label) => label && !facetLabels.has(label));
    if (!groups.Wirkstoffklasse) {
      const classes = classOrder.filter((label) => labels.includes(label));
      if (classes.length) return { name: prefer(classes), rank: classOrder.indexOf(prefer(classes)) };
    }
    const area = prefer(areas, groups.Einsatzgebiet);
    return area ? { name: area, rank: classOrder.length } : { name: FALLBACK, rank: Infinity };
  }

  function render(visibleCards, groups) {
    const sections = new Map();
    visibleCards.forEach((card) => {
      const group = groupOf(card.dataset.labels.split("|"), groups);
      if (!sections.has(group.name)) sections.set(group.name, { ...group, cards: [] });
      sections.get(group.name).cards.push(card);
    });
    // Einzelne Einsatzgebiet-Treffer bilden keine eigene Kategorie
    sections.forEach((group, name) => {
      if (group.rank !== classOrder.length || group.cards.length > 1) return;
      if (!sections.has(FALLBACK)) sections.set(FALLBACK, { name: FALLBACK, rank: Infinity, cards: [] });
      sections.get(FALLBACK).cards.push(...group.cards);
      sections.delete(name);
    });
    sections.get(FALLBACK)?.cards.sort((a, b) => a.dataset.name.localeCompare(b.dataset.name, "de-DE"));
    const ordered = [...sections.values()].sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name, "de-DE"));

    list.replaceChildren(...ordered.map((group) => {
      const section = document.createElement("section");
      section.className = "compound-group";
      section.id = slug(group.name);
      section.setAttribute("aria-labelledby", `${section.id}-title`);
      const heading = document.createElement("h2");
      heading.className = "compound-group-title";
      heading.id = `${section.id}-title`;
      heading.innerHTML = `<span></span> <span class="compound-group-count"></span>`;
      heading.firstChild.textContent = group.name;
      heading.lastChild.textContent = group.cards.length;
      const ul = document.createElement("ul");
      ul.className = "list";
      ul.append(...group.cards);
      section.append(heading, ul);
      return section;
    }));

    jump.replaceChildren(...ordered.map((group) => {
      const link = document.createElement("a");
      link.className = "token";
      link.href = `#${slug(group.name)}`;
      link.textContent = `${group.name} · ${group.cards.length}`;
      return link;
    }));
    jump.hidden = ordered.length < 2;
  }

  function update() {
    // Jeder gewählte Filter muss zutreffen (UND), auch innerhalb einer Gruppe
    const groups = {};
    buttons.filter((button) => button.getAttribute("aria-pressed") === "true")
      .forEach((button) => (groups[button.dataset.group] ||= []).push(button.dataset.filter));
    const selected = Object.values(groups).flat();
    const term = normalize(query.value.trim());

    const visibleCards = cards.filter((card) => {
      const labels = card.dataset.labels.split("|");
      const matchesLabels = selected.every((label) => labels.includes(label));
      const matchesQuery = !term || normalize(`${card.dataset.name} ${card.textContent}`).includes(term);
      return matchesLabels && matchesQuery;
    });

    render(visibleCards, groups);
    const visible = visibleCards.length;
    count.textContent = `${visible} ${visible === 1 ? "Wirkstoff" : "Wirkstoffe"}`;
    empty.hidden = visible !== 0;
  }

  buttons.forEach((button) => button.addEventListener("click", () => {
    const pressed = button.getAttribute("aria-pressed") === "true";
    button.setAttribute("aria-pressed", String(!pressed));
    update();
  }));
  query.addEventListener("input", update);
  ["compound-reset", "compound-empty-reset"].forEach((id) => document.getElementById(id).addEventListener("click", () => {
    query.value = "";
    buttons.forEach((button) => button.setAttribute("aria-pressed", "false"));
    update();
    query.focus();
  }));
  update();
})();
