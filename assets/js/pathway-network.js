(function () {
  "use strict";

  // Globales Signalweg-Netzwerk (/compounds/netzwerk/).
  // Datenbasis wie beim Einzel-Flowchart: _data/pathways.yml – gleiche Bezeichnung = gleicher Knoten.
  // Graph: Wirkstoff → Signalweg/Target (Kante trägt den Modus) → erwünschte Wirkung / Risiko.
  // Jede Kante merkt sich, welche Wirkstoffe über sie laufen, damit der Pfad eines Wirkstoffs exakt bleibt.

  const root = document.querySelector("[data-network]");
  if (!root) return;

  const MODE_SIGN = { aktiviert: "↑", hemmt: "↓", moduliert: "⇄" };
  const DASH = { aktiviert: [], hemmt: [5, 4], moduliert: [2, 3] };
  const KIND_NAME = {
    compound: "Wirkstoff",
    pathway: "Signalweg / Target",
    effect: "Erwünschte Wirkung",
    risk: "Risiko / Nebenwirkung"
  };
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  function readJson(selector) {
    try {
      return JSON.parse(root.querySelector(selector).textContent);
    } catch (error) {
      return null;
    }
  }

  const flows = readJson("[data-network-flows]");
  const catalog = readJson("[data-network-compounds]");
  const classOrder = readJson("[data-network-classes]") || [];
  if (!flows || !Array.isArray(catalog)) return;

  const canvas = root.querySelector("[data-network-canvas]");
  const ctx = canvas.getContext("2d");
  const tooltip = root.querySelector("[data-network-tooltip]");
  const detail = root.querySelector("[data-network-detail]");
  const chips = root.querySelector("[data-network-chips]");
  const options = root.querySelector("[data-network-options]");
  const searchForm = root.querySelector("[data-network-search]");
  const searchInput = searchForm.querySelector("input");

  const normalize = (text) => text.toLocaleLowerCase("de-DE").normalize("NFD").replace(/[̀-ͯ]/g, "");

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  // ---------------------------------------------------------------------------
  // Graph aus den vorhandenen Daten ableiten
  // ---------------------------------------------------------------------------

  const nodes = [];
  const edges = [];
  const nodeIds = new Map();
  const edgeIds = new Map();
  const slugIds = new Map();

  function addNode(kind, key, label, extra) {
    const mapKey = `${kind}:${key}`;
    let id = nodeIds.get(mapKey);
    if (id === undefined) {
      id = nodes.length;
      nodes.push({ id, kind, label, x: 0, y: 0, r: 0, edges: [], compounds: new Set(), uses: [], ...extra });
      nodeIds.set(mapKey, id);
    }
    return id;
  }

  function addEdge(a, b, compound, mode) {
    const key = `${a}>${b}`;
    let id = edgeIds.get(key);
    if (id === undefined) {
      id = edges.length;
      edges.push({ a, b, mode: mode || null, target: nodes[b].kind, compounds: new Set() });
      edgeIds.set(key, id);
      nodes[a].edges.push(id);
      nodes[b].edges.push(id);
    }
    edges[id].compounds.add(compound);
  }

  function classRank(labels) {
    const ranks = (labels || []).map((label) => classOrder.indexOf(label)).filter((rank) => rank >= 0);
    return ranks.length ? Math.min(...ranks) : classOrder.length;
  }

  catalog
    .map((entry) => ({ ...entry, rank: classRank(entry.labels) }))
    .sort((a, b) => a.rank - b.rank || a.title.localeCompare(b.title, "de-DE"))
    .forEach((entry) => {
      let flow = flows[entry.slug];
      if (flow && flow.same_as) flow = flows[flow.same_as];
      if (!flow || !Array.isArray(flow.pathways) || flow.pathways.length === 0) return;

      const c = addNode("compound", entry.slug, entry.title, { slug: entry.slug, url: entry.url, links: [] });
      slugIds.set(entry.slug, c);
      flow.pathways.forEach((pathway) => {
        const p = addNode("pathway", pathway.name, pathway.name);
        addEdge(c, p, c, pathway.mode);
        nodes[p].compounds.add(c);
        nodes[p].uses.push({ compound: c, pathway });
        const outcomes = [];
        [["effect", pathway.effects], ["risk", pathway.risks]].forEach(([kind, labels]) => {
          (labels || []).forEach((label) => {
            const o = addNode(kind, label, label);
            addEdge(p, o, c);
            nodes[o].compounds.add(c);
            nodes[o].uses.push({ compound: c, pathway });
            outcomes.push(o);
          });
        });
        nodes[c].links.push({ pathway: p, mode: pathway.mode, info: pathway.info, outcomes });
      });
    });

  if (nodes.length === 0) return;

  const compoundNodes = nodes.filter((node) => node.kind === "compound");
  const counts = { compound: 0, pathway: 0, effect: 0, risk: 0 };
  nodes.forEach((node) => {
    counts[node.kind] += 1;
    node.degree = node.edges.length;
    node.r = node.kind === "compound" ? 6 : 3 + 1.8 * Math.sqrt(node.compounds.size);
    // Gewicht entscheidet, ab welcher Zoomstufe ein Label erscheint
    node.weight = node.kind === "compound" ? 4 + node.links.length : node.compounds.size;
    node.short = node.label.length > 34 ? `${node.label.slice(0, 32).trimEnd()}…` : node.label;
  });
  const labelOrder = [...nodes].sort((a, b) => b.weight - a.weight);

  // ---------------------------------------------------------------------------
  // Layout: Startpositionen nach Wirkstoffklasse, danach Force-Layout mit
  // Raster-Abstoßung (nur Nachbarzellen → linear statt quadratisch). Fester Seed → stabiles Bild.
  // ---------------------------------------------------------------------------

  function seeded(seed) {
    return function () {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function layout() {
    const random = seeded(237);
    const ring = Math.sqrt(nodes.length) * 22;
    compoundNodes.forEach((node, index) => {
      const angle = (index / compoundNodes.length) * Math.PI * 2;
      node.x = Math.cos(angle) * ring;
      node.y = Math.sin(angle) * ring;
    });
    // Signalwege, dann Wirkungen in die Mitte ihrer Vorgänger setzen
    ["pathway", "outcome"].forEach((stage) => {
      nodes.forEach((node) => {
        if (stage === "pathway" ? node.kind !== "pathway" : node.kind === "compound" || node.kind === "pathway") return;
        let x = 0;
        let y = 0;
        let count = 0;
        node.edges.forEach((id) => {
          const edge = edges[id];
          if (edge.b !== node.id) return;
          x += nodes[edge.a].x;
          y += nodes[edge.a].y;
          count += 1;
        });
        node.x = (x / count) * 0.8 + (random() - 0.5) * 60;
        node.y = (y / count) * 0.8 + (random() - 0.5) * 60;
      });
    });

    // Rechenkern auf Typed Arrays: monomorph und ohne Allokation pro Schritt
    const count = nodes.length;
    const x = Float64Array.from(nodes, (node) => node.x);
    const y = Float64Array.from(nodes, (node) => node.y);
    const vx = new Float64Array(count);
    const vy = new Float64Array(count);
    const r = Float64Array.from(nodes, (node) => node.r);
    const degree = Float64Array.from(nodes, (node) => node.degree);
    const from = Int32Array.from(edges, (edge) => edge.a);
    const to = Int32Array.from(edges, (edge) => edge.b);
    const cellOf = new Int32Array(count);
    const next = new Int32Array(count);
    let head = new Int32Array(0);

    const ITERATIONS = 240;
    const CELL = 72;
    const LINK = 34;
    const REPULSION = 2200;
    const CUTOFF = REPULSION / (CELL * CELL * CELL);

    for (let step = 0; step < ITERATIONS; step++) {
      const alpha = 1 - step / ITERATIONS;

      // Federn entlang der Kanten; der Knoten mit weniger Verbindungen bewegt sich stärker
      for (let e = 0; e < from.length; e++) {
        const a = from[e];
        const b = to[e];
        const dx = x[b] + vx[b] - x[a] - vx[a];
        const dy = y[b] + vy[b] - y[a] - vy[a];
        const distance = Math.sqrt(dx * dx + dy * dy) || 1;
        const force = ((distance - (r[a] + r[b] + LINK)) / distance) * alpha / Math.min(degree[a], degree[b]);
        const bias = degree[a] / (degree[a] + degree[b]);
        vx[b] -= dx * force * bias;
        vy[b] -= dy * force * bias;
        vx[a] += dx * force * (1 - bias);
        vy[a] += dy * force * (1 - bias);
      }

      // Abstoßung nur innerhalb benachbarter Rasterzellen (verkettete Listen je Zelle)
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (let i = 0; i < count; i++) {
        if (x[i] < minX) minX = x[i];
        if (x[i] > maxX) maxX = x[i];
        if (y[i] < minY) minY = y[i];
        if (y[i] > maxY) maxY = y[i];
      }
      const cols = Math.floor((maxX - minX) / CELL) + 1;
      const rows = Math.floor((maxY - minY) / CELL) + 1;
      if (head.length < cols * rows) head = new Int32Array(cols * rows);
      head.fill(-1, 0, cols * rows);
      for (let i = 0; i < count; i++) {
        const cell = Math.floor((y[i] - minY) / CELL) * cols + Math.floor((x[i] - minX) / CELL);
        cellOf[i] = cell;
        next[i] = head[cell];
        head[cell] = i;
      }
      for (let i = 0; i < count; i++) {
        const cx = cellOf[i] % cols;
        const cy = (cellOf[i] - cx) / cols;
        for (let gy = Math.max(0, cy - 1); gy <= Math.min(rows - 1, cy + 1); gy++) {
          for (let gx = Math.max(0, cx - 1); gx <= Math.min(cols - 1, cx + 1); gx++) {
            for (let j = head[gy * cols + gx]; j !== -1; j = next[j]) {
              if (j <= i) continue;
              let dx = x[j] - x[i];
              let dy = y[j] - y[i];
              let d2 = dx * dx + dy * dy;
              if (d2 > CELL * CELL) continue;
              if (d2 < 0.01) {
                dx = random() - 0.5;
                dy = random() - 0.5;
                d2 = dx * dx + dy * dy;
              }
              const distance = Math.sqrt(d2);
              let force = (REPULSION / (d2 * distance) - CUTOFF) * alpha;
              const overlap = r[i] + r[j] + 4 - distance;
              if (overlap > 0) force += (overlap / distance) * 0.5;
              vx[i] -= dx * force;
              vy[i] -= dy * force;
              vx[j] += dx * force;
              vy[j] += dy * force;
            }
          }
        }
      }

      for (let i = 0; i < count; i++) {
        vx[i] -= x[i] * 0.0025 * alpha;
        vy[i] -= y[i] * 0.0025 * alpha;
        const speed = Math.sqrt(vx[i] * vx[i] + vy[i] * vy[i]);
        if (speed > 40) {
          vx[i] *= 40 / speed;
          vy[i] *= 40 / speed;
        }
        x[i] += vx[i];
        y[i] += vy[i];
        vx[i] *= 0.6;
        vy[i] *= 0.6;
      }
    }

    nodes.forEach((node, i) => {
      node.x = x[i];
      node.y = y[i];
    });
  }

  layout();

  // ---------------------------------------------------------------------------
  // Auswahl und Hervorhebung
  // ---------------------------------------------------------------------------

  let selected = [];   // Wirkstoff-Knoten in Auswahlreihenfolge
  let focus = null;    // gewählter Signalweg- oder Wirkungsknoten
  let hovered = null;
  let highlight = null;

  // reach: Knoten → Wirkstoffe der Auswahl, die ihn erreichen; edges: aktive Kanten
  function computeHighlight(compoundIds, nodeId) {
    const reach = new Map();
    const active = new Set();
    const touch = (id, compound) => {
      let set = reach.get(id);
      if (!set) reach.set(id, (set = new Set()));
      if (compound != null) set.add(compound);
    };

    if (nodeId != null) {
      const target = nodes[nodeId];
      touch(nodeId);
      target.edges.forEach((id) => {
        const edge = edges[id];
        if (target.kind === "pathway") {
          active.add(id);
          touch(edge.a === nodeId ? edge.b : edge.a);
          return;
        }
        if (edge.b !== nodeId) return;
        active.add(id);
        touch(edge.a);
        edge.compounds.forEach((compound) => {
          active.add(edgeIds.get(`${compound}>${edge.a}`));
          touch(compound);
        });
      });
      return { reach, edges: active, shared: new Set() };
    }

    compoundIds.forEach((c) => {
      touch(c, c);
      nodes[c].links.forEach((link) => {
        touch(link.pathway, c);
        active.add(edgeIds.get(`${c}>${link.pathway}`));
        link.outcomes.forEach((o) => {
          touch(o, c);
          active.add(edgeIds.get(`${link.pathway}>${o}`));
        });
      });
    });
    const shared = new Set();
    if (compoundIds.length > 1) {
      reach.forEach((set, id) => {
        if (nodes[id].kind !== "compound" && set.size > 1) shared.add(id);
      });
    }
    return { reach, edges: active, shared };
  }

  function refreshHighlight() {
    if (selected.length) highlight = computeHighlight(selected, null);
    else if (focus != null) highlight = computeHighlight([], focus);
    else if (hovered != null) highlight = nodes[hovered].kind === "compound"
      ? computeHighlight([hovered], null)
      : computeHighlight([], hovered);
    else highlight = null;
    rebuildBuckets();
    requestDraw();
  }

  function selectCompound(id, additive) {
    focus = null;
    if (additive) {
      selected = selected.includes(id) ? selected.filter((c) => c !== id) : [...selected, id];
    } else {
      selected = selected.length === 1 && selected[0] === id ? [] : [id];
    }
    commit();
  }

  function focusNode(id) {
    selected = [];
    focus = focus === id ? null : id;
    commit();
  }

  function clearSelection() {
    selected = [];
    focus = null;
    commit();
  }

  function commit() {
    refreshHighlight();
    renderChips();
    renderDetail();
    syncUrl();
  }

  // ---------------------------------------------------------------------------
  // Zeichnen (Canvas, nur bei Änderungen; Kanten und Knoten gebündelt je Stil)
  // ---------------------------------------------------------------------------

  const view = { x: 0, y: 0, k: 1 };
  let width = 0;
  let height = 0;
  let ratio = 1;
  let colors = {};
  let fontFamily = "system-ui, sans-serif";
  let frame = 0;
  let edgeBuckets = [];
  const sx = new Float32Array(nodes.length);
  const sy = new Float32Array(nodes.length);
  const sr = new Float32Array(nodes.length);

  function readColors() {
    const style = getComputedStyle(root);
    const token = (name) => style.getPropertyValue(name).trim();
    colors = {
      text: token("--text"),
      secondary: token("--secondary"),
      tertiary: token("--tertiary"),
      surface: token("--surface"),
      bg: token("--bg-subtle"),
      accent: token("--accent"),
      warn: token("--warn"),
      line: token("--separator-strong")
    };
    fontFamily = getComputedStyle(document.body).fontFamily || fontFamily;
    nodes.forEach((node) => {
      node.labelWidth = 0;
    });
  }

  function edgeColor(edge) {
    if (edge.target === "risk") return colors.warn;
    if (edge.target === "effect") return colors.accent;
    return colors.text;
  }

  // Kanten-Bündel werden nur bei geänderter Auswahl neu berechnet, nicht pro Frame
  function rebuildBuckets() {
    const buckets = new Map();
    const put = (key, style, id) => {
      let bucket = buckets.get(key);
      if (!bucket) buckets.set(key, (bucket = { ...style, list: [] }));
      bucket.list.push(id);
    };
    edges.forEach((edge, id) => {
      const dash = edge.mode || "aktiviert";
      if (!highlight) {
        put(`idle-${dash}`, { order: 0, color: colors.line, width: 1, alpha: 1, dash }, id);
      } else if (highlight.edges.has(id)) {
        const strong = highlight.shared.has(edge.b);
        put(`on-${edge.target}-${dash}-${strong}`, {
          order: 2,
          color: edgeColor(edge),
          width: strong ? 2.4 : 1.4,
          alpha: 0.9,
          dash
        }, id);
      } else {
        put(`off-${dash}`, { order: 1, color: colors.line, width: 1, alpha: 0.3, dash }, id);
      }
    });
    edgeBuckets = [...buckets.values()].sort((a, b) => a.order - b.order);
  }

  function requestDraw() {
    if (!frame) frame = requestAnimationFrame(draw);
  }

  function nodePath(node, x, y, r) {
    if (node.kind === "risk") {
      const d = r * 1.25;
      ctx.moveTo(x, y - d);
      ctx.lineTo(x + d, y);
      ctx.lineTo(x, y + d);
      ctx.lineTo(x - d, y);
      ctx.closePath();
    } else {
      ctx.moveTo(x + r, y);
      ctx.arc(x, y, r, 0, Math.PI * 2);
    }
  }

  function drawNodes(list, alpha) {
    if (!list.length) return;
    ctx.globalAlpha = alpha;
    [["compound", colors.text], ["effect", colors.accent], ["risk", colors.warn], ["pathway", colors.surface]].forEach(([kind, fill]) => {
      ctx.beginPath();
      list.forEach((id) => {
        if (nodes[id].kind === kind) nodePath(nodes[id], sx[id], sy[id], sr[id]);
      });
      ctx.fillStyle = fill;
      ctx.fill();
      if (kind === "pathway") {
        ctx.strokeStyle = colors.secondary;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    });
    ctx.globalAlpha = 1;
  }

  function draw() {
    frame = 0;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    if (!width || !height) return;

    const margin = 40;
    // Beim Hineinzoomen wachsen Knoten langsamer als die Abstände – sonst verdecken Hubs alles
    const grow = view.k < 1 ? view.k : Math.sqrt(view.k);
    for (let i = 0; i < nodes.length; i++) {
      sx[i] = nodes[i].x * view.k + view.x;
      sy[i] = nodes[i].y * view.k + view.y;
      sr[i] = Math.max(nodes[i].kind === "compound" ? 2.5 : 1.5, nodes[i].r * grow);
    }
    const visible = (i) => sx[i] > -margin && sx[i] < width + margin && sy[i] > -margin && sy[i] < height + margin;

    // Kanten
    edgeBuckets.forEach((bucket) => {
      ctx.beginPath();
      bucket.list.forEach((id) => {
        const { a, b } = edges[id];
        if (Math.max(sx[a], sx[b]) < 0 || Math.min(sx[a], sx[b]) > width) return;
        if (Math.max(sy[a], sy[b]) < 0 || Math.min(sy[a], sy[b]) > height) return;
        ctx.moveTo(sx[a], sy[a]);
        ctx.lineTo(sx[b], sy[b]);
      });
      ctx.globalAlpha = bucket.alpha;
      ctx.strokeStyle = bucket.color;
      ctx.lineWidth = bucket.width;
      ctx.setLineDash(DASH[bucket.dash]);
      ctx.stroke();
    });
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;

    // Knoten: abgedimmte zuerst, hervorgehobene obenauf
    const dim = [];
    const lit = [];
    for (let i = 0; i < nodes.length; i++) {
      if (!visible(i)) continue;
      (!highlight || highlight.reach.has(i) ? lit : dim).push(i);
    }
    drawNodes(dim, 0.2);
    drawNodes(lit, 1);

    // Ringe: Auswahl (Akzent) und Schnittmengen (Textfarbe)
    if (highlight) {
      const ring = (ids, color, lineWidth, gap) => {
        if (!ids.length) return;
        ctx.beginPath();
        ids.forEach((id) => {
          ctx.moveTo(sx[id] + sr[id] + gap, sy[id]);
          ctx.arc(sx[id], sy[id], sr[id] + gap, 0, Math.PI * 2);
        });
        ctx.strokeStyle = color;
        ctx.lineWidth = lineWidth;
        ctx.stroke();
      };
      ring([...highlight.shared].filter(visible), colors.text, 2, 3);
      ring([...selected, ...(focus != null ? [focus] : [])].filter(visible), colors.accent, 3, 4);
    }

    drawLabels(visible);
  }

  // Labels in Bildschirmkoordinaten; Kollisionsprüfung über ein grobes Raster
  function drawLabels(visible) {
    const placed = new Map();
    const CELL = 120;
    const fits = (x, y, w, h) => {
      const keys = [];
      for (let gx = Math.floor(x / CELL); gx <= Math.floor((x + w) / CELL); gx++) {
        for (let gy = Math.floor(y / CELL); gy <= Math.floor((y + h) / CELL); gy++) {
          const key = `${gx},${gy}`;
          const cell = placed.get(key);
          if (cell && cell.some((r) => x < r.x + r.w && x + w > r.x && y < r.y + r.h && y + h > r.y)) return false;
          keys.push(key);
        }
      }
      const rect = { x, y, w, h };
      keys.forEach((key) => {
        if (!placed.has(key)) placed.set(key, []);
        placed.get(key).push(rect);
      });
      return true;
    };

    const pinned = [...selected, ...(focus != null ? [focus] : []), ...(hovered != null ? [hovered] : [])];
    const candidates = [...pinned];
    if (highlight) {
      const reachCount = (id) => highlight.reach.get(id).size;
      candidates.push(...[...highlight.shared].sort((a, b) => reachCount(b) - reachCount(a)));
      labelOrder.forEach((node) => {
        if (highlight.reach.has(node.id)) candidates.push(node.id);
      });
    } else {
      labelOrder.forEach((node) => {
        if (node.weight * view.k >= 7) candidates.push(node.id);
      });
    }

    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    const seen = new Set();
    let drawn = 0;
    for (const id of candidates) {
      if (seen.has(id) || drawn > 260) continue;
      seen.add(id);
      if (!visible(id)) continue;
      const node = nodes[id];
      const strong = node.kind === "compound" || pinned.includes(id);
      ctx.font = `${strong ? 600 : 500} ${strong ? 12 : 11}px ${fontFamily}`;
      if (!node.labelWidth || node.labelFont !== ctx.font) {
        node.labelWidth = ctx.measureText(node.short).width;
        node.labelFont = ctx.font;
      }
      const x = sx[id] + sr[id] + 5;
      const y = sy[id];
      if (!fits(x - 2, y - 8, node.labelWidth + 4, 16) && !pinned.includes(id)) continue;
      ctx.strokeStyle = colors.bg;
      ctx.lineWidth = 3;
      ctx.strokeText(node.short, x, y);
      ctx.fillStyle = node.kind === "risk" ? colors.warn : node.kind === "effect" ? colors.accent : colors.text;
      ctx.fillText(node.short, x, y);
      drawn += 1;
    }
  }

  // ---------------------------------------------------------------------------
  // Ansicht: Zoom, Pan, Einpassen
  // ---------------------------------------------------------------------------

  let minScale = 0.05;
  const MAX_SCALE = 6;
  let tween = 0;

  function clampScale(k) {
    return Math.min(MAX_SCALE, Math.max(minScale, k));
  }

  function zoomAt(px, py, factor) {
    const k = clampScale(view.k * factor);
    view.x = px - ((px - view.x) * k) / view.k;
    view.y = py - ((py - view.y) * k) / view.k;
    view.k = k;
    requestDraw();
  }

  function fitView(ids, animate) {
    const list = ids && ids.length ? ids : nodes.map((node) => node.id);
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    list.forEach((id) => {
      const node = nodes[id];
      x0 = Math.min(x0, node.x - node.r);
      y0 = Math.min(y0, node.y - node.r);
      x1 = Math.max(x1, node.x + node.r);
      y1 = Math.max(y1, node.y + node.r);
    });
    const pad = 48;
    // Rechts Platz für Labels lassen
    const k = Math.min(MAX_SCALE, 2.2, (width - pad * 2 - 120) / Math.max(x1 - x0, 1), (height - pad * 2) / Math.max(y1 - y0, 1));
    const target = {
      k: Math.max(k, 0.02),
      x: width / 2 - 60 - ((x0 + x1) / 2) * Math.max(k, 0.02),
      y: height / 2 - ((y0 + y1) / 2) * Math.max(k, 0.02)
    };
    if (!ids) minScale = target.k * 0.5;
    cancelAnimationFrame(tween);
    if (!animate || reduceMotion.matches) {
      Object.assign(view, target);
      requestDraw();
      return;
    }
    const start = { ...view };
    const began = performance.now();
    const stepTween = (now) => {
      const t = Math.min(1, (now - began) / 320);
      const e = 1 - Math.pow(1 - t, 3);
      view.k = start.k + (target.k - start.k) * e;
      view.x = start.x + (target.x - start.x) * e;
      view.y = start.y + (target.y - start.y) * e;
      draw();
      if (t < 1) tween = requestAnimationFrame(stepTween);
    };
    tween = requestAnimationFrame(stepTween);
  }

  function fitHighlight() {
    if (highlight) fitView([...highlight.reach.keys()], true);
  }

  // ---------------------------------------------------------------------------
  // Eingabe: Maus, Touch (Pinch), Tastatur
  // ---------------------------------------------------------------------------

  const pointers = new Map();
  let gesture = null;

  function localPoint(event) {
    const box = canvas.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  }

  function hitTest(point) {
    let best = null;
    let bestDistance = Infinity;
    for (let i = 0; i < nodes.length; i++) {
      const dx = sx[i] - point.x;
      const dy = sy[i] - point.y;
      const d2 = dx * dx + dy * dy;
      const reach = Math.max(sr[i], 6) + 3;
      if (d2 <= reach * reach && d2 < bestDistance) {
        best = i;
        bestDistance = d2;
      }
    }
    return best;
  }

  function setHover(id, point) {
    if (id !== hovered) {
      hovered = id;
      canvas.style.cursor = id != null ? "pointer" : "";
      if (!selected.length && focus == null) refreshHighlight();
      else requestDraw();
    }
    if (id == null) {
      tooltip.hidden = true;
      return;
    }
    const node = nodes[id];
    tooltip.textContent = "";
    tooltip.append(el("strong", null, node.label));
    tooltip.append(el("span", null, node.kind === "compound"
      ? `${KIND_NAME.compound} · ${node.links.length} Signalwege`
      : `${KIND_NAME[node.kind]} · ${node.compounds.size} ${node.compounds.size === 1 ? "Wirkstoff" : "Wirkstoffe"}`));
    tooltip.hidden = false;
    const flip = point.x > width - 240;
    tooltip.style.transform = `translate(${flip ? point.x - 12 : point.x + 14}px, ${point.y + 14}px)${flip ? " translateX(-100%)" : ""}`;
  }

  canvas.addEventListener("pointerdown", (event) => {
    canvas.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, localPoint(event));
    if (pointers.size === 1) {
      gesture = { start: localPoint(event), moved: false };
    } else if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      gesture = { pinch: Math.hypot(a.x - b.x, a.y - b.y), moved: true };
    }
  });

  canvas.addEventListener("pointermove", (event) => {
    const point = localPoint(event);
    if (!pointers.has(event.pointerId)) {
      if (event.pointerType === "mouse") setHover(hitTest(point), point);
      return;
    }
    const last = pointers.get(event.pointerId);
    pointers.set(event.pointerId, point);

    if (pointers.size === 2 && gesture && gesture.pinch) {
      const [a, b] = [...pointers.values()];
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, distance / gesture.pinch);
      gesture.pinch = distance;
      return;
    }
    if (!gesture) return;
    if (!gesture.moved && Math.hypot(point.x - gesture.start.x, point.y - gesture.start.y) > 4) {
      gesture.moved = true;
      canvas.classList.add("is-dragging");
      tooltip.hidden = true;
    }
    if (gesture.moved) {
      view.x += point.x - last.x;
      view.y += point.y - last.y;
      requestDraw();
    }
  });

  function endPointer(event) {
    if (!pointers.has(event.pointerId)) return;
    pointers.delete(event.pointerId);
    if (pointers.size > 0) {
      // Nach dem Pinch mit dem verbleibenden Finger weiter verschieben, ohne Klick auszulösen
      gesture = { start: [...pointers.values()][0], moved: true };
      return;
    }
    canvas.classList.remove("is-dragging");
    const wasClick = gesture && !gesture.moved && event.type === "pointerup";
    gesture = null;
    if (!wasClick) return;
    const id = hitTest(localPoint(event));
    if (id == null) {
      if (selected.length || focus != null) clearSelection();
      return;
    }
    if (nodes[id].kind === "compound") selectCompound(id, event.shiftKey || event.ctrlKey || event.metaKey);
    else focusNode(id);
  }

  canvas.addEventListener("pointerup", endPointer);
  canvas.addEventListener("pointercancel", endPointer);
  canvas.addEventListener("pointerleave", (event) => {
    if (event.pointerType === "mouse" && !pointers.size) setHover(null);
  });

  canvas.addEventListener("wheel", (event) => {
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? height : 1;
    const point = localPoint(event);
    zoomAt(point.x, point.y, Math.exp(-event.deltaY * unit * 0.0015));
  }, { passive: false });

  canvas.addEventListener("keydown", (event) => {
    const step = 60;
    const actions = {
      ArrowLeft: () => { view.x += step; },
      ArrowRight: () => { view.x -= step; },
      ArrowUp: () => { view.y += step; },
      ArrowDown: () => { view.y -= step; },
      "+": () => zoomAt(width / 2, height / 2, 1.25),
      "=": () => zoomAt(width / 2, height / 2, 1.25),
      "-": () => zoomAt(width / 2, height / 2, 0.8),
      "0": () => fitView(null, true),
      Escape: clearSelection
    };
    const action = actions[event.key];
    if (!action) return;
    event.preventDefault();
    action();
    requestDraw();
  });

  root.querySelectorAll("[data-network-zoom]").forEach((button) => button.addEventListener("click", () => {
    const mode = button.dataset.networkZoom;
    if (mode === "fit") {
      if (highlight && (selected.length || focus != null)) fitHighlight();
      else fitView(null, true);
    } else {
      zoomAt(width / 2, height / 2, mode === "in" ? 1.4 : 1 / 1.4);
    }
  }));

  // ---------------------------------------------------------------------------
  // Suche, Auswahl-Chips, Detailpanel
  // ---------------------------------------------------------------------------

  [...compoundNodes].sort((a, b) => a.label.localeCompare(b.label, "de-DE")).forEach((node) => {
    const option = document.createElement("option");
    option.value = node.label;
    options.append(option);
  });

  function findCompound(text, exact) {
    const term = normalize(text.trim());
    if (!term) return null;
    const match = compoundNodes.find((node) => normalize(node.label) === term)
      || (!exact && compoundNodes.find((node) => normalize(node.label).includes(term)));
    return match ? match.id : null;
  }

  function addFromSearch(id) {
    searchInput.value = "";
    if (!selected.includes(id)) selectCompound(id, true);
    fitHighlight();
  }

  // Nur Übernahme aus der Vorschlagsliste – sonst würde „GHK“ beim Weitertippen zu „GHK-Cu“ schon auslösen
  searchInput.addEventListener("input", (event) => {
    if (event.inputType && event.inputType !== "insertReplacementText") return;
    const id = findCompound(searchInput.value, true);
    if (id != null) addFromSearch(id);
  });
  searchForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const id = findCompound(searchInput.value, false);
    if (id != null) addFromSearch(id);
  });

  function renderChips() {
    chips.textContent = "";
    selected.forEach((id) => {
      const item = el("li");
      const chip = el("button", "token", nodes[id].label);
      chip.type = "button";
      chip.setAttribute("aria-pressed", "true");
      chip.setAttribute("aria-label", `${nodes[id].label} aus der Auswahl entfernen`);
      chip.addEventListener("click", () => selectCompound(id, true));
      item.append(chip);
      chips.append(item);
    });
    if (selected.length > 1) {
      const item = el("li");
      const reset = el("button", "text-button", "Auswahl aufheben");
      reset.type = "button";
      reset.addEventListener("click", clearSelection);
      item.append(reset);
      chips.append(item);
    }
  }

  function pick(id, text) {
    const button = el("button", "network-pick", text || nodes[id].label);
    button.type = "button";
    button.dataset.node = id;
    return button;
  }

  detail.addEventListener("click", (event) => {
    const button = event.target.closest("[data-node]");
    if (!button) return;
    const id = Number(button.dataset.node);
    if (nodes[id].kind === "compound") selectCompound(id, event.shiftKey || event.ctrlKey || event.metaKey);
    else focusNode(id);
    fitHighlight();
  });

  function head(title, badge, badgeKind) {
    const row = el("p", "flow-detail-head");
    row.append(el("strong", null, title));
    if (badge) row.append(el("span", `flow-detail-mode${badgeKind ? ` flow-detail-mode--${badgeKind}` : ""}`, badge));
    return row;
  }

  function section(label, items, kind) {
    if (!items.length) return [];
    const list = el("ul", `flow-detail-list${kind ? ` flow-detail-list--${kind}` : ""}`);
    items.forEach((content) => {
      const row = el("li");
      row.append(...content);
      list.append(row);
    });
    return [el("p", "flow-detail-label", label), list];
  }

  const modeText = (mode) => `${MODE_SIGN[mode] || "·"} ${mode}`;
  const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;
  const byLabel = (a, b) => nodes[a].label.localeCompare(nodes[b].label, "de-DE");

  function renderDetail() {
    detail.textContent = "";

    if (selected.length === 1) {
      const node = nodes[selected[0]];
      const title = head(node.label, KIND_NAME.compound);
      const link = el("a", "network-guide-link", "Guide lesen →");
      link.href = node.url;
      title.append(link);
      const outcomes = { effect: new Set(), risk: new Set() };
      node.links.forEach((entry) => entry.outcomes.forEach((o) => outcomes[nodes[o].kind].add(o)));
      detail.append(title,
        ...section(plural(node.links.length, "Signalweg", "Signalwege"), node.links.map((entry) => [
          pick(entry.pathway), ` (${modeText(entry.mode)}) – ${entry.info || ""}`
        ])),
        ...section("Das bringt es", [...outcomes.effect].sort(byLabel).map((o) => [pick(o)]), "effect"),
        ...section("Das kann es kosten", [...outcomes.risk].sort(byLabel).map((o) => [pick(o)]), "risk"));
      return;
    }

    if (selected.length > 1) {
      const names = (id) => [...highlight.reach.get(id)].map((c) => nodes[c].label).join(", ");
      const shared = [...highlight.shared].sort((a, b) => highlight.reach.get(b).size - highlight.reach.get(a).size || byLabel(a, b));
      const ofKind = (kind) => shared.filter((id) => nodes[id].kind === kind);
      const risksTotal = [...highlight.reach.keys()].filter((id) => nodes[id].kind === "risk").length;
      detail.append(head(`${selected.length} Wirkstoffe im Vergleich`, plural(shared.length, "Überschneidung", "Überschneidungen")));
      if (!shared.length) {
        detail.append(el("p", "flow-detail-info", "In der Datenbasis teilen diese Wirkstoffe keine Signalwege, Wirkungen oder Risiken."));
      }
      detail.append(
        ...section("Gemeinsame Signalwege / Targets", ofKind("pathway").map((id) => {
          const modes = nodes[id].uses
            .filter((use) => selected.includes(use.compound))
            .map((use) => `${nodes[use.compound].label} ${MODE_SIGN[use.pathway.mode] || "·"}`);
          return [pick(id), ` – ${modes.join(", ")}`];
        })),
        ...section("Kumulative Risiken", ofKind("risk").map((id) => [pick(id), ` – ${names(id)}`]), "risk"),
        ...section("Gemeinsame Wirkungen", ofKind("effect").map((id) => [pick(id), ` – ${names(id)}`]), "effect"),
        el("p", "flow-detail-hint", `${plural(risksTotal, "Risiko", "Risiken")} insgesamt, davon ${ofKind("risk").length} bei mehreren Wirkstoffen.`)
      );
      return;
    }

    if (focus != null) {
      const node = nodes[focus];
      if (node.kind === "pathway") {
        const outcomes = { effect: new Set(), risk: new Set() };
        node.edges.forEach((id) => {
          if (edges[id].a === focus) outcomes[nodes[edges[id].b].kind].add(edges[id].b);
        });
        detail.append(head(node.label, KIND_NAME.pathway),
          ...section(`${plural(node.compounds.size, "Wirkstoff setzt", "Wirkstoffe setzen")} hier an`, node.uses.map((use) => [
            pick(use.compound), ` (${modeText(use.pathway.mode)}) – ${use.pathway.info || ""}`
          ])),
          ...section("Erwünschte Folgen", [...outcomes.effect].sort(byLabel).map((o) => [pick(o)]), "effect"),
          ...section("Mögliche Risiken", [...outcomes.risk].sort(byLabel).map((o) => [pick(o)]), "risk"));
        return;
      }
      detail.append(head(node.label, KIND_NAME[node.kind], node.kind),
        ...section(`Tritt bei ${plural(node.compounds.size, "Wirkstoff", "Wirkstoffen")} auf`, node.uses.map((use) => [
          pick(use.compound), " über ", pick(nodeIds.get(`pathway:${use.pathway.name}`)), ` (${modeText(use.pathway.mode)})`
        ])));
      return;
    }

    detail.append(el("p", "flow-detail-hint",
      `${counts.compound} Wirkstoffe · ${counts.pathway} Signalwege/Targets · ${counts.effect} erwünschte Wirkungen · ${counts.risk} Risiken. Wählen Sie einen Knoten oder fügen Sie oben Wirkstoffe hinzu.`));
  }

  // ---------------------------------------------------------------------------
  // URL-Zustand (?c=slug,slug) – Auswahl ist teilbar
  // ---------------------------------------------------------------------------

  function syncUrl() {
    const url = new URL(window.location.href);
    if (selected.length) url.searchParams.set("c", selected.map((id) => nodes[id].slug).join(","));
    else url.searchParams.delete("c");
    history.replaceState(null, "", url);
  }

  function restoreUrl() {
    const param = new URLSearchParams(window.location.search).get("c");
    if (!param) return false;
    selected = param.split(",").map((slug) => slugIds.get(slug)).filter((id) => id != null);
    return selected.length > 0;
  }

  // ---------------------------------------------------------------------------
  // Start
  // ---------------------------------------------------------------------------

  readColors();
  const restored = restoreUrl();
  refreshHighlight();
  renderChips();
  renderDetail();

  let sized = false;
  function resize() {
    const box = canvas.getBoundingClientRect();
    ratio = window.devicePixelRatio || 1;
    width = box.width;
    height = box.height;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    if (!sized && width && height) {
      sized = true;
      fitView(null, false);
      if (restored) fitView([...highlight.reach.keys()], false);
    }
    draw();
  }

  if (typeof ResizeObserver === "function") new ResizeObserver(resize).observe(canvas);
  else window.addEventListener("resize", resize);
  resize();

  const retheme = () => {
    readColors();
    rebuildBuckets();
    requestDraw();
  };
  ["(prefers-color-scheme: dark)", "(prefers-contrast: more)"].forEach((query) => {
    const media = window.matchMedia(query);
    if (media.addEventListener) media.addEventListener("change", retheme);
  });
})();
