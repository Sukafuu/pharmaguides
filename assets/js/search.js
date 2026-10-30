// Filtert, sortiert und durchsucht die serverseitig gerenderte Guide-Liste.
(function () {
  const list = document.getElementById('guide-list');
  if (!list) return;

  const form = document.getElementById('search-form');
  const input = document.getElementById('q');
  const sortSelect = document.getElementById('sort');
  const chips = Array.from(document.querySelectorAll('.label-filter button[data-label]'));
  const resetButton = document.getElementById('reset');
  const countEl = document.getElementById('result-count');
  const emptyEl = document.getElementById('empty');
  const cards = Array.from(list.children);

  const params = new URLSearchParams(location.search);
  const selected = new Set(params.getAll('labels'));
  input.value = params.get('q') || '';
  if (params.get('sort')) sortSelect.value = params.get('sort');

  const KEYS = ['title', 'labels', 'description', 'content'];
  let fuse = null;

  const cardLabels = (card) => (card.dataset.labels ? card.dataset.labels.split('|') : []);

  // Liefert url -> Score (kleiner = besser) oder null, wenn keine Suche aktiv ist.
  function searchScores(query) {
    const tokens = query.trim().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return null;
    const scores = new Map();
    if (fuse) {
      // Jedes Wort muss in irgendeinem Feld (fehlertolerant) vorkommen.
      const expression = { $and: tokens.map((t) => ({ $or: KEYS.map((k) => ({ [k]: t })) })) };
      for (const r of fuse.search(expression)) scores.set(r.item.url, r.score);
    } else {
      // Fallback ohne Suchindex: einfache Textsuche in den Karten.
      for (const card of cards) {
        const text = card.textContent.toLowerCase();
        if (tokens.every((t) => text.includes(t.toLowerCase()))) scores.set(card.dataset.url, 0);
      }
    }
    return scores;
  }

  const comparators = {
    newest: (a, b) => b.dataset.date - a.dataset.date,
    oldest: (a, b) => a.dataset.date - b.dataset.date,
    title: (a, b) => a.dataset.title.localeCompare(b.dataset.title, 'de'),
  };

  function render() {
    const scores = searchScores(input.value);
    const visible = cards.filter((card) => {
      const labels = cardLabels(card);
      const labelsOk = Array.from(selected).every((l) => labels.includes(l));
      return labelsOk && (!scores || scores.has(card.dataset.url));
    });

    const sort = sortSelect.value;
    if (sort === 'relevance' && scores) {
      visible.sort((a, b) => scores.get(a.dataset.url) - scores.get(b.dataset.url));
    } else {
      visible.sort(comparators[sort] || comparators.newest);
    }

    const visibleSet = new Set(visible);
    for (const card of cards) card.hidden = !visibleSet.has(card);
    list.append(...visible);

    for (const chip of chips) {
      chip.setAttribute('aria-pressed', String(selected.has(chip.dataset.label)));
    }
    for (const link of list.querySelectorAll('.label[data-label]')) {
      link.classList.toggle('active', selected.has(link.dataset.label));
    }
    resetButton.hidden = selected.size === 0 && !input.value;
    emptyEl.hidden = visible.length > 0;
    countEl.textContent = `${visible.length} von ${cards.length} Guides`;

    syncUrl();
  }

  function syncUrl() {
    const next = new URLSearchParams();
    if (input.value.trim()) next.set('q', input.value.trim());
    for (const l of selected) next.append('labels', l);
    if (sortSelect.value !== 'relevance') next.set('sort', sortSelect.value);
    const qs = next.toString();
    history.replaceState(null, '', qs ? `?${qs}` : location.pathname);
  }

  function toggleLabel(label) {
    if (selected.has(label)) selected.delete(label);
    else selected.add(label);
    render();
  }

  let debounce;
  input.addEventListener('input', () => {
    clearTimeout(debounce);
    debounce = setTimeout(render, 120);
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    render();
  });
  sortSelect.addEventListener('change', render);
  for (const chip of chips) chip.addEventListener('click', () => toggleLabel(chip.dataset.label));
  // Labels in den Karten filtern direkt, statt die Seite neu zu laden.
  list.addEventListener('click', (e) => {
    const link = e.target.closest('.label[data-label]');
    if (!link) return;
    e.preventDefault();
    toggleLabel(link.dataset.label);
  });
  resetButton.addEventListener('click', () => {
    selected.clear();
    input.value = '';
    render();
  });

  render();

  if (typeof Fuse === 'undefined') return;
  fetch(list.dataset.index)
    .then((res) => {
      if (!res.ok) throw new Error(`Suchindex: HTTP ${res.status}`);
      return res.json();
    })
    .then((docs) => {
      fuse = new Fuse(docs, {
        keys: [
          { name: 'title', weight: 3 },
          { name: 'labels', weight: 2 },
          { name: 'description', weight: 1.5 },
          { name: 'content', weight: 1 },
        ],
        includeScore: true,
        ignoreLocation: true,
        ignoreDiacritics: true,
        threshold: 0.35,
        minMatchCharLength: 2,
      });
      render();
    })
    .catch((err) => console.warn('Suche läuft ohne Index:', err));
})();
