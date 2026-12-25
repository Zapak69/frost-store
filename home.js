(function () {
  const row = document.getElementById('categoryRow');
  if (!row) return;
  const Store = window.FrostStore;
  const shelves = document.getElementById('homeShelves');
  const SHELF_SIZE = 14;
  let catalog = null;
  let popularity = {};

  function onSale(cape) {
    if (!cape.store || cape.store.subscription || cape.mature === true || Store.isStoreHidden(cape)) return false;
    const limited = Store.limitedInfo(cape);
    return !(limited && !limited.active);
  }

  function byNewest(a, b) {
    const ta = Store.releaseTime(a);
    const tb = Store.releaseTime(b);
    if (ta === null && tb !== null) return 1;
    if (tb === null && ta !== null) return -1;
    if (ta !== tb) return tb - ta;
    return catalog.indexOf(b) - catalog.indexOf(a);
  }

  function renderCategories() {
    row.innerHTML = '';
    Store.categories.forEach(function (cat) {
      const items = Store.categoryItems(catalog, cat.slot);
      const tile = document.createElement('a');
      tile.className = 'category-tile';
      tile.href = cat.href;
      tile.appendChild(Store.categoryArt(cat, items, popularity));
      const name = document.createElement('span');
      name.className = 'category-name';
      name.textContent = cat.title;
      tile.appendChild(name);
      const count = document.createElement('span');
      count.className = 'category-count';
      count.textContent = Store.categoryCount(items);
      tile.appendChild(count);
      row.appendChild(tile);
    });
  }

  function arrow(label, path) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'shelf-arrow';
    btn.setAttribute('aria-label', label);
    btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + path + '"/></svg>';
    return btn;
  }

  function buildShelf(shelf, profile) {
    const section = document.createElement('section');
    section.className = 'shelf';
    const head = document.createElement('div');
    head.className = 'shelf-head';
    const title = document.createElement('h2');
    title.className = 'shelf-title';
    title.textContent = shelf.title;
    head.appendChild(title);
    const arrows = document.createElement('div');
    arrows.className = 'shelf-arrows';
    const prev = arrow('Scroll ' + shelf.title + ' back', 'm15 18-6-6 6-6');
    const next = arrow('Scroll ' + shelf.title + ' forward', 'm9 18 6-6-6-6');
    arrows.append(prev, next);
    head.appendChild(arrows);
    section.appendChild(head);
    const track = document.createElement('div');
    track.className = 'shelf-track';
    shelf.items.forEach(function (cape) {
        track.appendChild(Store.buildCapeCard(cape, profile));
    });
    section.appendChild(track);
    const update = function () {
      const room = track.scrollWidth - track.clientWidth;
      arrows.hidden = room < 8;
      prev.disabled = track.scrollLeft < 8;
      next.disabled = track.scrollLeft > room - 8;
    };
    const move = function (dir) {
        track.scrollBy({ left: dir * track.clientWidth * 0.85, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    };
    prev.addEventListener('click', function () { move(-1); });
    next.addEventListener('click', function () { move(1); });
    track.addEventListener('scroll', update, { passive: true });
    new ResizeObserver(update).observe(track);
    return section;
  }

  function mixed(list) {
    const turns = {};
    return list.map(function (c) {
      turns[c.slot] = (turns[c.slot] || 0) + 1;
      return { item: c, turn: turns[c.slot] };
    }).sort(function (a, b) { return a.turn - b.turn; }).map(function (x) { return x.item; });
  }

  function renderShelves() {
    const profile = Store.getProfile();
    const open = catalog.filter(function (c) { return onSale(c) && !Store.isOwned(c, profile); });
    const limited = open.filter(function (c) { return Store.limitedInfo(c); }).sort(function (a, b) { return Store.limitedInfo(a).until - Store.limitedInfo(b).until; });
    const worn = open.filter(function (c) { return popularity[c.id] > 0; }).sort(function (a, b) { return popularity[b.id] - popularity[a.id]; });
    const free = open.filter(function (c) { return c.store.price === 0 || c.store.price === 'free'; }).sort(byNewest);
    const gifts = catalog.filter(function (c) { return Store.eventInfo(c) && !Store.isOwned(c, profile); });
    const list = [
      { title: gifts.length ? Store.eventInfo(gifts[0]).label : '', items: gifts },
      { title: 'New arrivals', items: open.slice().sort(byNewest) },
      { title: 'Limited time', items: limited },
      { title: 'Coming soon', items: mixed(catalog.filter(Store.comingSoon).reverse()) },
      { title: 'Most worn', items: worn },
      { title: 'Free', items: free }
    ].filter(function (s) { return s.items.length; });
    shelves.innerHTML = '';
    list.forEach(function (s) {
      s.items = s.items.slice(0, SHELF_SIZE);
      shelves.appendChild(buildShelf(s, profile));
    });
  }

  function render() {
    if (!catalog) return;
    renderCategories();
    renderShelves();
  }

  Store.onProfile(function () {
      if (catalog) renderShelves();
  });
  const worn = fetch('https://api.frostclient.eu/store/cape-popularity', { cache: 'no-store' })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (data) { popularity = data && data.ok && data.counts ? data.counts : {}; })
    .catch(function () { popularity = {}; });
  Store.fetchJsonWithRetry(Store.capesJsonUrl, { cache: 'no-store' }, 2)
    .then(function (data) {
      catalog = Array.isArray(data) ? data : [];
      return Promise.race([worn, new Promise(function (resolve) { setTimeout(resolve, 1500); })]).then(render);
    })
    .catch(function () {
      row.innerHTML = '';
      shelves.innerHTML = '<div class="store-error">Couldn\'t load the store. Please try again later.</div>';
    });
})();
