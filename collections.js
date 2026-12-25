(function () {
  const Store = window.FrostStore;
  const grid = document.getElementById('collectionGrid');
  const search = document.getElementById('collectionSearch');
  const count = document.getElementById('collectionCount');
  const empty = document.createElement('div');
  empty.className = 'store-empty';
  empty.textContent = 'No collection matches your search.';
  let cards = [];
  function filter() {
    const query = search.value.trim().toLowerCase();
    const shown = cards.filter(function (entry) {
      entry.card.hidden = entry.text.indexOf(query) === -1;
      return !entry.card.hidden;
    }).length;
    empty.hidden = shown > 0;
    count.textContent = shown + (shown === 1 ? ' collection' : ' collections');
  }
  search.addEventListener('input', filter);
  Promise.all([
    Store.loadCollections(),
    Store.fetchJsonWithRetry(Store.capesJsonUrl, { cache: 'no-store' }, 2).catch(function () { return []; })
  ]).then(function (res) {
    const catalog = Array.isArray(res[1]) ? res[1] : [];
    const list = res[0].filter(Store.collectionActive).sort(function (a, b) {
      const la = a.limitedUntil ? new Date(a.limitedUntil).getTime() : 0;
      const lb = b.limitedUntil ? new Date(b.limitedUntil).getTime() : 0;
      if (!!la !== !!lb) return la ? -1 : 1;
      if (la && lb && la !== lb) return la - lb;
      const ta = a.releaseDate ? new Date(a.releaseDate).getTime() : 0;
      const tb = b.releaseDate ? new Date(b.releaseDate).getTime() : 0;
      return ta - tb || res[0].indexOf(a) - res[0].indexOf(b);
    });
    Store.onProfile(function (profile) {
      grid.innerHTML = '';
      if (!list.length) {
        grid.innerHTML = '<div class="store-empty">No collections right now. Check back soon.</div>';
        return;
      }
      cards = list.map(function (col) {
        const card = Store.buildCollectionCard(col, catalog, profile);
        const items = Store.collectionCapes(col, catalog).map(function (c) { return c.name || c.id; });
        grid.appendChild(card);
        return { card: card, text: [col.name || col.id].concat(items).join('\n').toLowerCase() };
      });
      grid.appendChild(empty);
      filter();
    });
  });
})();
