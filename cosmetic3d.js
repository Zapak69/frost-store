(function () {
  const PARTS = { head: ['head', 0], body: ['body', 6], right_arm: ['rightArm', 0], left_arm: ['leftArm', 0], right_leg: ['rightLeg', 0], left_leg: ['leftLeg', 0], pet: ['body', 6], effect: [null, 8], emote: [null, 8] };
  const VIEW = { hat: { turn: 0.5, zoom: 0.7 }, gloves: { turn: 0.45, zoom: 0.9 }, boots: { turn: 0.6, zoom: 0.9 }, back: { turn: Math.PI, zoom: 0.8 }, pet: { turn: 0.5, zoom: 0.64 }, effect: { turn: 0.5, zoom: 0.72 }, emote: { turn: 0.35, zoom: 0.72 } };
  const PLAYER_EDGE = 9.5;
  const CORNERS = [
    [[1, 1, 0], [1, 0, 0], [0, 0, 0], [0, 1, 0]],
    [[1, 1, 1], [1, 0, 1], [1, 0, 0], [1, 1, 0]],
    [[0, 1, 1], [0, 0, 1], [1, 0, 1], [1, 1, 1]],
    [[0, 1, 0], [0, 0, 0], [0, 0, 1], [0, 1, 1]],
    [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]],
    [[0, 0, 1], [0, 0, 0], [1, 0, 0], [1, 0, 1]]
  ];

  function matrix(rx, ry, rz, pivot, move, grow) {
    const k = Math.PI / 180, cx = Math.cos(rx * k), sx = Math.sin(rx * k), cy = Math.cos(ry * k), sy = Math.sin(ry * k), cz = Math.cos(rz * k), sz = Math.sin(rz * k);
    const m = [cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx, 0, sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx, 0, -sy, cy * sx, cy * cx, 0];
    if (grow) for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) m[r * 4 + c] *= grow[c];
    for (let r = 0; r < 3; r++) m[r * 4 + 3] = pivot[r] + (move ? move[r] : 0) - m[r * 4] * pivot[0] - m[r * 4 + 1] * pivot[1] - m[r * 4 + 2] * pivot[2];
    return m;
  }

  function multiply(a, b) {
    const o = new Array(12);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) o[r * 4 + c] = a[r * 4] * b[c] + a[r * 4 + 1] * b[c + 4] + a[r * 4 + 2] * b[c + 8] + (c === 3 ? a[r * 4 + 3] : 0);
    return o;
  }

  function apply(m, x, y, z) {
    return [m[0] * x + m[1] * y + m[2] * z + m[3], m[4] * x + m[5] * y + m[6] * z + m[7], m[8] * x + m[9] * y + m[10] * z + m[11]];
  }

  function sample(track, at, once, turn) {
    const count = track.length / 3, p = once ? Math.min(1, at) * (count - 1) : at % 1 * count, i = Math.floor(p) % count, j = once ? Math.min(count - 1, i + 1) : (i + 1) % count, f = p - Math.floor(p);
    return [0, 1, 2].map(function (a) { const gap = track[j * 3 + a] - track[i * 3 + a]; return track[i * 3 + a] + (turn ? gap - 360 * Math.round(gap / 360) : gap) * f; });
  }

  const ROLES = /^(idle|walk|run|fly|hover|swim|fall|dive|jump|sit|lie|sleep)$/;

  function playlist(piece) {
    const anims = piece.anims || {}, calm = piece.part === 'emote' && anims.dance || anims.idle || anims.hover || anims.fly || anims.flap;
    if (!calm) return [];
    if (piece.part !== 'pet') return [{ anim: calm, time: calm.length || 1 }];
    const rest = { anim: calm, time: (calm.length || 1) * Math.max(1, Math.round(4 / (calm.length || 1))) };
    return Object.keys(anims).filter(function (n) { return !ROLES.test(n); }).reduce(function (list, n) {
      return list.concat([rest, { anim: anims[n], time: anims[n].length * (anims[n].once ? 1 : 2) }]);
    }, []).concat(rest);
  }

  function span(piece) {
    return playlist(piece).reduce(function (t, s) { return t + s.time; }, 0) || 1;
  }

  function playing(piece, seconds, only) {
    const chosen = only && (piece.anims || {})[only];
    if (chosen && !chosen.once) return { anim: chosen, at: seconds / (chosen.length || 1) };
    if (chosen) {
      const dance = piece.part === 'emote' && piece.anims.dance, lead = 1.2;
      if (only === 'end' && dance) {
        const t = seconds % (chosen.length + lead + 0.5);
        return t < lead ? { anim: dance, at: 1 - (lead - t) / dance.length } : { anim: chosen, at: (t - lead) / chosen.length };
      }
      const calm = dance || piece.anims.idle || chosen, t = seconds % (chosen.length + 0.9);
      return t < chosen.length || calm === chosen ? { anim: chosen, at: t / chosen.length } : { anim: calm, at: (t - chosen.length) / (calm.length || 1) };
    }
    const list = playlist(piece);
    let t = seconds % span(piece), i = 0;
    while (i < list.length - 1 && t >= list[i].time) t -= list[i++].time;
    return list.length ? { anim: list[i].anim, at: t / (list[i].anim.length || 1) } : null;
  }

  function settled(track, at, once) {
    if (!track) return at;
    if (once) {
      const end = track.length / 3 - 1, k = Math.min(end - 1, Math.floor(Math.min(1, at) * end));
      return k >= 0 && at < 1 && [0, 1, 2].some(function (a) { return Math.abs(track[k * 3 + 3 + a] - track[k * 3 + a]) > 5; }) ? (k + 0.001) / end : at;
    }
    const count = track.length / 3, i = Math.floor(at % 1 * count) % count, j = (i + 1) % count;
    return [0, 1, 2].some(function (a) { return Math.abs(track[j * 3 + a] - track[i * 3 + a]) > 5; }) ? (i + 0.001) / count : at;
  }

  function pose(piece, seconds, only) {
    const now = playing(piece, seconds, only), anim = now && now.anim, time = now ? now.at : 0, once = !!(anim && anim.once), out = [];
    piece.bones.forEach(function (row, b) {
      const at = (piece.part === 'effect' || piece.part === 'emote') && anim && anim.moves ? settled(anim.moves[b], time, once) : time;
      const spin = anim && anim.tracks[b] ? sample(anim.tracks[b], at, once, true) : [0, 0, 0], move = anim && anim.moves && anim.moves[b] ? sample(anim.moves[b], at, once) : null, grow = anim && anim.scales && anim.scales[b] ? sample(anim.scales[b], at, once) : null;
      const local = matrix((row[4] || 0) + spin[0], (row[5] || 0) + spin[1], (row[6] || 0) + spin[2], row.slice(1, 4), move, grow);
      out.push(row[0] >= 0 ? multiply(out[row[0]], local) : local);
    });
    return out;
  }

  function collect(piece, light) {
    const points = [], bones = [], uvs = [], index = [];
    piece.cubes.forEach(function (c) {
      if (!!c[1] !== light) return;
      const lo = c.slice(3, 6), hi = c.slice(6, 9), turn = matrix(c[9], c[10], c[11], c.slice(12, 15));
      let k = 15;
      for (let i = 0; i < 6; i++) {
        if (!(c[2] & 1 << i)) continue;
        const uv = [[c[k], c[k + 1]], [c[k], c[k + 3]], [c[k + 2], c[k + 3]], [c[k + 2], c[k + 1]]], turns = c[2] >> 6 + i * 2 & 3, base = bones.length;
        k += 4;
        CORNERS[i].forEach(function (corner, j) {
          points.push(apply(turn, corner[0] ? hi[0] : lo[0], corner[1] ? hi[1] : lo[1], corner[2] ? hi[2] : lo[2]));
          bones.push(c[0]);
          uvs.push(uv[j + turns & 3][0], 1 - uv[j + turns & 3][1]);
        });
        index.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    });
    return { points: points, bones: bones, uvs: uvs, index: index };
  }

  function place(piece, data, seconds, target, offset, only) {
    const bones = pose(piece, seconds, only), s = 0.5 * (piece.s || 1);
    data.points.forEach(function (p, i) {
      const q = data.bones[i] >= 0 ? apply(bones[data.bones[i]], p[0], p[1], p[2]) : p;
      target[i * 3] = piece.xo - (q[0] - piece.cx) * s;
      target[i * 3 + 1] = offset - piece.yo + q[1] * s;
      target[i * 3 + 2] = -piece.zo - (q[2] - 8) * s;
    });
  }

  function textureClass(viewer) {
    const made = viewer.skinTexture || viewer.capeTexture;
    if (made) return made.constructor;
    viewer.recreateCapeTexture();
    const found = viewer.capeTexture.constructor;
    viewer.resetCape();
    return found;
  }

  function image(base64) {
    return new Promise(function (resolve, reject) {
      const img = new Image();
      img.onload = function () {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        canvas.getContext('2d').drawImage(img, 0, 0);
        resolve(canvas);
      };
      img.onerror = function () { reject(new Error('The texture could not be read.')); };
      img.src = 'data:image/png;base64,' + base64;
    });
  }

  function strip(canvas, flip) {
    const frame = document.createElement('canvas'), order = flip.order || null, count = order ? order.length : flip.n, ctx = frame.getContext('2d');
    let shown = -1;
    frame.width = canvas.width;
    frame.height = canvas.height / flip.n;
    const show = function (seconds) {
      const step = Math.floor(seconds * 20 / flip.t) % count, next = order ? order[step] : step;
      if (next === shown) return false;
      shown = next;
      ctx.clearRect(0, 0, frame.width, frame.height);
      ctx.drawImage(canvas, 0, -next * frame.height);
      return true;
    };
    show(0);
    return { canvas: frame, show: show };
  }

  function bounds(parts, names, steps) {
    const box = [[Infinity, -Infinity], [Infinity, -Infinity], [Infinity, -Infinity]];
    parts.forEach(function (part) {
      const spot = new Float32Array(part.data.points.length * 3);
      names.forEach(function (name) {
        const length = name ? part.piece.anims[name].length : span(part.piece);
        for (let i = 0; i < steps; i++) {
          place(part.piece, part.data, length * i / steps, spot, part.offset, name);
          spot.forEach(function (v, k) {
            box[k % 3][0] = Math.min(box[k % 3][0], v);
            box[k % 3][1] = Math.max(box[k % 3][1], v);
          });
        }
      });
    });
    return box;
  }

  function effectStage(viewer, parts, meshes) {
    const own = parts.filter(function (p) { return p.piece.part === 'effect'; }), skin = viewer.playerObject.skin, home = skin.position.clone();
    if (!own.length) return null;
    const anims = own[0].piece.anims || {}, names = Object.keys(anims), zooms = {}, drops = {};
    names.forEach(function (n) {
      const box = bounds(own, [n], 20), lying = n === 'fly' || n === 'swim', reach = Math.hypot(Math.max(-box[0][0], box[0][1]), Math.max(-box[2][0], box[2][1], lying ? 30 : 0));
      const up = lying ? 14 : 0, high = lying ? Math.max(0, box[1][1] + up) : Math.max(n === 'jump' ? 28 : 16, box[1][1]), low = lying ? Math.min(-8, box[1][0] + up) : Math.min(-16, box[1][0]);
      zooms[n] = Math.min(0.66, 27 / Math.max(20, reach * 2), 22 / (high - low));
      drops[n] = -(high + low) / 2 - 3.2 / zooms[n];
    });
    const stage = { only: null, since: performance.now(), names: names, zooms: zooms };
    stage.pose = function () {
      const lying = stage.only === 'fly' || stage.only === 'swim', t = (performance.now() - stage.since) / 1000 % ((anims.jump ? anims.jump.length : 0) + 0.9) / 0.6, lift = lying ? 14 : stage.only === 'jump' && t < 1 ? 48 * t * (1 - t) : 0;
      skin.rotation.x = lying ? Math.PI / 2 : 0;
      if (stage.only === 'fly') skin.position.set(home.x, lift - 16, home.z + 24);
      else if (stage.only === 'swim') skin.position.set(home.x, lift - 11.2, home.z + 8);
      else skin.position.set(home.x, home.y + lift, home.z);
      meshes.forEach(function (m) { m.position.y = lift; });
    };
    stage.show = function (name) {
      stage.only = name && anims[name] ? name : null;
      stage.since = performance.now();
      viewer.playerObject.position.y = stage.only ? drops[stage.only] : 0;
      stage.pose();
    };
    return stage;
  }

  function petStage(viewer, bundle, parts, meshes) {
    const pet = parts.filter(function (p) { return p.piece.part === 'pet'; });
    if (!pet.length) return effectStage(viewer, parts, meshes);
    const anims = pet[0].piece.anims || {}, names = Object.keys(anims), calm = bounds(pet, [null], 48), beside = Math.min(0, -PLAYER_EDGE - calm[0][1]), box = names.length ? bounds(pet, names, 10) : null;
    const size = box ? Math.max(box[1][1] - box[1][0], box[0][1] - box[0][0], box[2][1] - box[2][0]) : 1;
    const layers = ['head', 'body', 'rightArm', 'leftArm', 'rightLeg', 'leftLeg'].map(function (n) { return viewer.playerObject.skin[n]; });
    const stage = { only: null, since: performance.now(), names: names, fly: !!(bundle.pet && bundle.pet.fly) };
    let hidden = false;
    const settle = function () {
      const alone = stage.only !== null && !stage.roaming;
      if (alone !== hidden) layers.forEach(function (l) { l.innerLayer.visible = l.outerLayer.visible = !alone; });
      hidden = alone;
      if (stage.roaming) return;
      meshes.forEach(function (m) {
        if (!alone) m.position.set(beside, 0, 0);
        else m.position.set(-(box[0][0] + box[0][1]) / 2, -3.5 - (box[1][0] + box[1][1]) / 2, -(box[2][0] + box[2][1]) / 2);
      });
    };
    stage.zoom = Math.min(2, 24 / size);
    stage.reach = -beside - calm[0][0];
    stage.half = Math.max(calm[0][1] - calm[0][0], calm[2][1] - calm[2][0]) / 2;
    stage.ring = PLAYER_EDGE + stage.half * 0.7;
    stage.roam = function () {
      if (stage.roaming) return;
      stage.roaming = true;
      const pace = 16 * ((bundle.pet && bundle.pet.pace && bundle.pet.pace.walk) || 1), ring = stage.ring, has = function (n) { return !!anims[n]; };
      let angle = -Math.PI / 2, yaw = 0, rest = 0, act = null, began = 0, span = 0, from = 0, to = 0, last = performance.now(), partying = stage.party;
      const play = function (name, ms) {
        act = name;
        began = performance.now();
        span = ms;
        stage.only = has(name) ? name : null;
        stage.since = began;
      };
      const next = function () {
        const roll = Math.random();
        if (stage.party && has('dance')) {
          if (act !== 'dance') return play('dance', 4000);
          began = performance.now();
          return;
        }
        if (act !== 'idle') return play('idle', 1800 + Math.random() * 2200);
        if (roll < 0.4 && has('walk')) {
          from = angle;
          to = angle + (Math.random() < 0.5 ? -1 : 1) * (0.7 + Math.random() * 1.4);
          return play('walk', Math.abs(to - from) * ring / pace * 1000);
        }
        if (roll < 0.65 && has('sit')) return play('sit', 4000 + Math.random() * 3000);
        if (roll < 0.88 && has('happy')) return play('happy', (anims.happy.once ? anims.happy.length : 2.5) * 1000);
        play('idle', 1500 + Math.random() * 2000);
      };
      const tick = function (now) {
        if (!stage.roaming) return;
        const dt = Math.min(0.1, (now - last) / 1000), k = span ? Math.min(1, (now - began) / span) : 1;
        last = now;
        let want = rest;
        if (act === 'walk') {
          const dir = to > from ? 1 : -1;
          angle = from + (to - from) * k;
          want = Math.atan2(Math.cos(angle) * dir, -Math.sin(angle) * dir);
          rest = Math.atan2(Math.sin(angle), Math.cos(angle)) + (Math.random() - 0.5) * 1.2;
        }
        let turn = want - yaw;
        turn = Math.atan2(Math.sin(turn), Math.cos(turn));
        yaw += turn * Math.min(1, dt * 6);
        const cos = Math.cos(yaw), sin = Math.sin(yaw), mx = (calm[0][0] + calm[0][1]) / 2, mz = (calm[2][0] + calm[2][1]) / 2;
        meshes.forEach(function (m) {
          m.position.set(ring * Math.sin(angle) - (mx * cos + mz * sin), 0, ring * Math.cos(angle) - (-mx * sin + mz * cos));
          m.rotation.y = yaw;
        });
        stage.act = act;
        if (k >= 1 || stage.party !== partying && act !== 'walk') {
          partying = stage.party;
          next();
        }
        requestAnimationFrame(tick);
      };
      yaw = rest = -Math.PI / 2;
      next();
      requestAnimationFrame(tick);
    };
    stage.party = false;
    stage.dance = function (on) {
      stage.party = !!on && !!anims.dance;
    };
    stage.free = function () {
      stage.roaming = false;
    };
    stage.show = function (name) {
      stage.only = name && anims[name] ? name : null;
      stage.since = performance.now();
      settle();
    };
    settle();
    return stage;
  }

  function link(bundle) {
    bundle.pieces.forEach(function (p) {
      const lead = p.rig === undefined ? null : bundle.pieces[p.rig];
      if (!lead) return;
      p.bones = lead.bones;
      p.anims = lead.anims;
    });
    return bundle;
  }

  const LIMBS = { head: [24, 32, 32, 0, 0.5], hip: [12, 24, 0, 16, 0.25], waist: [12, 24, 0, 16, 0.25], chest: [12, 24, 0, 16, 0.25], right_arm: [12, 24, 0, 16, 0.25], left_arm: [12, 24, 16, 0, 0.25], right_leg: [0, 12, 0, 16, 0.25], left_leg: [0, 12, -16, 0, 0.25] };
  const THIN = { 0: [0, 4], 4: [4, 3], 8: [7, 4], 12: [11, 3] };

  function dressed(piece, body, slim) {
    const limbOf = {}, cubes = [];
    Object.keys(body).forEach(function (n) { limbOf[body[n]] = n.replace('fore', ''); });
    piece.cubes.forEach(function (source) {
      const name = limbOf[source[0]], limb = LIMBS[name], c = source.slice();
      if (!limb) return;
      if (slim && /_arm$/.test(name)) {
        const right = name === 'right_arm', origin = right ? 40 : 32;
        if (right) c[6] = c[3] + 3;
        else c[3] = c[6] - 3;
        for (let k = 15, i = 0; i < 6; i++, k += 4) {
          const a = c[k] * 64 - origin, b = c[k + 2] * 64 - origin, lane = Math.min(a, b), thin = i === 5 && lane === 8 ? [7, 3] : THIN[lane];
          if (!thin) continue;
          c[k] = (origin + thin[0] + (a > b ? thin[1] : 0)) / 64;
          c[k + 2] = (origin + thin[0] + (a > b ? 0 : thin[1])) / 64;
        }
      }
      cubes.push(c);
      const o = c.slice(), low = c[4] === limb[0], high = c[7] === limb[1];
      o[2] = 15 | (high ? 16 : 0) | (low ? 32 : 0) | c[2] & ~63;
      [3, 5].forEach(function (a) { o[a] -= limb[4]; o[a + 3] += limb[4]; });
      if (low) o[4] -= limb[4];
      if (high) o[7] += limb[4];
      const shown = [];
      for (let k = 15, i = 0; i < 6; i++, k += 4) if (o[2] & 1 << i) shown.push(o[k] + limb[2] / 64, o[k + 1] + limb[3] / 64, o[k + 2] + limb[2] / 64, o[k + 3] + limb[3] / 64);
      cubes.push(o.slice(0, 15).concat(shown));
    });
    return Object.assign({}, piece, { cubes: cubes });
  }

  function emoteStage(viewer, parts) {
    const own = parts.filter(function (p) { return p.piece.part === 'emote'; });
    if (!own.length) return null;
    const anims = own[0].piece.anims, names = ['dance', 'walk', 'start', 'end'].filter(function (n) { return anims[n]; }), skin = viewer.playerObject.skin, box = bounds(own, names.slice(0, anims.walk ? 2 : 1), 24);
    const reach = Math.min(24, Math.hypot(Math.max(-box[0][0], box[0][1]), Math.max(-box[2][0], box[2][1]))), high = Math.max(16, box[1][1]), low = Math.min(-16, box[1][0]);
    const stage = { only: null, since: performance.now(), names: names, body: null, zoom: Math.min(0.72, 27 / Math.max(20, reach * 2), 23 / (high - low)) };
    const layers = ['head', 'body', 'rightArm', 'leftArm', 'rightLeg', 'leftLeg'].map(function (n) { return skin[n]; });
    layers.forEach(function (l) { l.innerLayer.visible = l.outerLayer.visible = false; });
    viewer.playerObject.position.y = -(high + low) / 2;
    stage.show = function (name) {
      stage.only = name && anims[name] ? name : null;
      stage.since = performance.now();
    };
    stage.free = function () {
      viewer.playerObject.position.y = 0;
      layers.forEach(function (l) { l.innerLayer.visible = l.outerLayer.visible = true; });
    };
    return stage;
  }

  function cover(pieces, part) {
    let cuff = Infinity, wrap = Infinity, sunk = Infinity;
    pieces.forEach(function (p) {
      if (p.part !== part) return;
      const s = 0.5 * (p.s || 1);
      p.cubes.forEach(function (c) {
        const top = p.yo - c[7] * s;
        if (c[9] || c[10] || c[11] || p.yo - c[4] * s > 12.3) return;
        const sides = [(p.cx - c[3]) * s, (c[6] - p.cx) * s, (8 - c[5]) * s - p.zo, (c[8] - 8) * s + p.zo], near = Math.min.apply(null, sides), far = Math.max.apply(null, sides);
        if (near >= 2.25) cuff = Math.min(cuff, top);
        if (near > 1) wrap = Math.min(wrap, top);
        if (far > 2 && far <= 2.25) sunk = Math.min(sunk, top);
      });
    });
    return wrap === Infinity ? Infinity : Math.min(cuff === Infinity ? wrap : cuff, sunk);
  }

  function tuck(limb, end) {
    const mesh = limb.outerLayer, geometry = mesh.geometry, position = geometry.attributes.position, whole = Float32Array.from(position.array), before = mesh.onBeforeRender;
    let uv = null, version = -1;
    const base = function () {
      let y = mesh.position.y;
      for (let n = mesh.parent; n && n !== limb; n = n.parent) y += n.position.y;
      return y;
    };
    const cut = function () {
      const map = geometry.attributes.uv;
      if (map.version === version) return;
      uv = Float32Array.from(map.array);
      const ys = whole.filter(function (v, i) { return i % 3 === 1; }), low = Math.min.apply(null, ys), high = Math.max.apply(null, ys), at = Math.max(low, Math.min(high, (-end - base()) / mesh.scale.y)), keep = (high - at) / (high - low);
      for (let f = 0; f < 6; f++) {
        const ids = [0, 1, 2, 3].map(function (k) { return f * 4 + k; }), under = ids.filter(function (i) { return whole[i * 3 + 1] === low; });
        under.forEach(function (i) {
          position.array[i * 3 + 1] = at;
          if (under.length === 4) {
            for (let a = 0; a < 3; a++) position.array[i * 3 + a] = a === 1 ? at : whole[under[0] * 3 + a];
            return;
          }
          const over = ids.find(function (k) { return whole[k * 3 + 1] === high && whole[k * 3] === whole[i * 3] && whole[k * 3 + 2] === whole[i * 3 + 2]; });
          for (let a = 0; a < 2; a++) map.array[i * 2 + a] = uv[over * 2 + a] + (uv[i * 2 + a] - uv[over * 2 + a]) * keep;
        });
      }
      position.needsUpdate = map.needsUpdate = true;
      version = map.version;
    };
    cut();
    mesh.onBeforeRender = cut;
    return function () {
      mesh.onBeforeRender = before;
      position.array.set(whole);
      if (geometry.attributes.uv.version === version) geometry.attributes.uv.array.set(uv);
      position.needsUpdate = geometry.attributes.uv.needsUpdate = true;
    };
  }

  function attach(viewer, bundle) {
    link(bundle);
    const names = Object.keys(bundle.textures);
    return Promise.all(names.map(function (n) { return image(bundle.textures[n]); })).then(function (canvases) {
      const cape = viewer.playerObject.cape.cape, Mesh = cape.constructor, Geometry = Object.getPrototypeOf(cape.geometry.constructor), Attribute = cape.geometry.attributes.position.constructor, Material = cape.material.constructor;
      const Texture = textureClass(viewer), textures = {}, strips = {}, made = [], start = performance.now();
      names.forEach(function (n, i) {
        const flipped = bundle.pieces.find(function (p) { return p.tex === n && p.flip; }), roll = flipped ? strips[n] = strip(canvases[i], flipped.flip) : null;
        const t = textures[n] = new Texture(roll ? roll.canvas : canvases[i]);
        t.magFilter = t.minFilter = 1003;
        made.push(t);
      });
      const meshes = [], parts = [];
      let stage = null;
      bundle.pieces.forEach(function (source) {
        const skin = viewer.playerObject.skin, own = !!(source.skin && bundle.body), part = PARTS[source.part], map = textures[source.tex];
        let slim = skin.modelType === 'slim';
        const piece = own ? dressed(source, bundle.body, slim) : source;
        if (!part || !map) return;
        [false, true].forEach(function (light) {
          let data = collect(piece, light);
          if (!data.index.length) return;
          const geometry = new Geometry(), positions = new Attribute(new Float32Array(data.points.length * 3), 3);
          place(piece, data, 0, positions.array, part[1]);
          geometry.setAttribute('position', positions);
          geometry.setAttribute('uv', new Attribute(new Float32Array(data.uvs), 2));
          geometry.setIndex(data.index);
          geometry.computeVertexNormals();
          const material = new Material(Object.assign({ side: 2, transparent: true, alphaTest: 0.1, map: map }, light ? { color: 0, emissive: 0xffffff, emissiveMap: map } : {}));
          const mesh = new Mesh(geometry, material);
          mesh.frustumCulled = false;
          mesh.userData.slot = bundle.slot;
          parts.push({ piece: piece, data: data, offset: part[1] });
          if (piece.anims || piece.flip) mesh.onBeforeRender = function () {
            const only = stage && stage.only, seconds = (performance.now() - (only ? stage.since : start)) / 1000;
            if (only === 'jump' && stage.pose) stage.pose();
            if (piece.flip && strips[piece.tex].show(seconds)) map.needsUpdate = true;
            if (!piece.anims) return;
            if (own && skin.map && material.map !== skin.map) {
              material.map = skin.map;
              material.needsUpdate = true;
            }
            if (own && slim !== (skin.modelType === 'slim')) {
              slim = !slim;
              data = collect(dressed(source, bundle.body, slim), light);
              geometry.attributes.uv.array.set(data.uvs);
              geometry.attributes.uv.needsUpdate = true;
            }
            place(piece, data, seconds, positions.array, part[1], only);
            positions.needsUpdate = true;
            geometry.computeVertexNormals();
          };
          (part[0] ? viewer.playerObject.skin[part[0]] : viewer.playerObject).add(mesh);
          meshes.push(mesh);
          made.push(geometry, material);
        });
      });
      stage = emoteStage(viewer, parts) || petStage(viewer, bundle, parts, meshes);
      if (stage && stage.body === null) {
        const rig = parts.find(function (p) { return p.piece.part === 'emote' && p.piece.bones; }), skinned = parts.find(function (p) { return p.piece.part === 'emote' && p.piece.skin; }) || rig;
        if (rig && bundle.body) {
          const sp = skinned.piece, k = 0.5 * (sp.s || 1);
          stage.body = bundle.body;
          stage.space = [k, sp.xo + sp.cx * k, skinned.offset - sp.yo, -sp.zo + 8 * k];
          stage.bones = function () {
            const only = stage.only;
            return pose(rig.piece, (performance.now() - (only ? stage.since : start)) / 1000, only);
          };
        }
      }
      const undo = ['right_arm', 'left_arm', 'right_leg', 'left_leg'].map(function (part) {
        const end = cover(bundle.pieces, part);
        return end === Infinity ? null : tuck(viewer.playerObject.skin[PARTS[part][0]], end);
      }).filter(Boolean);
      return { stage: stage, dispose: function () {
        if (stage) stage.show(null);
        if (stage && stage.free) stage.free();
        undo.forEach(function (f) { f(); });
        meshes.forEach(function (m) { if (m.parent) m.parent.remove(m); });
        made.forEach(function (m) { m.dispose(); });
      } };
    });
  }

  const CARRY = { head: 'head', body: 'chest', rightArm: 'right_forearm', leftArm: 'left_forearm', rightLeg: 'right_foreleg', leftLeg: 'left_foreleg' };

  function carry(viewer, stage) {
    if (!stage || !stage.bones) return null;
    const player = viewer.playerObject, skin = player.skin, Matrix = player.matrix.constructor, held = [];
    player.updateMatrixWorld(true);
    const away = new Matrix().copy(player.matrixWorld).invert();
    const hold = function (mesh, from, bone) {
      if (bone == null) return;
      const rest = new Matrix().multiplyMatrices(away, from.matrixWorld);
      held.push({ mesh: mesh, bone: bone, rest: rest, back: rest.clone().invert(), local: mesh.matrix.clone(), auto: mesh.matrixAutoUpdate });
      mesh.matrixAutoUpdate = false;
    };
    Object.keys(CARRY).forEach(function (n) {
      const part = skin[n];
      part.children.slice().forEach(function (m) {
        if (m.userData.slot && m.userData.slot !== 'pet' && m.userData.slot !== 'emote') hold(m, part, stage.body[CARRY[n]]);
      });
    });
    ['cape', 'elytra'].forEach(function (n) { if (player[n]) hold(player[n], player, stage.body.chest); });
    const k = stage.space[0], shift = new Matrix().set(-k, 0, 0, stage.space[1], 0, k, 0, stage.space[2], 0, 0, -k, stage.space[3], 0, 0, 0, 1), unshift = shift.clone().invert(), bone = new Matrix(), move = new Matrix();
    return {
      update: function () {
        const bones = stage.bones();
        held.forEach(function (h) {
          const b = bones[h.bone];
          if (!b) return;
          bone.set(b[0], b[1], b[2], b[3], b[4], b[5], b[6], b[7], b[8], b[9], b[10], b[11], 0, 0, 0, 1);
          move.multiplyMatrices(shift, bone).multiply(unshift);
          h.mesh.matrix.copy(h.back).multiply(move).multiply(h.rest).multiply(h.local);
          h.mesh.matrixWorldNeedsUpdate = true;
        });
      },
      release: function () {
        held.forEach(function (h) {
          h.mesh.matrix.copy(h.local);
          h.mesh.matrixAutoUpdate = h.auto;
          h.mesh.matrixWorldNeedsUpdate = true;
        });
      }
    };
  }

  window.Cosmetic3D = {
    attach: attach,
    carry: carry,
    link: link,
    collect: collect,
    dressed: dressed,
    place: place,
    image: image,
    span: span,
    load: function (viewer, url) {
      return fetch(url, { cache: 'force-cache' }).then(function (r) {
        if (!r.ok) throw new Error('http_' + r.status);
        return r.json();
      }).then(function (bundle) { return attach(viewer, bundle); });
    },
    view: function (slot) { return VIEW[slot] || VIEW.hat; }
  };
})();
