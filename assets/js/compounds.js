(function () {
  "use strict";
  const list = document.getElementById("compound-list");
  if (!list) return;

  const cards = [...list.querySelectorAll(".compound-entry")];
  const buttons = [...document.querySelectorAll("[data-filter]")];
  const query = document.getElementById("compound-query");
  const count = document.getElementById("compound-count");
  const empty = document.getElementById("compound-empty");
  const normalize = (text) => text.toLocaleLowerCase("de-DE").normalize("NFD").replace(/[\u0300-\u036f]/g, "");

  function update() {
    // Innerhalb einer Gruppe: ODER, zwischen Gruppen: UND
    const groups = {};
    buttons.filter((button) => button.getAttribute("aria-pressed") === "true")
      .forEach((button) => (groups[button.dataset.group] ||= []).push(button.dataset.filter));
    const selected = Object.values(groups);
    const term = normalize(query.value.trim());
    let visible = 0;

    cards.forEach((card) => {
      const labels = card.dataset.labels.split("|");
      const matchesLabels = selected.every((group) => group.some((label) => labels.includes(label)));
      const matchesQuery = !term || normalize(`${card.dataset.name} ${card.textContent}`).includes(term);
      const show = matchesLabels && matchesQuery;
      card.hidden = !show;
      if (show) visible += 1;
    });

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
})();
