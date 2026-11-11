(function () {
  "use strict";

  const MODE_SIGN = { aktiviert: "↑", hemmt: "↓", moduliert: "⇄" };

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function button(className, label) {
    const node = el("button", className);
    node.type = "button";
    node.setAttribute("aria-pressed", "false");
    node.append(label);
    return node;
  }

  function same(a, b) {
    if (!a || !b) return false;
    return a.type === b.type && a.index === b.index && a.label === b.label;
  }

  function build(section) {
    const dataScript = section.querySelector("[data-flow-data]");
    const chart = section.querySelector("[data-flow-chart]");
    const detail = section.querySelector("[data-flow-detail]");
    if (!dataScript || !chart || !detail) return;

    let pathways;
    try {
      pathways = JSON.parse(dataScript.textContent);
    } catch (error) {
      return;
    }
    if (!Array.isArray(pathways) || pathways.length === 0) return;

    const compound = section.dataset.compound || "Wirkstoff";

    // Ein Knoten je Wirkung – dieselbe Bezeichnung aus mehreren Signalwegen wird zusammengeführt.
    const outcomes = new Map();
    pathways.forEach((pathway, index) => {
      const add = (label, kind) => {
        let outcome = outcomes.get(label);
        if (!outcome) {
          outcome = { label, kind, sources: [] };
          outcomes.set(label, outcome);
        }
        outcome.sources.push(index);
      };
      (pathway.effects || []).forEach((label) => add(label, "effect"));
      (pathway.risks || []).forEach((label) => add(label, "risk"));
    });

    const all = [...outcomes.values()];
    const effects = all.filter((outcome) => outcome.kind === "effect");
    const risks = all.filter((outcome) => outcome.kind === "risk");
    const outcomeList = [...effects, ...risks];
    const outcomeIndex = new Map(outcomeList.map((outcome, index) => [outcome.label, index]));

    const links = el("div", "flow-links");
    links.setAttribute("aria-hidden", "true");
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("preserveAspectRatio", "none");
    links.append(svg);

    const grid = el("div", "flow-grid");
    const source = button("flow-node flow-node--compound", compound);
    source.setAttribute("aria-pressed", "true");
    source.setAttribute("aria-label", `Alle Signalwege von ${compound} anzeigen`);

    const columns = [
      { key: "source", heading: "Wirkstoff", items: [source] },
      { key: "pathways", heading: "Betroffene Signalwege", items: [] },
      { key: "outcomes", heading: "Was daraus folgt", items: [] }
    ];

    const pathwayNodes = pathways.map((pathway, index) => {
      const node = button("flow-node flow-node--pathway", pathway.name);
      node.dataset.mode = pathway.mode;
      node.append(el("span", "flow-node-mode", MODE_SIGN[pathway.mode] || "·"));
      node.setAttribute("aria-label", `Signalweg ${pathway.name}, ${pathway.mode}`);
      bind(node, { type: "pathway", index });
      columns[1].items.push(node);
      return node;
    });

    const outcomeNodes = outcomeList.map((outcome) => {
      const node = button(`flow-node flow-node--outcome flow-node--${outcome.kind}`, outcome.label);
      node.setAttribute("aria-label",
        `${outcome.kind === "risk" ? "Risiko" : "Wirkung"}: ${outcome.label}, aus ${outcome.sources.length} Signalweg(en)`);
      bind(node, { type: "outcome", label: outcome.label });
      columns[2].items.push(node);
      return node;
    });

    columns.forEach((column) => {
      const wrapper = el("div", `flow-col flow-col--${column.key}`);
      wrapper.append(el("p", "flow-col-heading", column.heading));
      const list = el("ul", "flow-col-list");
      column.items.forEach((item) => {
        const row = el("li");
        row.append(item);
        list.append(row);
      });
      wrapper.append(list);
      grid.append(wrapper);
    });

    chart.append(links, grid);

    let selection = null;
    let hovered = null;

    function bind(node, target) {
      node.addEventListener("click", () => {
        selection = same(selection, target) ? null : target;
        renderDetail();
        render();
      });
      node.addEventListener("pointerenter", (event) => {
        if (event.pointerType !== "mouse") return;
        hovered = target;
        render();
      });
      node.addEventListener("pointerleave", () => {
        if (!same(hovered, target)) return;
        hovered = null;
        render();
      });
      node.addEventListener("focus", () => {
        hovered = target;
        render();
      });
      node.addEventListener("blur", () => {
        if (!same(hovered, target)) return;
        hovered = null;
        render();
      });
    }

    source.addEventListener("click", () => {
      selection = null;
      hovered = null;
      renderDetail();
      render();
    });

    // Sichtbarer Zustand: Auswahl hat Vorrang, sonst zeigt der Hover eine Vorschau.
    function focusTarget() {
      return selection || hovered;
    }

    function related(target) {
      if (!target) return { pathways: null, outcomes: null };
      const active = new Set(target.type === "pathway" ? [target.index] : outcomes.get(target.label).sources);
      const reached = new Set();
      active.forEach((index) => {
        (pathways[index].effects || []).forEach((label) => reached.add(label));
        (pathways[index].risks || []).forEach((label) => reached.add(label));
      });
      // Bei einer gewählten Wirkung bleibt nur diese hervorgehoben.
      return { pathways: active, outcomes: target.type === "outcome" ? new Set([target.label]) : reached };
    }

    function render() {
      const target = focusTarget();
      const { pathways: active, outcomes: reached } = related(target);

      source.setAttribute("aria-pressed", String(!selection));
      pathwayNodes.forEach((node, index) => {
        const isTarget = target && target.type === "pathway" && target.index === index;
        node.setAttribute("aria-pressed", String(Boolean(selection) && selection.type === "pathway" && selection.index === index));
        node.classList.toggle("is-focus", Boolean(isTarget));
        node.classList.toggle("is-linked", Boolean(active) && !isTarget && active.has(index));
        node.classList.toggle("is-dimmed", Boolean(active) && !active.has(index));
      });
      outcomeNodes.forEach((node, index) => {
        const label = outcomeList[index].label;
        const isTarget = target && target.type === "outcome" && target.label === label;
        node.setAttribute("aria-pressed", String(Boolean(selection) && selection.type === "outcome" && selection.label === label));
        node.classList.toggle("is-focus", Boolean(isTarget));
        node.classList.toggle("is-linked", Boolean(reached) && !isTarget && reached.has(label));
        node.classList.toggle("is-dimmed", Boolean(reached) && !reached.has(label));
      });

      drawLinks(target, active);
    }

    function renderDetail() {
      detail.textContent = "";
      if (!selection) {
        detail.append(el("p", "flow-detail-hint",
          `${pathways.length} ${pathways.length === 1 ? "Signalweg" : "Signalwege"} · ${effects.length} erwünschte Wirkungen · ${risks.length} Risiken. Wähle einen Knoten für Details.`));
        return;
      }

      if (selection.type === "pathway") {
        const pathway = pathways[selection.index];
        const head = el("p", "flow-detail-head");
        head.append(el("strong", null, pathway.name));
        head.append(el("span", "flow-detail-mode", `${MODE_SIGN[pathway.mode] || "·"} ${pathway.mode}`));
        detail.append(head, el("p", "flow-detail-info", pathway.info));
        [["Das bringt es", pathway.effects, "effect"], ["Das kann es kosten", pathway.risks, "risk"]]
          .filter(([, items]) => items && items.length)
          .forEach(([heading, items, kind]) => {
            detail.append(el("p", "flow-detail-label", heading));
            const list = el("ul", `flow-detail-list flow-detail-list--${kind}`);
            items.forEach((item) => list.append(el("li", null, item)));
            detail.append(list);
          });
        return;
      }

      const outcome = outcomes.get(selection.label);
      const head = el("p", "flow-detail-head");
      head.append(el("strong", null, outcome.label));
      head.append(el("span", `flow-detail-mode flow-detail-mode--${outcome.kind}`,
        outcome.kind === "risk" ? "Risiko" : "erwünschte Wirkung"));
      detail.append(head, el("p", "flow-detail-label",
        outcome.sources.length === 1 ? "Entsteht über diesen Signalweg" : "Entsteht über diese Signalwege"));
      const list = el("ul", "flow-detail-list");
      outcome.sources.forEach((index) => {
        const row = el("li");
        row.append(el("strong", null, `${pathways[index].name} (${pathways[index].mode})`));
        row.append(document.createTextNode(` – ${pathways[index].info}`));
        list.append(row);
      });
      detail.append(list);
    }

    // Ohne Auswahl nur die Äste zu den Signalwegen; die Wirkungslinien erst,
    // wenn ein Knoten gewählt oder überfahren wird – sonst überlagern sie sich.
    function drawLinks(target, active) {
      svg.textContent = "";
      const box = chart.getBoundingClientRect();
      if (!box.width) return;
      const firstPathway = pathwayNodes[0].getBoundingClientRect();
      const firstOutcome = outcomeNodes[0].getBoundingClientRect();
      if (firstOutcome.left < firstPathway.right) return; // gestapeltes Layout (Mobil)

      svg.setAttribute("viewBox", `0 0 ${box.width} ${box.height}`);
      const sourceBox = source.getBoundingClientRect();
      const origin = { x: sourceBox.right - box.left, y: sourceBox.top + sourceBox.height / 2 - box.top };

      const curve = (a, b, state, mode) => {
        const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
        const mid = (a.x + b.x) / 2;
        path.setAttribute("d", `M${a.x} ${a.y} C${mid} ${a.y} ${mid} ${b.y} ${b.x} ${b.y}`);
        path.setAttribute("class", `flow-link flow-link--${state}`);
        if (mode) path.dataset.mode = mode;
        svg.append(path);
      };

      pathwayNodes.forEach((node, index) => {
        const nodeBox = node.getBoundingClientRect();
        const left = { x: nodeBox.left - box.left, y: nodeBox.top + nodeBox.height / 2 - box.top };
        const isActive = Boolean(active) && active.has(index);
        curve(origin, left, target ? (isActive ? "active" : "muted") : "idle", pathways[index].mode);
        if (!isActive) return;

        const right = { x: nodeBox.right - box.left, y: left.y };
        const targets = target.type === "outcome"
          ? [target.label]
          : [...(pathways[index].effects || []), ...(pathways[index].risks || [])];
        targets.forEach((label) => {
          const outcomeBox = outcomeNodes[outcomeIndex.get(label)].getBoundingClientRect();
          curve(right, {
            x: outcomeBox.left - box.left,
            y: outcomeBox.top + outcomeBox.height / 2 - box.top
          }, "active", pathways[index].mode);
        });
      });
    }

    renderDetail();
    render();

    let frame = 0;
    const redraw = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(render);
    };
    if (typeof ResizeObserver === "function") new ResizeObserver(redraw).observe(chart);
    else window.addEventListener("resize", redraw);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(redraw);
    window.addEventListener("beforeprint", redraw);
  }

  document.querySelectorAll("[data-flow]").forEach(build);
})();
