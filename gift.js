(function () {
  const Store = window.FrostStore;
  const BOT_BASE = 'https://api.frostclient.eu';
  const SKIN_KEY = 'frostStoreSkin';
  const code = String(new URLSearchParams(window.location.search).get('c') || '').trim().toLowerCase();
  const layout = document.getElementById('detailLayout');
  const notFound = document.getElementById('detailNotfound');
  const info = document.getElementById('detailInfo');
  const previewPanel = document.getElementById('previewPanel');
  let gift = null;
  let claiming = false;
  let claimError = '';
  let justClaimed = false;
  let claimedFlash = false;
  const CLAIMED_FLASH_MS = 2500;
  const CHECK_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';
  let viewer = null;
  let viewerStarted = false;
  let staticCapeUrl = null;
  let animFrames = null;
  let animTimer = null;
  let animOn = true;

  const ERROR_TEXT = {
    not_signed_in: 'Your session expired. Sign in again to claim this gift.',
    already_owned: 'You already own this cloak.',
    expired: 'This gift has expired.',
    full: 'All gifts from this link have already been claimed.',
    revoked: 'This gift is no longer available.',
    rate_limited: 'Too many attempts. Wait a minute and try again.',
    grant_failed: 'The cloak could not be added to your account right now. Try again in a moment.',
    not_found: 'This gift link is invalid.',
    join_discord: 'Join the Frost Discord server with this account first, then claim the gift again.'
  };
  const DISCORD_URL = 'https://discord.gg/Kn8ydsABU8';

  function isLite() {
    return !!(gift && gift.kind === 'lite');
  }

  function claimedText() {
    return isLite()
      ? 'Gift claimed. Lite is active on your Discord account. Open the Frost Launcher, sign in with the same account and pick a Lite instance.'
      : 'Gift claimed. It is now in your account. ' + Store.wearNote(gift.cape);
  }

  function showNotFound() {
    layout.hidden = true;
    notFound.hidden = false;
  }

  function formatDateTime(iso) {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleString(undefined, { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  function claimsLabel() {
    if (gift.maxClaims == null) return gift.claims + ' claimed · unlimited';
    return gift.claims + ' / ' + gift.maxClaims + ' claimed';
  }

  function ownsCape(profile) {
    if (!gift || !gift.cape) return false;
    if (gift.claimed || justClaimed) return true;
    if (isLite()) return false;
    return !!(profile && profile.owned && profile.owned.indexOf(gift.cape.id) !== -1);
  }

  function note(text, isError) {
    const el = document.createElement('div');
    el.className = 'detail-cta-note' + (isError ? ' gift-cta-error' : '');
    el.textContent = text;
    return el;
  }

  function disabledButton(text) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'detail-cta cta-disabled';
    btn.disabled = true;
    btn.textContent = text;
    return btn;
  }

  function buildCta(profile) {
    const wrap = document.createElement('div');
    wrap.className = 'detail-cta-wrap';
    const loggedIn = !!(profile && profile.user);
    if (!profile && Store.loadToken() && !Store.isAuthSettled()) {
      wrap.appendChild(disabledButton('· · ·'));
      return wrap;
    }
    if (claimedFlash) {
      const done = document.createElement('button');
      done.type = 'button';
      done.className = 'detail-cta gift-cta-claimed';
      done.disabled = true;
      done.innerHTML = CHECK_ICON + '<span>Claimed</span>';
      wrap.appendChild(done);
      wrap.appendChild(note(claimedText()));
      return wrap;
    }
    if (loggedIn && isLite() && (gift.claimed || justClaimed)) {
      const btn = document.createElement('a');
      btn.className = 'detail-cta cta-lite';
      btn.href = 'https://frostclient.eu/?openDownload';
      btn.textContent = 'Download the launcher';
      wrap.appendChild(btn);
      wrap.appendChild(note(claimedText()));
      return wrap;
    }
    if (loggedIn && !isLite() && (gift.cape.slot || !Store.equipInLauncher) && ownsCape(profile)) {
      wrap.appendChild(disabledButton('Owned'));
      wrap.appendChild(note(Store.wearNote(gift.cape)));
      return wrap;
    }
    if (loggedIn && ownsCape(profile)) {
      const btn = document.createElement('a');
      btn.className = 'detail-cta cta-buy';
      btn.href = 'frostclient://cape/' + encodeURIComponent(gift.cape.id);
      btn.textContent = 'Equip';
      wrap.appendChild(btn);
      wrap.appendChild(note(justClaimed || gift.claimed
        ? 'Gift claimed. The cloak is now in your account and in the Frost Client Launcher.'
        : 'You already own this cloak. Equip opens the Frost Client Launcher.'));
      return wrap;
    }
    if (gift.status === 'expired') {
      wrap.appendChild(disabledButton('Gift expired'));
      return wrap;
    }
    if (gift.status === 'full') {
      wrap.appendChild(disabledButton('All gifts claimed'));
      return wrap;
    }
    if (gift.status === 'revoked') {
      wrap.appendChild(disabledButton('Gift unavailable'));
      return wrap;
    }
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'detail-cta cta-buy';
    if (!loggedIn) {
      btn.textContent = 'Sign in to claim';
      btn.addEventListener('click', function () {
          Store.startLogin('store', '.g.' + code);
      });
      wrap.appendChild(btn);
      wrap.appendChild(note(isLite() ? 'Sign in with Discord so Lite can be activated on your account.' : Store.wording(gift.cape, 'Sign in with Discord so the cloak can be added to your account.')));
      return wrap;
    }
    if (claiming) {
      btn.classList.add('gift-cta-loading');
      btn.setAttribute('aria-busy', 'true');
      btn.innerHTML = '<span class="gift-cta-spinner" aria-hidden="true"></span><span>Claiming…</span>';
    } else {
      btn.textContent = 'Claim Gift';
    }
    btn.disabled = claiming;
    btn.addEventListener('click', claim);
    wrap.appendChild(btn);
    if (claimError) {
      wrap.appendChild(note(claimError, true));
      if (claimError === ERROR_TEXT.join_discord) {
        const join = document.createElement('a');
        join.className = 'detail-cta cta-cart';
        join.href = DISCORD_URL;
        join.target = '_blank';
        join.rel = 'noopener noreferrer';
        join.textContent = 'Join the Discord';
        wrap.appendChild(join);
      }
    } else wrap.appendChild(note(isLite() ? 'Lite is activated on your Discord account right away. No card, no renewal.' : Store.wording(gift.cape, 'The cloak is added to your account right away.')));
    return wrap;
  }

  function metaRow(label, value) {
    const row = document.createElement('div');
    row.className = 'detail-meta-row';
    const l = document.createElement('span');
    l.className = 'detail-meta-label';
    l.textContent = label;
    const v = document.createElement('span');
    v.className = 'detail-meta-value';
    v.textContent = value;
    row.appendChild(l);
    row.appendChild(v);
    return row;
  }

  function renderInfo(profile) {
    if (!gift) return;
    info.innerHTML = '';
    const name = document.createElement('h1');
    name.className = 'detail-name';
    name.textContent = isLite() ? 'FrostClient Lite · ' + gift.days + ' days' : gift.cape.name;
    info.appendChild(name);
    const priceRow = document.createElement('div');
    priceRow.className = 'detail-price-row';
    const pill = document.createElement('span');
    pill.className = 'cape-price-pill ' + (gift.status === 'active' ? 'pill-free' : 'pill-soon');
    pill.textContent = gift.status === 'active' ? 'FREE GIFT' : 'GIFT ENDED';
    priceRow.appendChild(pill);
    info.appendChild(priceRow);
    const meta = document.createElement('div');
    meta.className = 'detail-meta';
    meta.appendChild(metaRow(gift.status === 'expired' ? 'Ended' : 'Available until', formatDateTime(gift.expiresAt)));
    if (isLite()) meta.appendChild(metaRow('Includes', 'Lite build, Lite cloak, badge and Discord role'));
    else {
      meta.appendChild(metaRow('Claims', claimsLabel()));
      if (gift.cape.slot) meta.appendChild(metaRow('Type', Store.kindLabel(gift.cape)));
      else meta.appendChild(metaRow('Animated', gift.cape.animated ? 'Yes' : 'No'));
    }
    info.appendChild(meta);
    if (isLite()) {
      const desc = document.createElement('p');
      desc.className = 'detail-desc';
      desc.textContent = 'Someone bought you ' + gift.days + ' days of FrostClient Lite. It is a one-time gift: nothing renews and you never enter a card.';
      info.appendChild(desc);
    } else if (gift.cape.description) {
      const desc = document.createElement('p');
      desc.className = 'detail-desc';
      desc.textContent = gift.cape.description;
      info.appendChild(desc);
    }
    info.appendChild(buildCta(profile));
  }

  function applyGift(data) {
    gift = {
      status: data.status,
      maxClaims: data.maxClaims,
      claims: data.claims,
      expiresAt: data.expiresAt,
      claimed: !!data.claimed,
      kind: data.kind || 'cape',
      days: data.days || 0,
      cape: data.cape
    };
  }

  function claim() {
    if (claiming) return;
    const token = Store.loadToken();
    if (!token) {
      Store.startLogin('store', '.g.' + code);
      return;
    }
    claiming = true;
    claimError = '';
    renderInfo(Store.getProfile());
    fetch(BOT_BASE + '/cape-gift/claim', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: code, token: token })
    })
      .then(function (r) {
          return r.json();
      })
      .then(function (data) {
        claiming = false;
        if (data && data.cape) applyGift(data);
        if (data && data.ok) {
          justClaimed = true;
          claimedFlash = true;
          setTimeout(function () {
            claimedFlash = false;
            renderInfo(Store.getProfile());
          }, CLAIMED_FLASH_MS);
          Store.refreshProfile();
        } else {
          claimError = ERROR_TEXT[data && data.error] || 'Something went wrong. Try again in a moment.';
          if (gift.cape && !isLite() && claimError !== ERROR_TEXT.join_discord) claimError = Store.wording(gift.cape, claimError);
          if (data && data.error === 'not_signed_in') Store.clearAuth();
        }
        renderInfo(Store.getProfile());
      })
      .catch(function () {
        claiming = false;
        claimError = 'Network error. Check your connection and try again.';
        renderInfo(Store.getProfile());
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

  function loadSavedSkin() {
    try {
        return JSON.parse(localStorage.getItem(SKIN_KEY) || 'null');
    } catch (e) {
        return null;
    }
  }

  function loadDefaultSkin(v) {
    return fetchObjectUrl('skin.png').then(function (url) {
        return v.loadSkin(url);
    });
  }

  function loadInitialSkin(v) {
    const saved = loadSavedSkin();
    if (!saved || !saved.skinUrl) return loadDefaultSkin(v);
    const model = saved.model === 'slim' ? 'slim' : (saved.model === 'default' ? 'default' : 'auto-detect');
    return Promise.resolve(v.loadSkin(saved.skinUrl, { model: model })).catch(function () {
        return loadDefaultSkin(v);
    });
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

  function stopCapeAnimation() {
    if (animTimer) clearTimeout(animTimer);
    animTimer = null;
  }

  function playCapeAnimation(v) {
    if (!animFrames || animFrames.length < 2 || animTimer || !v.capeCanvas) return;
    let index = 0;
    (function step() {
      const frame = animFrames[index];
      index = (index + 1) % animFrames.length;
      try {
        const ctx = v.capeCanvas.getContext('2d');
        ctx.globalCompositeOperation = 'copy';
        ctx.drawImage(frame.canvas, 0, 0, v.capeCanvas.width, v.capeCanvas.height);
        ctx.globalCompositeOperation = 'source-over';
        if (v.capeTexture) v.capeTexture.needsUpdate = true;
      } catch (err) {}
      animTimer = setTimeout(step, frame.delay);
    })();
  }

  function buildAnimToggle(v) {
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
        playCapeAnimation(v);
      } else {
        stopCapeAnimation();
        if (staticCapeUrl) {
          const result = v.loadCape(staticCapeUrl);
          if (result && result.catch) result.catch(function () {});
        }
      }
    });
    previewPanel.appendChild(btn);
  }

  function startViewer() {
    if (viewerStarted || !gift || typeof skinview3d === 'undefined') return;
    viewerStarted = true;
    const canvas = document.createElement('canvas');
    previewPanel.appendChild(canvas);
    const size = Math.min(previewPanel.clientWidth || 460, 620);
    viewer = new skinview3d.SkinViewer({ canvas: canvas, width: size, height: size, zoom: 0.9 });
    viewer.controls.enableZoom = false;
    viewer.controls.enablePan = false;
    viewer.autoRotate = true;
    viewer.autoRotateSpeed = 0.5;
    viewer.playerObject.rotation.y = Math.PI;
    if (gift.cape.slot) {
      const view = window.Cosmetic3D.view(gift.cape.slot);
      viewer.zoom = view.zoom;
      viewer.playerObject.rotation.y = view.turn;
    }
    viewer.controls.addEventListener('start', function () {
        viewer.autoRotate = false;
    });
    Promise.all([
      loadInitialSkin(viewer),
      gift.cape.slot ? window.Cosmetic3D.load(viewer, Store.capeFileUrl(gift.cape, 'cosmetics/' + gift.cape.id + '.json')) : fetchObjectUrl(Store.capeFileUrl(gift.cape)).then(function (url) {
        staticCapeUrl = url;
        return viewer.loadCape(url);
      })
    ]).then(function () {
      const skeleton = document.getElementById('previewSkeleton');
      if (skeleton) skeleton.remove();
      const hint = document.getElementById('previewHint');
      if (hint) hint.hidden = false;
      if (gift.cape.animated && !gift.cape.slot) {
        decodeGifFrames(Store.capeFileUrl(gift.cape, gift.cape.animated)).then(function (frames) {
          if (frames.length < 2) return;
          animFrames = frames;
          buildAnimToggle(viewer);
          if (animOn) playCapeAnimation(viewer);
        });
      }
    }).catch(function () {
      viewerStarted = false;
      viewer = null;
      canvas.remove();
      const skeleton = document.getElementById('previewSkeleton');
      if (skeleton) skeleton.classList.remove('skeleton-shimmer');
    });
    window.addEventListener('resize', function () {
      if (!viewer) return;
      const newSize = Math.min(previewPanel.clientWidth || 460, 620);
      viewer.setSize(newSize, newSize);
    });
  }

  function loadGift() {
    const token = Store.loadToken();
    const url = BOT_BASE + '/cape-gift/info?code=' + encodeURIComponent(code) + (token ? '&token=' + encodeURIComponent(token) : '');
    return fetch(url, { cache: 'no-store' }).then(function (r) {
        return r.json();
    });
  }

  if (!/^[a-z0-9]{4,32}$/.test(code)) {
    showNotFound();
    return;
  }

  loadGift()
    .then(function (data) {
      if (!data || !data.ok || !data.cape) {
        showNotFound();
        return;
      }
      applyGift(data);
      document.title = (isLite() ? 'FrostClient Lite' : gift.cape.name) + ' Gift | Frost Store';
      renderInfo(Store.getProfile());
      Store.onProfile(function (profile) {
          renderInfo(profile);
      });
      startViewer();
    })
    .catch(function () {
        showNotFound();
    });
})();
