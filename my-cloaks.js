(function () {
  const grid = document.getElementById('ownedGrid');
  if (!grid) return;
  const Store = window.FrostStore;
  let catalog = null;

  function renderSignInPrompt() {
    grid.innerHTML = '';
    const wrap = document.createElement('div');
    wrap.className = 'store-empty';
    const text = document.createElement('p');
    text.textContent = 'Sign in with Discord to see the cosmetics linked to your account.';
    wrap.appendChild(text);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'detail-cta cta-buy';
    btn.style.marginTop = '18px';
    btn.textContent = 'Sign in with Discord';
    btn.addEventListener('click', function () {
        Store.startLogin('store');
    });
    wrap.appendChild(btn);
    grid.appendChild(wrap);
  }

  function render() {
    const profile = Store.getProfile();
    const loggedIn = !!(Store.loadToken() && profile);
    if (!loggedIn) {
      if (Store.isAuthSettled()) renderSignInPrompt();
      return;
    }
    if (!catalog) return;
    const note = document.getElementById('ownedNote');
    const owned = catalog.filter(function (cape) {
      return (cape.store || cape.slot) && Store.isOwned(cape, profile);
    });
    grid.innerHTML = '';
    if (owned.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'store-empty';
      const text = document.createElement('p');
      text.textContent = "You don't own any cosmetics yet.";
      empty.appendChild(text);
      const link = document.createElement('a');
      link.className = 'detail-cta cta-buy';
      link.style.marginTop = '18px';
      link.style.display = 'inline-flex';
      link.href = '/';
      link.textContent = 'Browse the catalog';
      empty.appendChild(link);
      grid.appendChild(empty);
      return;
    }
    if (note) note.textContent = owned.some(function (c) { return c.slot; }) ? 'Hats, gloves, boots, backblings, pets, effects and emotes: ' + Store.wearNote({ slot: 'hat' }).replace('Wear it', 'wear them').replace("You can't equip it", "you can't equip them") : '';
    Store.categories.forEach(function (cat) {
      const items = owned.filter(function (c) { return (c.slot || 'cloak') === cat.slot; });
      if (!items.length) return;
      const group = document.createElement('section');
      group.className = 'owned-group';
      const title = document.createElement('h2');
      title.className = 'owned-title';
      title.textContent = cat.title;
      const count = document.createElement('span');
      count.textContent = String(items.length);
      title.appendChild(count);
      const cards = document.createElement('div');
      cards.className = 'cape-grid show-mature';
      items.forEach(function (cape) {
          cards.appendChild(Store.buildCapeCard(cape, profile));
      });
      group.append(title, cards);
      grid.appendChild(group);
    });
  }

  Store.onProfile(function () {
      render();
  });

  Store.fetchJsonWithRetry(Store.capesJsonUrl, { cache: 'no-store' }, 2)
    .then(function (data) {
      catalog = Array.isArray(data) ? data : [];
      render();
    })
    .catch(function () {
      catalog = [];
      grid.innerHTML = '';
      const err = document.createElement('div');
      err.className = 'store-error';
      err.textContent = "Couldn't load your cosmetics. Please try again later.";
      grid.appendChild(err);
    });
})();
