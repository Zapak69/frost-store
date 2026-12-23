(function () {
  const SIZE = 160 * (window.devicePixelRatio > 1.2 ? 2 : 1);
  const DRAWN = SIZE * 2;
  const FRAME_MS = 33;
  const LOOK = { hat: [-35, 24, 1], gloves: [-28, 18, 0.75], boots: [-38, 20, 1.35], back: [180, 0, 1], pet: [-38, 20, 1], effect: [-38, 24, 1], emote: [-28, 12, 1] };
  const PIVOT = { pet: [0, 0, 0], effect: [0, 0, 0], emote: [0, 0, 0], head: [0, 0, 0], body: [0, 0, 0], right_arm: [-5, 2, 0], left_arm: [5, 2, 0], right_leg: [-1.9, 12, 0], left_leg: [1.9, 12, 0] };
  const VERTEX = '#version 300 es\nin vec3 pos;in vec2 uv;uniform mat3 view;uniform vec3 fit;out vec3 at;out vec2 tex;void main(){at=view*pos;tex=uv;gl_Position=vec4((at.x-fit.x)*fit.z,(at.y-fit.y)*fit.z,-at.z*0.01,1.0);}';
  const FRAGMENT = '#version 300 es\nprecision highp float;in vec3 at;in vec2 tex;uniform sampler2D map;uniform vec2 roll;uniform float lit;out vec4 color;void main(){vec4 c=texture(map,vec2(tex.x,(roll.x+clamp(tex.y,0.001,0.999))/roll.y));if(c.a<0.1)discard;vec3 n=normalize(cross(dFdx(at),dFdy(at)));color=vec4(c.rgb*(lit>0.5?1.0:0.62+0.38*abs(dot(n,vec3(-0.3479,0.7952,0.497)))),1.0);}';
  const items = new Map(), SKIN = new URL('skin.png', document.currentScript ? document.currentScript.src : location.href).href;
  let stage = null;
  let running = false;
  let last = 0;

  function shader(gl, type, source) {
    const s = gl.createShader(type);
    gl.shaderSource(s, source);
    gl.compileShader(s);
    return s;
  }

  function getStage() {
    if (stage) return stage.gl ? stage : null;
    stage = {};
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = DRAWN;
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, preserveDrawingBuffer: true });
    if (!gl) return null;
    const program = gl.createProgram();
    gl.attachShader(program, shader(gl, gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(program, shader(gl, gl.FRAGMENT_SHADER, FRAGMENT));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
    gl.useProgram(program);
    gl.enable(gl.DEPTH_TEST);
    const names = {};
    ['view', 'fit', 'roll', 'lit'].forEach(function (n) { names[n] = gl.getUniformLocation(program, n); });
    stage = { gl: gl, canvas: canvas, names: names, pos: gl.getAttribLocation(program, 'pos'), uv: gl.getAttribLocation(program, 'uv') };
    canvas.addEventListener('webglcontextlost', function () {
        stage = {};
        items.forEach(function (item, canvasEl) { restore(canvasEl, item); });
    });
    return stage;
  }

  function restore(canvasEl, item) {
    items.delete(canvasEl);
    if (canvasEl.parentNode) canvasEl.parentNode.replaceChild(item.img, canvasEl);
  }

  function viewMatrix(slot) {
    const k = Math.PI / 180, look = LOOK[slot] || LOOK.hat, cy = Math.cos(look[0] * k), sy = Math.sin(look[0] * k), cx = Math.cos(look[1] * k), sx = Math.sin(look[1] * k);
    return [cy, 0, sy, sx * sy, cx, -sx * cy, -cx * sy, sx, cx * cy];
  }

  function frameOf(flip, seconds) {
    if (!flip) return [0, 1];
    const order = flip.order || null, step = Math.floor(seconds * 20 / flip.t) % (order ? order.length : flip.n);
    return [order ? order[step] : step, flip.n];
  }

  let mannequin = null;
  function defaultSkin() {
    return mannequin = mannequin || new Promise(function (resolve, reject) {
      const img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = reject;
      img.src = SKIN;
    });
  }

  function props(parts, length) {
    const steps = 48, seen = [];
    for (let i = 0; i < steps; i++) {
      let size = 0;
      parts.forEach(function (part) {
        if (part.piece.skin) return;
        place(part, length * i / steps, null);
        const p = part.positions;
        for (let k = 0; k < p.length; k += 12) size += Math.hypot(p[k] - p[k + 3], p[k + 1] - p[k + 4], p[k + 2] - p[k + 5]) * Math.hypot(p[k + 3] - p[k + 6], p[k + 4] - p[k + 7], p[k + 5] - p[k + 8]);
      });
      seen.push(size);
    }
    const most = Math.max.apply(null, seen);
    if (most < 1) return null;
    const shown = seen.map(function (s) { return s > most * 0.12; }), first = shown.indexOf(true), final = shown.lastIndexOf(true), full = seen.findIndex(function (s) { return s > most * 0.6; }), cut = (final - first + 1) / steps < 0.6;
    const from = cut ? Math.max(0, length * first / steps - 0.7) : 0, to = cut ? Math.min(length, length * (final + 1) / steps + 0.5) : length;
    return { from: from, time: to - from, lead: length * full / steps - from, cut: cut };
  }

  function build(slot, bundle) {
    const s = getStage();
    if (!s) return Promise.reject(new Error('no_webgl'));
    window.Cosmetic3D.link(bundle);
    const gl = s.gl, names = Object.keys(bundle.textures), spread = (LOOK[slot] || LOOK.hat)[2];
    const worn = slot === 'emote' ? bundle.pieces.filter(function (p) { return p.skin; }).map(function (p) { return p.tex; }) : [];
    return Promise.all(names.map(function (n) {
      const own = function () { return window.Cosmetic3D.image(bundle.textures[n]); };
      return worn.indexOf(n) === -1 ? own() : defaultSkin().catch(own);
    })).then(function (canvases) {
      const textures = {};
      names.forEach(function (n, i) {
        const t = textures[n] = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvases[i]);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      });
      const parts = [];
      bundle.pieces.forEach(function (source) {
        const piece = source.skin && bundle.body ? window.Cosmetic3D.dressed(source, bundle.body, false) : source;
        [false, true].forEach(function (light) {
          const data = window.Cosmetic3D.collect(piece, light);
          if (!data.index.length) return;
          const uv = new Float32Array(data.uvs.map(function (v, i) { return i % 2 ? 1 - v : v; })), pivot = PIVOT[piece.part] || PIVOT.head;
          const part = { piece: piece, data: data, light: light, texture: textures[piece.tex], positions: new Float32Array(data.points.length * 3), count: data.index.length, shift: [pivot[0] * spread, -pivot[1], -pivot[2]], pos: gl.createBuffer(), uv: gl.createBuffer(), index: gl.createBuffer() };
          gl.bindBuffer(gl.ARRAY_BUFFER, part.uv);
          gl.bufferData(gl.ARRAY_BUFFER, uv, gl.STATIC_DRAW);
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, part.index);
          gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(data.index), gl.STATIC_DRAW);
          parts.push(part);
        });
      });
      const model = { parts: parts, view: viewMatrix(slot) }, v = model.view, span = window.Cosmetic3D.span(bundle.pieces[0]), edges = [[], [], [], []];
      const only = bundle.pieces[0].anims && bundle.pieces[0].anims.walk && slot === 'emote' ? 'walk' : null;
      for (let i = 0; i < (only ? 48 : 24); i++) {
        const box = [Infinity, Infinity, -Infinity, -Infinity];
        parts.forEach(function (part) {
          place(part, i < 24 ? span * i / 24 : part.piece.anims.walk.length * (i - 24) / 24, i < 24 ? null : only);
          for (let p = 0; p < part.positions.length; p += 3) {
            const a = part.positions[p], b = part.positions[p + 1], c = part.positions[p + 2], x = v[0] * a + v[1] * b + v[2] * c, y = v[3] * a + v[4] * b + v[5] * c;
            box[0] = Math.min(box[0], x);
            box[1] = Math.min(box[1], y);
            box[2] = Math.max(box[2], x);
            box[3] = Math.max(box[3], y);
          }
        });
        box.forEach(function (n, k) { edges[k].push(n); });
      }
      const mid = edges.map(function (list, k) { return list.sort(function (a, b) { return a - b; })[slot !== 'effect' && slot !== 'emote' ? 12 : k < 2 ? 0 : list.length - 1]; });
      if (slot === 'emote') [0, 2].forEach(function (k) { mid[k] = Math.max(-24, Math.min(24, mid[k])); });
      model.fit = [(mid[0] + mid[2]) / 2, (mid[1] + mid[3]) / 2, 1.72 / Math.max(mid[2] - mid[0], mid[3] - mid[1], 0.001)];
      model.show = slot === 'emote' ? props(parts, span) : null;
      return model;
    });
  }

  function place(part, seconds, only) {
    window.Cosmetic3D.place(part.piece, part.data, seconds, part.positions, 0, only);
    for (let i = 0; i < part.positions.length; i++) part.positions[i] += part.shift[i % 3];
  }

  function draw(canvas, item, seconds) {
    const s = getStage();
    if (!s) return;
    const gl = s.gl, v = item.model.view, show = item.only ? null : item.model.show;
    let fade = 1;
    if (show) {
      const t = (seconds + show.lead) % show.time;
      if (show.cut) fade = Math.min(1, t / 0.18, (show.time - t) / 0.18);
      seconds = show.from + t;
    }
    gl.viewport(0, 0, DRAWN, DRAWN);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix3fv(s.names.view, false, [v[0], v[3], v[6], v[1], v[4], v[7], v[2], v[5], v[8]]);
    gl.uniform3f(s.names.fit, item.model.fit[0], item.model.fit[1], item.model.fit[2]);
    item.model.parts.forEach(function (part) {
      const roll = frameOf(part.piece.flip, seconds);
      place(part, seconds, item.only);
      gl.bindTexture(gl.TEXTURE_2D, part.texture);
      gl.uniform2f(s.names.roll, roll[0], roll[1]);
      gl.uniform1f(s.names.lit, part.light ? 1 : 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, part.pos);
      gl.bufferData(gl.ARRAY_BUFFER, part.positions, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(s.pos);
      gl.vertexAttribPointer(s.pos, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, part.uv);
      gl.enableVertexAttribArray(s.uv);
      gl.vertexAttribPointer(s.uv, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, part.index);
      gl.drawElements(gl.TRIANGLES, part.count, gl.UNSIGNED_SHORT, 0);
    });
    item.ctx.clearRect(0, 0, SIZE, SIZE);
    item.ctx.globalAlpha = Math.max(0, fade);
    item.ctx.drawImage(s.canvas, 0, 0, SIZE, SIZE);
  }

  function tick(now) {
    let busy = false;
    items.forEach(function (item, canvas) {
      if (!canvas.isConnected) {
        if (now - item.start > 4000) forget(canvas, item);
        else busy = true;
        return;
      }
      if (!item.seen) return;
      busy = true;
      if (now - last >= FRAME_MS) draw(canvas, item, Math.max(0, now - item.start) / 1000);
    });
    if (now - last >= FRAME_MS) last = now;
    running = busy;
    if (busy) requestAnimationFrame(tick);
  }

  function wake() {
    if (running) return;
    running = true;
    requestAnimationFrame(tick);
  }

  function forget(canvas, item) {
    watcher.unobserve(canvas);
    items.delete(canvas);
    item.seen = false;
  }

  const models = {};
  const watcher = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      const el = entry.target, item = items.get(el);
      if (item) {
        item.seen = entry.isIntersecting;
        if (item.seen) wake();
        return;
      }
      if (!entry.isIntersecting || !el._live) return;
      watcher.unobserve(el);
      start(el);
    });
  }, { rootMargin: '120px' });

  function start(img) {
    const live = img._live;
    img._live = null;
    models[live.url] = models[live.url] || fetch(live.url, { cache: 'force-cache' }).then(function (r) {
      if (!r.ok) throw new Error('http_' + r.status);
      return r.json();
    }).then(function (bundle) { return build(live.slot, bundle); });
    models[live.url].then(function (model) {
      if (!img.parentNode) return;
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = SIZE;
      canvas.className = img.className;
      canvas.setAttribute('aria-hidden', 'true');
      const item = { img: img, model: model, ctx: canvas.getContext('2d'), start: performance.now(), seen: true, only: img._only || null };
      item.ctx.imageSmoothingQuality = 'high';
      items.set(canvas, item);
      draw(canvas, item, 0);
      img.parentNode.replaceChild(canvas, img);
      watcher.observe(canvas);
      wake();
    }).catch(function () {});
  }

  window.CosmeticLive = {
    watch: function (img, slot, url) {
      if (!watcher || !window.Cosmetic3D || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      img._live = { slot: slot, url: url };
      watcher.observe(img);
    },
    pose: function (wrap, only) {
      const el = wrap.querySelector('canvas, img'), item = items.get(el);
      if (item) {
        item.only = only;
        item.start = performance.now();
        wake();
      } else if (el) {
        el._only = only;
      }
    }
  };
})();
