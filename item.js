(function () {
  const Store = window.FrostStore;
  const capeId = new URLSearchParams(window.location.search).get('id') || '';
  const layout = document.getElementById('detailLayout');
  const notFound = document.getElementById('detailNotfound');
  const info = document.getElementById('detailInfo');
  const previewPanel = document.getElementById('previewPanel');
  const BOT_BASE = 'https://api.frostclient.eu';
  const SKIN_KEY = 'frostStoreSkin';
  let viewer = null;
  let mySkinInfo = null;
  let mySkinCheckedFor = null;
  let mySkinReady = Promise.resolve();
  let shownSkin = loadSavedSkin();
  let limitedClaiming = false;
  let limitedClaimError = '';
  let limitedClaimedFlash = false;
  let limitedJustClaimed = false;
  const LIMITED_ERROR_TEXT = {
    not_signed_in: 'Your session expired. Sign in again to claim this cloak.',
    expired: 'This limited cloak is no longer available.',
    rate_limited: 'Too many attempts. Wait a minute and try again.',
    grant_failed: 'The cloak could not be added to your account right now. Try again in a moment.',
    not_found: 'This cloak is not available to claim.'
  };
  const CLAIM_CHECK_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';

  function loadSavedSkin() {
    try {
        return JSON.parse(localStorage.getItem(SKIN_KEY) || 'null');
    } catch (e) {
        return null;
    }
  }
  function saveSkin(skin) {
    try {
      if (skin) localStorage.setItem(SKIN_KEY, JSON.stringify(skin));
      else localStorage.removeItem(SKIN_KEY);
    } catch (e) {}
    shownSkin = skin;
    updateSkinMenuState();
  }
  function loadDefaultSkin(v) {
    return fetchObjectUrl('skin.png').then(function (url) {
        return v.loadSkin(url);
    });
  }
  function applySkin(v, skin) {
    if (!skin || !skin.skinUrl) return loadDefaultSkin(v);
    const result = v.loadSkin(skin.skinUrl, { model: skin.model === 'slim' ? 'slim' : (skin.model === 'default' ? 'default' : 'auto-detect') });
    return Promise.resolve(result);
  }
  function mySkin() {
    return { source: 'mine', name: mySkinInfo.username || '', skinUrl: mySkinInfo.skinUrl, model: mySkinInfo.model || 'auto-detect' };
  }
  function wantsMySkin() {
    const saved = loadSavedSkin();
    return !!(cape && cape.slot === 'emote' && Store.loadToken() && (!saved || saved.source === 'mine'));
  }
  function wearMySkin(v) {
    if (!v || !mySkinInfo || !wantsMySkin()) return Promise.resolve(false);
    const skin = mySkin();
    if (shownSkin && shownSkin.worn && shownSkin.skinUrl === skin.skinUrl) return Promise.resolve(true);
    return applySkin(v, skin).then(function () {
      shownSkin = Object.assign({ worn: true }, skin);
      updateSkinMenuState();
      return true;
    }).catch(function () { return false; });
  }
  function loadInitialSkin(v) {
    if (wantsMySkin()) {
      refreshMySkinItem();
      const late = new Promise(function (resolve) { setTimeout(resolve, 2500); });
      return Promise.race([mySkinReady, late]).then(function () { return wearMySkin(v); }).then(function (worn) { return worn || loadChosenSkin(v); });
    }
    return loadChosenSkin(v);
  }
  function loadChosenSkin(v) {
    const saved = loadSavedSkin();
    if (saved && saved.source === 'mine' && cape.slot === 'emote' && !Store.loadToken()) {
      shownSkin = null;
      return loadDefaultSkin(v);
    }
    if (!saved || !saved.skinUrl) return loadDefaultSkin(v);
    return applySkin(v, saved).catch(function () {
      saveSkin(null);
      return loadDefaultSkin(v);
    });
  }

  const skinMenuWrap = document.getElementById('skinMenuWrap');
  const skinMenuBtn = document.getElementById('skinMenuBtn');
  const skinMenu = document.getElementById('skinMenu');
  const skinMenuMine = document.getElementById('skinMenuMine');
  const skinMenuByName = document.getElementById('skinMenuByName');
  const skinMenuDefault = document.getElementById('skinMenuDefault');
  const skinModal = document.getElementById('skinModal');
  const skinModalForm = document.getElementById('skinModalForm');
  const skinNameInput = document.getElementById('skinNameInput');
  const skinModalSubmit = document.getElementById('skinModalSubmit');
  const skinModalError = document.getElementById('skinModalError');

  function updateSkinMenuState() {
    skinMenuDefault.hidden = !(shownSkin && shownSkin.skinUrl);
    skinMenuMine.classList.toggle('is-active', !!(shownSkin && shownSkin.source === 'mine'));
    skinMenuByName.classList.toggle('is-active', !!(shownSkin && shownSkin.source === 'name'));
  }
  function setSkinMenuOpen(open) {
    skinMenu.classList.toggle('open', open);
    skinMenuBtn.classList.toggle('open', open);
    skinMenuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  }
  function refreshMySkinItem() {
    const token = Store.loadToken();
    if (!token) {
      mySkinInfo = null;
      mySkinCheckedFor = null;
      skinMenuMine.hidden = true;
      return;
    }
    if (mySkinCheckedFor === token) return;
    mySkinCheckedFor = token;
    mySkinReady = fetch(BOT_BASE + '/launcher/my-skin?token=' + encodeURIComponent(token), { cache: 'no-store' })
      .then(function (r) {
          return r.json();
      })
      .then(function (data) {
        if (mySkinCheckedFor !== token) return;
        mySkinInfo = data && data.ok && data.linked && data.skinUrl ? data : null;
        skinMenuMine.hidden = !mySkinInfo;
        if (viewerReady) return wearMySkin(viewer);
      })
      .catch(function () {
        if (mySkinCheckedFor === token) mySkinCheckedFor = null;
      });
  }
  function showSkinError(msg) {
    skinModalError.textContent = msg;
    skinModalError.hidden = !msg;
  }
  function openSkinModal() {
    showSkinError('');
    skinModal.hidden = false;
    setTimeout(function () {
        skinNameInput.focus();
    }, 30);
  }
  function closeSkinModal() {
    skinModal.hidden = true;
    skinModalSubmit.classList.remove('is-loading');
  }

  skinMenuBtn.addEventListener('click', function (e) {
    e.stopPropagation();
    setSkinMenuOpen(!skinMenu.classList.contains('open'));
  });
  document.addEventListener('click', function (e) {
    if (!skinMenu.classList.contains('open')) return;
    if (skinMenuWrap.contains(e.target)) return;
    setSkinMenuOpen(false);
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    setSkinMenuOpen(false);
    if (!skinModal.hidden) closeSkinModal();
  });
  skinMenuByName.addEventListener('click', function () {
    setSkinMenuOpen(false);
    openSkinModal();
  });
  skinMenuMine.addEventListener('click', function () {
    setSkinMenuOpen(false);
    if (!viewer || !mySkinInfo) return;
    const skin = mySkin();
    applySkin(viewer, skin).then(function () {
        saveSkin(skin);
    }).catch(function () {});
  });
  skinMenuDefault.addEventListener('click', function () {
    setSkinMenuOpen(false);
    if (!viewer) return;
    loadDefaultSkin(viewer).then(function () {
        saveSkin(cape.slot === 'emote' && Store.loadToken() ? { source: 'default' } : null);
    }).catch(function () {});
  });
  document.getElementById('skinModalClose').addEventListener('click', closeSkinModal);
  skinModal.addEventListener('click', function (e) {
      if (e.target === skinModal) closeSkinModal();
  });
  skinModalForm.addEventListener('submit', function (e) {
    e.preventDefault();
    const name = skinNameInput.value.trim();
    if (!/^[A-Za-z0-9_]{1,16}$/.test(name)) {
      showSkinError('Usernames are 1-16 letters, numbers or underscores.');
      return;
    }
    if (!viewer) return;
    showSkinError('');
    skinModalSubmit.classList.add('is-loading');
    fetch(BOT_BASE + '/launcher/skin-lookup?name=' + encodeURIComponent(name), { cache: 'no-store' })
      .then(function (r) {
          return r.json();
      })
      .then(function (data) {
        if (!data || !data.ok || !data.skinUrl) {
          skinModalSubmit.classList.remove('is-loading');
          showSkinError(data && data.error === 'not_found' ? "That player doesn't exist or has no skin." : "Couldn't load that skin right now. Please try again.");
          return;
        }
        const skin = { source: 'name', name: data.name || name, skinUrl: data.skinUrl, model: data.model || 'auto-detect' };
        return applySkin(viewer, skin).then(function () {
          saveSkin(skin);
          closeSkinModal();
          skinNameInput.value = '';
        }).catch(function () {
          skinModalSubmit.classList.remove('is-loading');
          showSkinError("Couldn't load that skin texture. Please try again.");
        });
      })
      .catch(function () {
        skinModalSubmit.classList.remove('is-loading');
        showSkinError('Network error while looking up the player. Please try again.');
      });
  });
  Store.onProfile(function () {
      refreshMySkinItem();
  });
  updateSkinMenuState();
  let cape = null;
  let viewerStarted = false;
  let viewerReady = false;

  function showNotFound() {
    layout.hidden = true;
    notFound.hidden = false;
  }

  function formatDate(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
  }

  function isOwned(profile) {
    if (!cape) return false;
    if (limitedJustClaimed && profile && profile.user) return true;
    return !!(profile && profile.owned && profile.owned.indexOf(cape.id) !== -1);
  }

  function formatDateTime(ms) {
    const d = new Date(ms);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleString(undefined, { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  function claimLimited() {
    if (limitedClaiming) return;
    const token = Store.loadToken();
    if (!token) {
      Store.startLogin('store', '.c.' + cape.id);
      return;
    }
    limitedClaiming = true;
    limitedClaimError = '';
    renderInfo(Store.getProfile());
    fetch(BOT_BASE + '/store/claim-limited', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ capeId: cape.id, token: token })
    })
      .then(function (r) {
          return r.json();
      })
      .then(function (data) {
        limitedClaiming = false;
        if (data && data.ok) {
          limitedJustClaimed = true;
          limitedClaimedFlash = true;
          setTimeout(function () {
            limitedClaimedFlash = false;
            renderInfo(Store.getProfile());
          }, 2500);
          Store.refreshProfile();
        } else {
          limitedClaimError = Store.wording(cape, LIMITED_ERROR_TEXT[data && data.error] || 'Something went wrong. Try again in a moment.');
          if (data && data.error === 'not_signed_in') Store.clearAuth();
        }
        renderInfo(Store.getProfile());
      })
      .catch(function () {
        limitedClaiming = false;
        limitedClaimError = 'Network error. Check your connection and try again.';
        renderInfo(Store.getProfile());
      });
  }

  function buildLimitedCta(wrap, profile, limited) {
    const note = function (text, isError) {
      const el = document.createElement('div');
      el.className = 'detail-cta-note' + (isError ? ' gift-cta-error' : '');
      el.textContent = Store.wording(cape, text);
      wrap.appendChild(el);
    };
    if (limitedClaimedFlash) {
      const done = document.createElement('button');
      done.type = 'button';
      done.className = 'detail-cta gift-cta-claimed';
      done.disabled = true;
      done.innerHTML = CLAIM_CHECK_ICON + '<span>Claimed</span>';
      wrap.appendChild(done);
      note('Claimed. It is now in your account. ' + Store.wearNote(cape));
      return wrap;
    }
    if (!limited.active) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'detail-cta cta-disabled';
      btn.disabled = true;
      btn.textContent = 'No longer available';
      wrap.appendChild(btn);
      note('This limited cloak could be claimed until ' + formatDateTime(limited.until) + '.');
      return wrap;
    }
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'detail-cta cta-buy';
    if (!(profile && profile.user)) {
      btn.textContent = 'Sign in to claim';
      btn.addEventListener('click', function () {
          Store.startLogin('store', '.c.' + cape.id);
      });
      wrap.appendChild(btn);
      note('Sign in with Discord so the cloak can be added to your account.');
      return wrap;
    }
    if (limitedClaiming) {
      btn.classList.add('gift-cta-loading');
      btn.setAttribute('aria-busy', 'true');
      btn.innerHTML = '<span class="gift-cta-spinner" aria-hidden="true"></span><span>Claiming…</span>';
      btn.disabled = true;
    } else {
      btn.textContent = 'Claim';
      btn.addEventListener('click', claimLimited);
    }
    wrap.appendChild(btn);
    if (limitedClaimError) note(limitedClaimError, true);
    else note('Free for a limited time. Claim it before ' + formatDateTime(limited.until) + '.');
    return wrap;
  }

  const BOOST_CAPES = ['booster_cape'];
  const BOOST_INVITE = 'https://discord.gg/frostclient';
  function isBoostCape() {
    return !!cape && (BOOST_CAPES.indexOf(cape.id) !== -1 || cape.boost === true || (cape.store && cape.store.boost === true));
  }

  function priceLabel() {
    const store = cape.store || {};
    if (isBoostCape()) return { text: '1+ Discord Boost', pill: 'pill-boost', keepCase: true };
    if (store.subscription) return { text: store.subscription === 'annual' ? 'Annual Lite perk' : 'Lite perk', pill: store.subscription === 'annual' ? 'pill-annual' : 'pill-lite' };
    if (store.price === 0 || store.price === 'free') return { text: 'Free', pill: 'pill-free' };
    if (typeof store.price === 'number') {
      const sale = store.checkout ? Store.salePrice(cape) : null;
      return { text: '€' + store.price.toFixed(2), pill: null, original: sale ? '€' + sale.original.toFixed(2) : null, percent: sale ? sale.percent : 0 };
    }
    const event = Store.eventInfo(cape);
    if (event) return { text: event.label, pill: 'pill-free', keepCase: true };
    const planned = Store.plannedPrice(cape);
    if (planned) return { text: '€' + planned.toFixed(2), pill: null };
    return { text: 'Coming soon', pill: 'pill-soon' };
  }

  const ICON_CART_ADD = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/></svg>';
  const ICON_CART_DONE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>';

  function buildAddToCart() {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'detail-cta cta-cart';
    const paint = function () {
      const added = Store.inCart(cape.id);
      btn.classList.toggle('is-added', added);
      const saved = added && !!Store.getLitePlan();
      btn.innerHTML = (added ? ICON_CART_DONE : ICON_CART_ADD) + '<span>' + (added ? (saved ? 'Saved for later' : 'In Cart') : 'Add to Cart') + '</span>';
    };
    paint();
    btn.addEventListener('click', function () {
      if (Store.inCart(cape.id)) {
        window.location.href = '/cart';
        return;
      }
      if (!Store.addToCart(cape.id)) {
        Store.showToast('Your cart is full (' + Store.cartMax + ' items). Check out first.');
        return;
      }
      if (Store.getLitePlan()) Store.showToast('Added to Saved for later. Cosmetics are checked out separately from FrostClient Lite.');
      paint();
    });
    Store.onCart(paint);
    return btn;
  }

  function buildGift(wrap) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'detail-cta cta-cart cta-gift';
    btn.innerHTML = Store.giftIcon + '<span>Buy as a gift</span>';
    btn.addEventListener('click', function () {
        Store.startGiftCheckout([cape.id], btn);
    });
    wrap.appendChild(btn);
    const note = document.createElement('div');
    note.className = 'detail-cta-note';
    note.textContent = Store.wording(cape, 'Sign in with Discord, pay once and get a link to send. Your friend claims the cloak with their own Discord account, no card needed on their side.');
    wrap.appendChild(note);
  }

  function giftable() {
    const store = cape.store || {};
    return !!store.checkout && !store.subscription && Number(store.price) > 0;
  }

  function buildCta(profile) {
    const store = cape.store || {};
    const owned = isOwned(profile);
    const wrap = document.createElement('div');
    wrap.className = 'detail-cta-wrap';
    const limited = Store.limitedInfo(cape);
    if (limited && limited.free && limitedClaimedFlash) return buildLimitedCta(wrap, profile, limited);
    if (!profile && Store.loadToken() && !Store.isAuthSettled()) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'detail-cta cta-buy';
      btn.disabled = true;
      btn.textContent = '· · ·';
      wrap.appendChild(btn);
      return wrap;
    }
    if (owned && (cape.slot || !Store.equipInLauncher)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'detail-cta gift-cta-claimed';
      btn.disabled = true;
      btn.innerHTML = CLAIM_CHECK_ICON + '<span>Owned</span>';
      wrap.appendChild(btn);
      const note = document.createElement('div');
      note.className = 'detail-cta-note';
      note.textContent = Store.wearNote(cape);
      wrap.appendChild(note);
      if (giftable()) buildGift(wrap);
      return wrap;
    }
    if (owned) {
      const btn = document.createElement('a');
      btn.className = 'detail-cta cta-buy';
      btn.href = 'frostclient://cape/' + encodeURIComponent(cape.id);
      btn.textContent = 'Equip';
      wrap.appendChild(btn);
      const note = document.createElement('div');
      note.className = 'detail-cta-note';
      note.textContent = 'Opens the Frost Client Launcher and equips this cloak for you.';
      wrap.appendChild(note);
      if (giftable()) buildGift(wrap);
      return wrap;
    }
    if (isBoostCape()) {
      const btn = document.createElement('a');
      btn.className = 'detail-cta cta-boost';
      btn.href = BOOST_INVITE;
      btn.target = '_blank';
      btn.rel = 'noopener';
      btn.textContent = 'Boost Discord Server';
      wrap.appendChild(btn);
      const note = document.createElement('div');
      note.className = 'detail-cta-note';
      note.textContent = 'Boost the FrostClient Discord server at least once and this cloak unlocks for as long as your boost stays active.';
      wrap.appendChild(note);
      return wrap;
    }
    if (limited && limited.free) return buildLimitedCta(wrap, profile, limited);
    const event = Store.eventInfo(cape);
    if (event) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'detail-cta cta-disabled';
      btn.disabled = true;
      btn.textContent = event.label;
      wrap.appendChild(btn);
      const note = document.createElement('div');
      note.className = 'detail-cta-note';
      note.textContent = event.text;
      wrap.appendChild(note);
      return wrap;
    }
    if (store.subscription) {
      const isAnnual = store.subscription === 'annual';
      const btn = document.createElement('a');
      btn.className = 'detail-cta ' + (isAnnual ? 'cta-annual' : 'cta-lite');
      btn.href = '/lite#plans';
      btn.textContent = isAnnual ? 'Get Annual Lite + this cloak free' : 'Get Lite + this cloak free';
      wrap.appendChild(btn);
      const note = document.createElement('div');
      note.className = 'detail-cta-note';
      note.textContent = isAnnual
        ? "This cloak is free with the Annual Lite plan. The monthly plan doesn't include it."
        : 'This cloak is free with every FrostClient Lite subscription, including the 3-day trial.';
      wrap.appendChild(note);
      return wrap;
    }
    if (store.price === 0 || store.price === 'free') {
      const btn = document.createElement('button');
      btn.className = 'detail-cta cta-disabled';
      btn.type = 'button';
      btn.disabled = true;
      btn.textContent = 'Free';
      wrap.appendChild(btn);
      const note = document.createElement('div');
      note.className = 'detail-cta-note';
      note.textContent = 'Free, no purchase needed. ' + (Store.notWearableYet(cape) ? '' : Store.wearNote(cape));
      wrap.appendChild(note);
      return wrap;
    }
    if (limited && !limited.active) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'detail-cta cta-disabled';
      btn.disabled = true;
      btn.textContent = 'No longer available';
      wrap.appendChild(btn);
      const note = document.createElement('div');
      note.className = 'detail-cta-note';
      note.textContent = Store.wording(cape, 'This limited cloak could be bought until ') + formatDateTime(limited.until) + '.';
      wrap.appendChild(note);
      if (Store.inCart(cape.id)) Store.removeFromCart(cape.id);
      return wrap;
    }
    if (store.checkout) {
      const loggedIn = !!(profile && profile.user);
      const row = document.createElement('div');
      row.className = 'detail-cta-row';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'detail-cta cta-buy';
      if (loggedIn) {
        btn.textContent = 'Buy Now';
        btn.addEventListener('click', function () {
          if (btn.disabled) return;
          btn.disabled = true;
          btn.classList.add('is-loading');
          Store.botPost('/store/cart-checkout', { capes: [cape.id], returnBase: window.location.origin }).then(function (data) {
            if (data && data.ok && data.checkoutUrl) {
              try {
                  localStorage.setItem('frostStorePendingCart', JSON.stringify({ cartId: data.cartId, capes: [cape.id], at: Date.now() }));
              } catch (e) {}
              window.location.href = data.checkoutUrl;
              return;
            }
            btn.disabled = false;
            btn.classList.remove('is-loading');
            if (data && data.error === 'token_expired') {
              Store.clearAuth();
              Store.startLogin('store');
              return;
            }
            Store.showToast(data && data.error === 'empty_cart' ? Store.wording(cape, 'You already own this cloak.') : "Checkout couldn't start. Please try again in a moment.");
          }).catch(function () {
            btn.disabled = false;
            btn.classList.remove('is-loading');
            Store.showToast('Network error. Please try again.');
          });
        });
      } else {
        btn.type = 'button';
        btn.textContent = 'Sign in to purchase';
        btn.addEventListener('click', function () {
            Store.startLogin('store');
        });
      }
      row.appendChild(btn);
      row.appendChild(buildAddToCart());
      wrap.appendChild(row);
      const note = document.createElement('div');
      note.className = 'detail-cta-note';
      if (cape.slot) note.textContent = (loggedIn ? 'Checkout is handled securely by Whop. It unlocks right after your purchase. ' : 'Sign in with Discord first so it can be linked to your account. ') + (Store.notWearableYet(cape) ? '' : Store.wearNote(cape) + ' Other players see it if they also use Frost on 1.21.11.');
      else note.textContent = loggedIn
        ? 'Checkout is handled securely by Whop. The cloak unlocks right after your purchase. Every player who uses Frost sees it on you.'
        : 'Sign in with Discord first so the cloak can be linked to your account. Every player who uses Frost sees it on you.';
      wrap.appendChild(note);
      if (giftable()) buildGift(wrap);
      return wrap;
    }
    const btn = document.createElement('button');
    btn.className = 'detail-cta cta-disabled';
    btn.type = 'button';
    btn.disabled = true;
    btn.textContent = 'Coming soon';
    wrap.appendChild(btn);
    if (Store.comingSoon(cape)) {
      const note = document.createElement('div');
      note.className = 'detail-cta-note';
      note.textContent = 'It is not on sale yet. Turn it around here and try it on your own skin.';
      wrap.appendChild(note);
    }
    return wrap;
  }

  function renderInfo(profile) {
    if (!cape) return;
    const store = cape.store || {};
    const owned = isOwned(profile);
    const price = priceLabel();
    info.innerHTML = '';
    const name = document.createElement('h1');
    name.className = 'detail-name';
    name.textContent = cape.name || cape.id;
    info.appendChild(name);
    const priceRow = document.createElement('div');
    priceRow.className = 'detail-price-row';
    if (owned) {
      const ownedText = document.createElement('span');
      ownedText.className = 'detail-price detail-price-owned';
      ownedText.textContent = 'OWNED';
      priceRow.appendChild(ownedText);
    } else if (price.pill) {
      const pill = document.createElement('span');
      pill.className = 'cape-price-pill ' + price.pill;
      pill.textContent = price.keepCase ? price.text : price.text.toUpperCase();
      priceRow.appendChild(pill);
    } else {
      const member = Store.memberPrice(cape, profile);
      const oldText = price.original || (member ? '€' + Number(store.price).toFixed(2) : '');
      if (oldText) {
        const old = document.createElement('s');
        old.className = 'detail-price-old';
        old.textContent = oldText;
        priceRow.appendChild(old);
      }
      const amount = document.createElement('span');
      amount.className = 'detail-price' + (member ? ' detail-price--member' : '');
      amount.textContent = member ? '€' + member.price.toFixed(2) : price.text;
      priceRow.appendChild(amount);
      if (member) {
        const tag = document.createElement('span');
        tag.className = 'detail-member-badge';
        tag.textContent = 'LITE -' + member.percent + '%';
        priceRow.appendChild(tag);
      }
      if (price.original) {
        const sale = document.createElement('span');
        sale.className = 'detail-sale-badge';
        sale.textContent = 'SALE -' + price.percent + '%';
        priceRow.appendChild(sale);
      }
    }
    if (Store.isPartnerCape(cape)) {
      const partner = document.createElement('span');
      partner.className = 'cape-partner-pill';
      partner.textContent = 'PARTNER';
      priceRow.appendChild(partner);
    }
    info.appendChild(priceRow);
    const variants = variantList();
    if (variants.length > 1) {
      const wrap = document.createElement('div');
      wrap.className = 'detail-variants';
      const label = document.createElement('div');
      label.className = 'detail-variants-label';
      label.textContent = 'Variants';
      if (cape.variantUnlock === true) {
        const note = document.createElement('span');
        note.className = 'detail-variants-note';
        note.textContent = 'Own one, unlock all';
        label.appendChild(note);
      }
      wrap.appendChild(label);
      const row = document.createElement('div');
      row.className = 'detail-variants-row';
      variants.forEach(function (v) {
        const a = document.createElement('a');
        a.className = 'detail-variant' + (v.id === cape.id ? ' is-current' : '');
        a.href = '/item?id=' + encodeURIComponent(v.id);
        a.title = v.name || v.id;
        a.setAttribute('aria-label', (v.name || v.id) + (v.id === cape.id ? ' (selected)' : ''));
        if (v.id === cape.id) a.setAttribute('aria-current', 'page');
        const thumb = document.createElement('span');
        thumb.className = 'detail-variant-thumb';
        Store.paintThumb(thumb, v);
        a.appendChild(thumb);
        const name = document.createElement('span');
        name.className = 'detail-variant-name';
        name.textContent = v.name || v.id;
        a.appendChild(name);
        row.appendChild(a);
      });
      wrap.appendChild(row);
      info.appendChild(wrap);
    }
    const col = (capeCollections || []).find(function (c) { return Store.collectionActive(c) && c.capes.indexOf(cape.id) !== -1; });
    if (col) {
      const link = document.createElement('a');
      link.className = 'detail-collection';
      link.href = 'collection?id=' + encodeURIComponent(col.id);
      const label = document.createElement('span');
      label.className = 'detail-collection-label';
      label.textContent = 'Part of a collection';
      const name = document.createElement('span');
      name.className = 'detail-collection-name';
      name.textContent = (col.name || col.id) + (Store.bundleLabel(col) ? ' · ' + Store.bundleLabel(col).toLowerCase() : '');
      link.appendChild(label);
      link.appendChild(name);
      info.appendChild(link);
    }
    const meta = document.createElement('div');
    meta.className = 'detail-meta';
    const rarity = Store.rarityOf(cape);
    const dances = Store.dancesOf(cape), dance = Store.dances.filter(function (d) { return dances.indexOf(d.key) !== -1; });
    const rows = rarity ? [] : dance.length ? [['Category', dance.map(function (d) { return d.label; }).join(', '), 'dance-' + dance[0].key]] : [['Animated', cape.animated ? 'Yes' : 'No']];
    if (store.releaseDate) rows.unshift(['Release date', formatDate(store.releaseDate)]);
    if (rarity) rows.unshift(['Rarity', rarity.label, 'rarity-' + rarity.key]);
    else if (cape.slot) rows.unshift(['Type', Store.kindLabel(cape)]);
    const limitedMeta = Store.limitedInfo(cape);
    if (limitedMeta) rows.push([limitedMeta.active ? 'Available until' : 'Ended', formatDateTime(limitedMeta.until)]);
    rows.forEach(function (pair) {
      const row = document.createElement('div');
      row.className = 'detail-meta-row';
      const label = document.createElement('span');
      label.className = 'detail-meta-label';
      label.textContent = pair[0];
      const value = document.createElement('span');
      value.className = 'detail-meta-value' + (pair[2] ? ' ' + pair[2] : '');
      value.textContent = pair[1];
      row.appendChild(label);
      row.appendChild(value);
      meta.appendChild(row);
    });
    info.appendChild(meta);
    if (store.description) {
      const desc = document.createElement('p');
      desc.className = 'detail-desc';
      desc.textContent = store.description;
      info.appendChild(desc);
    }
    if (cape.slot === 'emote' && cape.copyright === true) {
      const note = document.createElement('div');
      note.className = 'detail-copyright';
      const text = document.createElement('span');
      text.textContent = 'Contains copyrighted music';
      const tip = document.createElement('span');
      tip.className = 'detail-copyright-info';
      tip.tabIndex = 0;
      tip.setAttribute('role', 'img');
      tip.setAttribute('aria-label', 'The music of this emote may be replaced at any time.');
      tip.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>';
      const bubble = document.createElement('span');
      bubble.className = 'detail-copyright-tip';
      bubble.setAttribute('aria-hidden', 'true');
      bubble.textContent = 'The music of this emote may be replaced at any time.';
      tip.appendChild(bubble);
      note.appendChild(text);
      note.appendChild(tip);
      info.appendChild(note);
    }
    if (Store.notWearableYet(cape) && cape.store && !owned) info.appendChild(Store.buildNotYet(cape));
    info.appendChild(buildCta(profile));
  }

  function decodeGifFrames(url) {
    if (typeof ImageDecoder === 'undefined') return Promise.resolve([]);
    return fetch(url)
      .then(function (r) {
        if (!r.ok) throw new Error('http_' + r.status);
        return r.arrayBuffer();
      })
      .then(function (buffer) {
        const decoder = new ImageDecoder({ data: buffer, type: 'image/gif' });
        return decoder.tracks.ready.then(function () {
          const track = decoder.tracks.selectedTrack;
          const count = track ? track.frameCount : 0;
          const frames = [];
          let chain = Promise.resolve();
          for (let i = 0; i < count; i++) {
            (function (idx) {
              chain = chain.then(function () {
                return decoder.decode({ frameIndex: idx }).then(function (result) {
                  const image = result.image;
                  const c = document.createElement('canvas');
                  const scale = Math.min(1, 512 / image.displayWidth);
                  c.width = Math.round(image.displayWidth * scale);
                  c.height = Math.round(image.displayHeight * scale);
                  c.getContext('2d', { willReadFrequently: true }).drawImage(image, 0, 0, c.width, c.height);
                  frames.push({ canvas: c, delay: image.duration ? Math.max(30, image.duration / 1000) : 100 });
                  image.close();
                });
              });
            })(i);
          }
          return chain.then(function () {
            decoder.close();
            return frames;
          });
        });
      })
      .catch(function () {
          return [];
      });
  }

  let animFrames = null;
  let animTimer = null;
  let animOn = true;
  let staticCapeUrl = null;

  function stopCapeAnimation() {
    if (animTimer) {
      clearTimeout(animTimer);
      animTimer = null;
    }
  }

  let backMode = 'cape';

  function applyBackMode(viewer) {
      if (viewer && viewer.playerObject) viewer.playerObject.backEquipment = backMode;
  }

  function applyCape(viewer, source) {
    try {
      const result = viewer.loadCape(source, { backEquipment: backMode });
      if (result && result.catch) result.catch(function () {});
    } catch (err) {}
  }

  function buildElytraToggle(viewer) {
    if (!cape || cape.elytra !== true || document.getElementById('previewElytraBtn')) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'previewElytraBtn';
    btn.className = 'preview-elytra-toggle';
    btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 6v13"/><path d="M12 7C9.5 4.5 5.5 3.5 2.5 4.5c0 4 1.5 7 4 9-.5 1.5-.5 3 .5 4.5 2.5-.5 4-2 5-4"/><path d="M12 7c2.500-2.5 6.5-3.5 9.5-2.5 0 4-1.500 7-4 9 .5 1.500.5 3-.5 4.500-2.500-.5-4-2-5-4"/></svg>';
    const paint = function () {
      const on = backMode === 'elytra';
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      btn.setAttribute('aria-label', on ? 'Show the cloak' : 'Show the elytra');
      btn.title = on ? 'Show cloak' : 'Show elytra';
    };
    btn.addEventListener('click', function () {
      backMode = backMode === 'elytra' ? 'cape' : 'elytra';
      applyBackMode(viewer);
      paint();
    });
    paint();
    previewPanel.classList.add('has-elytra-toggle');
    previewPanel.appendChild(btn);
  }

  function playCapeAnimation(viewer) {
    if (!animFrames || animFrames.length < 2 || animTimer) return;
    let idx = 0;
    (function step() {
      const frame = animFrames[idx];
      idx = (idx + 1) % animFrames.length;
      try {
        const ctx = viewer.capeCanvas.getContext('2d');
        ctx.globalCompositeOperation = 'copy';
        ctx.drawImage(frame.canvas, 0, 0, viewer.capeCanvas.width, viewer.capeCanvas.height);
        ctx.globalCompositeOperation = 'source-over';
        if (viewer.capeTexture) viewer.capeTexture.needsUpdate = true;
      } catch (err) {}
      animTimer = setTimeout(step, frame.delay);
    })();
  }

  function buildAnimToggle(viewer) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'preview-anim-toggle' + (animOn ? ' on' : '');
    const label = document.createElement('span');
    label.textContent = 'Animated';
    const sw = document.createElement('span');
    sw.className = 'preview-anim-switch';
    btn.appendChild(label);
    btn.appendChild(sw);
    btn.addEventListener('click', function () {
      animOn = !animOn;
      btn.classList.toggle('on', animOn);
      if (animOn) {
        playCapeAnimation(viewer);
      } else {
        stopCapeAnimation();
        if (staticCapeUrl) applyCape(viewer, staticCapeUrl);
      }
    });
    previewPanel.appendChild(btn);
  }

  const MOVES = { idle: 'Idle', hover: 'Hover', walk: 'Walk', run: 'Run', fly: 'Elytra', jump: 'Jump', sit: 'Sit', lie: 'Lie down', sleep: 'Sleep', dance: 'Dance', swim: 'Swim', dive: 'Dive', fall: 'Fall' };

  function moveLabel(name, fly) {
    if (fly && name === 'walk') return 'Fly';
    if (fly && name === 'run') return 'Fly fast';
    const text = MOVES[name] || name.replace(/[_-]+/g, ' ');
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  function buildPetMoves(viewer, stage) {
    if (!stage || !stage.names.length) return;
    const order = Object.keys(MOVES), rank = function (n) { const i = order.indexOf(n); return i === -1 ? order.length : i; };
    const names = stage.names.slice().sort(function (a, b) { return rank(a) - rank(b) || a.localeCompare(b); }), zoom = viewer.zoom, bar = document.createElement('div'), toggle = document.createElement('button');
    const turn = viewer.playerObject.rotation.y, aside = stage.reach ? (stage.reach - 8) / 2 : 0;
    let alone = false;
    toggle.type = 'button';
    toggle.className = 'preview-anim-toggle';
    toggle.innerHTML = '<span>Animations</span><span class="preview-anim-switch"></span>';
    bar.className = 'preview-moves';
    bar.hidden = true;
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', 'Pet animations');
    const play = function (name) {
      stage.move = name;
      stage.show(name);
      Array.from(bar.children).forEach(function (b) {
        b.classList.toggle('is-on', b.dataset.move === name);
        b.setAttribute('aria-pressed', b.dataset.move === name ? 'true' : 'false');
      });
    };
    names.forEach(function (name) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'preview-move';
      b.dataset.move = name;
      b.textContent = moveLabel(name, stage.fly);
      b.addEventListener('click', function () { play(name); });
      bar.appendChild(b);
    });
    const paint = function () {
      toggle.classList.toggle('on', alone);
      toggle.setAttribute('aria-pressed', alone ? 'true' : 'false');
      toggle.title = alone ? 'Show the player again' : 'Show only the pet and pick an animation';
      bar.hidden = !alone;
      skinMenuWrap.hidden = alone;
      viewer.zoom = alone ? stage.zoom : Math.min(zoom, zoom * 46 / (stage.reach + 8));
      viewer.playerObject.position.x = alone ? 0 : aside * Math.cos(turn);
      viewer.playerObject.position.z = alone ? 0 : -aside * Math.sin(turn);
      play(alone ? names[0] : null);
    };
    toggle.addEventListener('click', function () {
      alone = !alone;
      paint();
    });
    paint();
    previewPanel.appendChild(bar);
    previewPanel.appendChild(toggle);
  }

  const MUSIC_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/><path class="preview-music-off" d="M3 3l18 18"/></svg>';

  function buildEmoteMusic(stage) {
    const tune = stage && Store.emoteTune(cape);
    if (!tune) return;
    const toggle = document.createElement('button');
    let on = false, ready = false, waiting = true;
    const kind = cape.sfx ? 'Sound' : 'Music';
    toggle.type = 'button';
    toggle.className = 'preview-music';
    toggle.innerHTML = MUSIC_ICON;
    const paint = function () {
      toggle.classList.toggle('on', on);
      toggle.setAttribute('aria-pressed', on ? 'true' : 'false');
      toggle.title = on ? 'Turn the ' + kind.toLowerCase() + ' off' : 'Dance with the ' + kind.toLowerCase();
      toggle.setAttribute('aria-label', toggle.title);
    };
    const play = function () {
      const move = stage.move === 'walk' ? 'walk' : 'dance';
      stage.show(move);
      tune.play(move, stage);
    };
    const fail = function () {
      on = waiting = false;
      paint();
      toggle.disabled = true;
      toggle.title = kind + ' not available here';
      toggle.setAttribute('aria-label', toggle.title);
    };
    const begin = function () {
      return tune.load().then(function () {
        ready = true;
        if (waiting) on = true;
        waiting = false;
        paint();
        if (on && !document.hidden) play();
      }).catch(fail);
    };
    toggle.addEventListener('click', function () {
      waiting = false;
      on = !on;
      paint();
      if (on) begin();
      else tune.stop();
    });
    ['pointerup', 'touchend', 'keydown'].forEach(function (type) {
      document.addEventListener(type, function wake(e) {
        if (!waiting) return document.removeEventListener(type, wake, true);
        if (!toggle.contains(e.target)) begin();
      }, true);
    });
    window.addEventListener('frost:leave', function () {
      on = waiting = false;
      tune.stop();
    }, { once: true });
    document.addEventListener('visibilitychange', function () {
      if (!on || !ready) return;
      if (document.hidden) tune.stop();
      else play();
    });
    stage.moved = function () {
      if (on && ready) play();
    };
    paint();
    previewPanel.appendChild(toggle);
    begin();
  }

  function buildEffectMoves(viewer, stage) {
    if (!stage || stage.names.length < 2) return;
    const bar = document.createElement('div');
    bar.className = 'preview-moves preview-moves--effect';
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', 'Effect animations');
    const play = function (name) {
      stage.show(name);
      viewer.animation = (name === 'walk' || name === 'swim') && skinview3d.WalkingAnimation ? new skinview3d.WalkingAnimation() : null;
      if (name !== 'walk' && name !== 'swim' && viewer.playerObject.resetJoints) viewer.playerObject.resetJoints();
      viewer.zoom = stage.zooms[name];
      Array.from(bar.children).forEach(function (b) {
        b.classList.toggle('is-on', b.dataset.move === name);
        b.setAttribute('aria-pressed', b.dataset.move === name ? 'true' : 'false');
      });
    };
    const order = ['idle', 'walk', 'jump', 'swim', 'fly'];
    stage.names.slice().sort(function (a, b) { return order.indexOf(a) - order.indexOf(b); }).forEach(function (name) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'preview-move';
      b.dataset.move = name;
      b.textContent = moveLabel(name, false);
      b.addEventListener('click', function () { play(name); });
      bar.appendChild(b);
    });
    play(bar.firstChild.dataset.move);
    previewPanel.appendChild(bar);
  }

  function buildEmoteMoves(stage) {
    if (!stage || stage.names.indexOf('walk') === -1) return;
    const bar = document.createElement('div');
    bar.className = 'preview-moves preview-moves--effect';
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', 'Emote animations');
    const play = function (name) {
      stage.move = name;
      stage.show(name);
      if (stage.moved) stage.moved();
      Array.from(bar.children).forEach(function (b) {
        b.classList.toggle('is-on', b.dataset.move === name);
        b.setAttribute('aria-pressed', b.dataset.move === name ? 'true' : 'false');
      });
    };
    ['dance', 'walk'].forEach(function (name) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'preview-move';
      b.dataset.move = name;
      b.textContent = moveLabel(name, false);
      b.addEventListener('click', function () { play(name); });
      bar.appendChild(b);
    });
    play('dance');
    previewPanel.appendChild(bar);
  }

  function startCapeAnimation(viewer) {
    if (!cape.animated || cape.slot) return;
    decodeGifFrames(Store.capeFileUrl(cape, cape.animated)).then(function (frames) {
      if (frames.length < 2) return;
      animFrames = frames;
      buildAnimToggle(viewer);
      if (animOn) playCapeAnimation(viewer);
    });
  }

  function fetchObjectUrl(url) {
    return fetch(url, { cache: url.indexOf('?v=') !== -1 ? 'force-cache' : 'no-cache' })
      .then(function (r) {
        if (!r.ok) throw new Error('http_' + r.status);
        return r.blob();
      })
      .then(function (blob) {
          return URL.createObjectURL(blob);
      });
  }

  function previewSize() {
      return Math.min(previewPanel.clientWidth || 460, 620);
  }

  function startViewer() {
    if (viewerStarted || !cape || typeof skinview3d === 'undefined') return;
    viewerStarted = true;
    const canvas = document.createElement('canvas');
    previewPanel.appendChild(canvas);
    const size = previewSize();
    viewer = new skinview3d.SkinViewer({
      canvas: canvas,
      width: size,
      height: size,
      zoom: 0.9
    });
    viewer.controls.enableZoom = false;
    viewer.controls.enablePan = false;
    viewer.autoRotate = true;
    viewer.autoRotateSpeed = 0.5;
    viewer.playerObject.rotation.y = Math.PI;
    if (cape.slot) {
      const view = window.Cosmetic3D.view(cape.slot);
      viewer.zoom = view.zoom;
      viewer.playerObject.rotation.y = view.turn;
      if (cape.slot === 'emote') viewer.autoRotate = false;
    }
    viewer.controls.addEventListener('start', function () {
        viewer.autoRotate = false;
    });
    Promise.all([
      loadInitialSkin(viewer),
      cape.slot ? window.Cosmetic3D.load(viewer, Store.capeFileUrl(cape, 'cosmetics/' + cape.id + '.json')) : fetchObjectUrl(Store.capeFileUrl(cape)).then(function (url) {
        staticCapeUrl = url;
        return viewer.loadCape(url);
      })
    ]).then(function (loaded) {
      const skeleton = document.getElementById('previewSkeleton');
      if (skeleton) skeleton.remove();
      const hint = document.getElementById('previewHint');
      if (hint) hint.hidden = false;
      skinMenuWrap.hidden = false;
      updateSkinMenuState();
      if (!cape.slot) buildElytraToggle(viewer);
      if (cape.slot === 'pet') buildPetMoves(viewer, loaded[1].stage);
      if (cape.slot === 'emote' && loaded[1].stage) viewer.zoom = loaded[1].stage.zoom;
      if (cape.slot === 'emote' && cape.music) buildEmoteMusic(loaded[1].stage);
      if (cape.slot === 'emote' && cape.walk && loaded[1].stage) {
        viewer.zoom = loaded[1].stage.zoom * 0.92;
        viewer.playerObject.position.y -= 3;
        buildEmoteMoves(loaded[1].stage);
      }
      if (cape.slot === 'effect') buildEffectMoves(viewer, loaded[1].stage);
      viewerReady = true;
      previewSettled();
      wearMySkin(viewer);
      startCapeAnimation(viewer);
    }).catch(function () {
      previewSettled();
      viewerStarted = false;
      viewer = null;
      canvas.remove();
      const skeleton = document.getElementById('previewSkeleton');
      if (skeleton) skeleton.classList.remove('skeleton-shimmer');
    });
    window.addEventListener('resize', function () {
      if (!viewer) return;
      const newSize = previewSize();
      viewer.setSize(newSize, newSize);
    });
  }

  window.addEventListener('frost:leave', function () {
    if (viewer && viewer.dispose) viewer.dispose();
    viewer = null;
  }, { once: true });

  if (!capeId) {
    showNotFound();
    return;
  }

  let catalogAll = [];
  let capeCollections = null;
  Store.loadCollections().then(function (list) {
    capeCollections = list;
    if (cape && document.getElementById('detailInfo')) renderInfo(Store.getProfile());
  });

  function storeVisible(c) {
    if (Store.comingSoon(c) || Store.eventInfo(c)) return true;
    if (!c || !c.store || c.store.subscription || Store.isStoreHidden(c)) return false;
    const limited = Store.limitedInfo(c);
    return !(limited && !limited.active);
  }

  function variantList() {
    if (!cape || !cape.variantGroup) return [];
    return catalogAll.filter(function (c) {
        return c.variantGroup === cape.variantGroup && (c.id === cape.id || storeVisible(c));
    });
  }

  const SIMILAR_CANDIDATES = 60;
  let previewSettled = null;
  const previewDone = new Promise(function (resolve) { previewSettled = resolve; });
  setTimeout(function () { previewSettled(); }, 8000);

  let similarCache = null;
  function findSimilar() {
    if (similarCache) return similarCache;
    const variantIds = variantList().map(function (v) { return v.id; });
    const place = catalogAll.indexOf(cape);
    const pool = catalogAll.map(function (c, i) { return { cape: c, distance: Math.abs(i - place) }; }).filter(function (entry) {
      const c = entry.cape;
      if ((c.slot || '') !== (cape.slot || '') || c.id === cape.id || variantIds.indexOf(c.id) !== -1 || !storeVisible(c)) return false;
      return cape.mature === true || c.mature !== true;
    }).sort(function (a, b) { return a.distance - b.distance; }).slice(0, SIMILAR_CANDIDATES).map(function (entry) { return entry.cape; });
    similarCache = previewDone.then(function () {
      return Promise.all([Store.capeColors(cape)].concat(pool.map(function (c) { return Store.capeColors(c); })));
    }).then(function (results) {
      const own = results[0] || [];
      return pool.map(function (c, i) {
        const colors = results[i + 1] || [];
        let score = 0;
        if (cape.mature === true && c.mature === true) score += 10;
        colors.forEach(function (col) {
            if (own.indexOf(col) === -1) return;
            const weight = ['black', 'gray', 'white'].indexOf(col) !== -1 ? 0.5 : 1;
            score += (own.indexOf(col) === 0 && colors.indexOf(col) === 0 ? 4 : 2) * weight;
        });
        if (score > 0 && Store.isPartnerCape(cape) && Store.isPartnerCape(c)) score += 1;
        if (score > 0 && !!cape.animated === !!c.animated) score += 0.5;
        if (cape.slot) score += 5;
        return { cape: c, score: score, time: Store.releaseTime(c) || 0 };
      }).filter(function (x) { return x.score > 0; }).sort(function (a, b) {
          return b.score - a.score || b.time - a.time;
      }).slice(0, 6).map(function (x) { return x.cape; });
    });
    return similarCache;
  }

  function renderSimilar(profile) {
    findSimilar().then(function (list) {
      const section = document.getElementById('detailSimilar');
      const grid = document.getElementById('similarGrid');
      grid.innerHTML = '';
      list.forEach(function (c) {
          grid.appendChild(Store.buildCapeCard(c, profile));
      });
      section.hidden = list.length === 0;
    }).catch(function () {});
  }

  Store.fetchJsonWithRetry(Store.capesJsonUrl, { cache: 'no-store' }, 2)
    .then(function (data) {
      const catalog = Array.isArray(data) ? data : [];
      catalogAll = catalog;
      cape = catalog.find(function (c) {
          return c.id === capeId && (c.store || c.boost === true || Store.comingSoon(c) || Store.eventInfo(c));
      }) || null;
      if (!cape) {
        showNotFound();
        return;
      }
      const category = Store.category(cape.slot);
      document.getElementById('detailBack').href = category.href;
      document.getElementById('detailBackText').textContent = 'Back to ' + category.title.toLowerCase();
      const drop = document.querySelector('.nav-drop-link');
      if (drop) drop.classList.add('active');
      document.querySelectorAll('.nav-links a').forEach(function (a) {
          if (a.getAttribute('href') === category.href) a.classList.add('active');
      });
      document.title = (cape.name || cape.id) + ' | Frost Store';
      renderInfo(Store.getProfile());
      Store.onProfile(function (profile) {
        renderInfo(profile);
        renderSimilar(profile);
      });
      startViewer();
    })
    .catch(function () {
        showNotFound();
    });
})();
