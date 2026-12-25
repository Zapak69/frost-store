(function () {
  const grid = document.getElementById('categoryGrid');
  if (!grid) return;
  const Store = window.FrostStore;

  function buildCard(cat, catalog) {
    const items = Store.categoryItems(catalog, cat.slot);
    const card = document.createElement('a');
    card.className = 'category-card';
    card.href = cat.href;
    const stage = document.createElement('div');
    stage.className = 'category-card-stage';
    stage.appendChild(Store.categoryArt(cat, items, {}));
    card.appendChild(stage);
    const text = document.createElement('div');
    text.className = 'category-card-text';
    [['h2', 'category-card-name', cat.title], ['p', 'category-card-info', cat.info], ['span', 'category-count', Store.categoryCount(items)]].forEach(function (part) {
      const el = document.createElement(part[0]);
      el.className = part[1];
      el.textContent = part[2];
      text.appendChild(el);
    });
    card.appendChild(text);
    return card;
  }

  Store.fetchJsonWithRetry(Store.capesJsonUrl, { cache: 'no-store' }, 2)
    .then(function (data) {
      const catalog = Array.isArray(data) ? data : [];
      grid.innerHTML = '';
      Store.categories.forEach(function (cat) {
          grid.appendChild(buildCard(cat, catalog));
      });
    })
    .catch(function () {
      grid.innerHTML = '<div class="store-error">Couldn\'t load the store. Please try again later.</div>';
    });
})();
