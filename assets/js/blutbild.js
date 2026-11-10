(function () {
  "use strict";
  const query = document.getElementById("blood-query");
  if (!query) return;

  const groups = [...document.querySelectorAll(".blood-group")];
  const buttons = [...document.querySelectorAll("[data-group]")];
  const count = document.getElementById("blood-count");
  const empty = document.getElementById("blood-empty");
  const normalize = (text) => text.toLocaleLowerCase("de-DE").normalize("NFD").replace(/[̀-ͯ]/g, "");

  // Suche nur in Name und Abkürzung, damit "Eisen" nicht jede Erklärung trifft
  groups.forEach((group) => group.querySelectorAll(".blood-marker").forEach((marker) => {
    marker.dataset.search = normalize(marker.dataset.search);
  }));

  function update() {
    // Mehrere Gruppen: ODER; keine Auswahl: alle Gruppen
    const selected = buttons.filter((button) => button.getAttribute("aria-pressed") === "true").map((button) => button.dataset.group);
    const term = normalize(query.value.trim());
    let visible = 0;
    groups.forEach((group) => {
      const groupSelected = !selected.length || selected.includes(group.id);
      let groupVisible = 0;
      group.querySelectorAll(".blood-marker").forEach((marker) => {
        const show = groupSelected && (!term || marker.dataset.search.includes(term));
        marker.hidden = !show;
        if (show) groupVisible += 1;
      });
      group.hidden = groupVisible === 0;
      visible += groupVisible;
    });
    count.textContent = `${visible} ${visible === 1 ? "Wert" : "Werte"}`;
    empty.hidden = visible !== 0;
  }

  buttons.forEach((button) => button.addEventListener("click", () => {
    const pressed = button.getAttribute("aria-pressed") === "true";
    button.setAttribute("aria-pressed", String(!pressed));
    update();
  }));
  document.getElementById("blood-search").addEventListener("submit", (event) => event.preventDefault());
  query.addEventListener("input", update);
  ["blood-reset", "blood-empty-reset"].forEach((id) => document.getElementById(id).addEventListener("click", () => {
    query.value = "";
    buttons.forEach((button) => button.setAttribute("aria-pressed", "false"));
    update();
    query.focus();
  }));
})();
