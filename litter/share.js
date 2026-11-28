// Share a walk as a picture (S6-P5, |Q645 (a), |Q646 (a)): its map, with the
// walk's squares in their Litter Index colours and its GPX track; the date,
// pounds, miles and Litter Index; your handle with your level as a badge; and
// HABO's name. On a phone, the phone's share sheet (Facebook among its
// choices); where there isn't one, Download picture. Achievements will share
// the same way (S6-P6).
window.LitterShare = (function () {
  'use strict';
  var G = window.LitterGeo;
  var W = 1080, H = 1350, TILE = 256;
  var TILES = 'https://tile.openstreetmap.org/';

  // Can this browser hand a picture to the phone's share sheet?
  function canShare() {
    try {
      var f = new File([new Blob(['x'], { type: 'image/png' })], 'x.png', { type: 'image/png' });
      return !!(navigator.share && navigator.canShare && navigator.canShare({ files: [f] }));
    } catch (e) { return false; }
  }
  function label() { return canShare() ? 'Share' : 'Download picture'; }

  // Web Mercator pixels at zoom z.
  function px(lat, lon, z) {
    var s = TILE * Math.pow(2, z), r = lat * Math.PI / 180;
    return { x: (lon + 180) / 360 * s, y: (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * s };
  }

  // What the walk covers: its track's points and its squares' corners.
  function extent(walk) {
    var pts = [];
    (walk.track || []).forEach(function (p) { pts.push([p[0], p[1]]); });
    (walk.stretches || []).forEach(function (s) { (s.cells || []).forEach(function (c) { var b = G.cellBounds(c); pts.push(b[0], b[1]); }); });
    if (!pts.length) return null;
    var lat = pts.map(function (p) { return p[0]; }), lon = pts.map(function (p) { return p[1]; });
    return { s: Math.min.apply(null, lat), n: Math.max.apply(null, lat), w: Math.min.apply(null, lon), e: Math.max.apply(null, lon) };
  }

  function loadTile(z, x, y) {
    return new Promise(function (resolve) {
      var n = Math.pow(2, z), img = new Image(), done = false;
      img.crossOrigin = 'anonymous';
      var end = function (ok) { if (done) return; done = true; resolve(ok ? img : null); };
      img.onload = function () { end(true); };
      img.onerror = function () { end(false); };
      setTimeout(function () { end(false); }, 8000);
      img.src = TILES + z + '/' + ((x % n) + n) % n + '/' + y + '.png';
    });
  }

  // The map part: OpenStreetMap's tiles, the walk's squares, and its track.
  // How tall the map is: the whole picture less what the words under it need,
  // so a layout with fewer parts gives the map the room (S6-P5, |C936).
  // Everything on: 880 of 1350, as before; nothing under it: all of it.
  function mapHeight(look, walk) {
    var lines = (look.numbers ? 74 : 0) + (look.index && headline(walk, look) != null ? 64 : 0) + (look.when ? 70 : 0) + (look.who ? 60 : 0) + extrasHeight(extrasLines(walk, look).length) + (look.name ? 90 : 0);
    return lines ? H - 112 - lines : H;
  }
  function drawMap(ctx, walk, L) {
    var look = L || current, MAP_H = mapHeight(look, walk);
    ctx.fillStyle = '#e5e7eb';
    ctx.fillRect(0, 0, W, MAP_H);
    var b = extent(walk);
    if (!b) return Promise.resolve(false);
    // The closest zoom that fits the walk, up to OpenStreetMap's 19; a short
    // walk is then enlarged, up to 4 times, so it fills the picture.
    var pad = 0.18, z = 19, a, c;
    for (; z > 3; z--) {
      a = px(b.n, b.w, z); c = px(b.s, b.e, z);
      if ((c.x - a.x) * (1 + 2 * pad) <= W && (c.y - a.y) * (1 + 2 * pad) <= MAP_H) break;
    }
    a = px(b.n, b.w, z); c = px(b.s, b.e, z);
    var k = z === 19 ? Math.max(1, Math.min(4, W / Math.max(1, (c.x - a.x) * (1 + 2 * pad)), MAP_H / Math.max(1, (c.y - a.y) * (1 + 2 * pad)))) : 1;
    var T = TILE * k;
    var ox = (a.x + c.x) / 2 * k - W / 2, oy = (a.y + c.y) / 2 * k - MAP_H / 2;
    var at = function (lat, lon) { var p = px(lat, lon, z); return { x: p.x * k - ox, y: p.y * k - oy }; };
    var jobs = [];
    for (var tx = Math.floor(ox / T); tx * T < ox + W; tx++) {
      for (var ty = Math.floor(oy / T); ty * T < oy + MAP_H; ty++) {
        (function (tx, ty) {
          jobs.push(loadTile(z, tx, ty).then(function (img) { return { img: img, x: tx * T - ox, y: ty * T - oy }; }));
        })(tx, ty);
      }
    }
    return Promise.all(jobs).then(function (tiles) {
      ctx.save();
      ctx.beginPath(); ctx.rect(0, 0, W, MAP_H); ctx.clip();
      var drawn = 0;
      tiles.forEach(function (t) { if (t.img) { ctx.drawImage(t.img, t.x, t.y, T + 0.5, T + 0.5); drawn++; } });
      // In rate mode (|M1048), each segment the walk collected, in its
      // accumulation rate's colour; else each weighing's squares, in its Litter Index colour.
      if (rateMode(look)) (walk.segRates || []).forEach(function (g) {
        // A segment with no rate yet, grey (S6-P5, |M1069 item 2).
        ctx.fillStyle = g.rate == null ? '#9ca3af' : G.indexColour(Math.min(10, g.rate / (look.rateTop || 5) * 10), walk.colours || ['#2c7bb6', '#f6e8c3', '#8c510a']);
        ctx.globalAlpha = 0.6;
        (g.cells || []).forEach(function (cell) {
          var q = G.cellBounds(cell), p1 = at(q[1][0], q[0][1]), p2 = at(q[0][0], q[1][1]);
          ctx.fillRect(p1.x, p1.y, Math.max(2, p2.x - p1.x), Math.max(2, p2.y - p1.y));
        });
        ctx.globalAlpha = 1;
      });
      if (!rateMode(look)) (walk.stretches || []).forEach(function (s) {
        if (s.discarded || s.index == null) return;
        ctx.fillStyle = G.indexColour(s.index, walk.colours || ['#2c7bb6', '#f6e8c3', '#8c510a']);
        ctx.globalAlpha = 0.6;
        (s.cells || []).forEach(function (cell) {
          var q = G.cellBounds(cell), p1 = at(q[1][0], q[0][1]), p2 = at(q[0][0], q[1][1]);
          ctx.fillRect(p1.x, p1.y, Math.max(2, p2.x - p1.x), Math.max(2, p2.y - p1.y));
        });
        ctx.globalAlpha = 1;
      });
      // The GPX track, where you walked; the paused parts lighter. It can be
      // turned off, so the colours show (|M1048).
      if (look.track !== false) G.trackRuns(walk.track || []).forEach(function (run) {
        ctx.beginPath();
        run.pts.forEach(function (p, i) { var q = at(p[0], p[1]); if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); });
        ctx.lineWidth = 6; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
        ctx.strokeStyle = run.paused ? 'rgba(107,114,128,0.7)' : '#111827';
        ctx.stroke();
      });
      // The skills sent on the walk, as their emoji, with a count (S7-P4 item 9), when chosen at Share.
      if (look.pins && (walk.pins || []).length) walk.pins.forEach(function (p) {
        var q = at(p.lat, p.lon);
        ctx.font = '44px system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(p.pin, q.x, q.y);
        if (p.count) {
          ctx.fillStyle = '#1d4ed8'; ctx.beginPath(); ctx.arc(q.x + 24, q.y - 20, 15, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#fff'; ctx.font = '700 18px system-ui, sans-serif'; ctx.fillText(String(p.count), q.x + 24, q.y - 20);
        }
        ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      });
      ctx.restore();
      // OpenStreetMap's credit, as its tiles ask.
      ctx.font = '600 22px system-ui, sans-serif';
      var credit = '© OpenStreetMap contributors', cw = ctx.measureText(credit).width;
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.fillRect(W - cw - 24, MAP_H - 38, cw + 24, 38);
      ctx.fillStyle = '#374151';
      ctx.fillText(credit, W - cw - 12, MAP_H - 12);
      if (look.scale) drawScale(ctx, walk.colours || ['#2c7bb6', '#f6e8c3', '#8c510a'], MAP_H, look, (walk.segRates || []).some(function (g) { return g.rate == null; }));
      return drawn > 0;
    });
  }

  // The scale (Jeremy, Nov 6: "can we get the scale of the measurement in
  // the image?"; "agree" to the Litter Index, 0 to 10): the map's colours as
  // a bar, in the map's bottom-left corner.
  function drawScale(ctx, colours, MAP_H, look, someGrey) {
    var rate = rateMode(look || current), top = (look || current).rateTop || 5, grey = rate && someGrey;
    var x = 24, w = 420, h = grey ? 140 : 104, y = MAP_H - h - 20, bx = x + 20, bw = w - 40, by = y + 44, bh = 22;
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    roundRect(ctx, x, y, w, h, 14); ctx.fill();
    ctx.fillStyle = '#111827';
    ctx.font = '700 26px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(rate ? 'Accumulation rate, lb/mi·day⁻¹' : 'Litter Index', bx, y + 32);
    var g = ctx.createLinearGradient(bx, 0, bx + bw, 0);
    for (var i = 0; i <= 10; i++) g.addColorStop(i / 10, G.indexColour(i, colours));
    ctx.fillStyle = g;
    ctx.fillRect(bx, by, bw, bh);
    ctx.strokeStyle = '#374151'; ctx.lineWidth = 1.5; ctx.strokeRect(bx, by, bw, bh);
    ctx.font = '600 22px system-ui, sans-serif';
    ctx.fillStyle = '#374151';
    ctx.fillText(rate ? '0' : '0 clean', bx, by + bh + 26);
    ctx.textAlign = 'center'; ctx.fillText(rate ? String(Math.round(top / 2 * 10) / 10) : '5', bx + bw / 2, by + bh + 26);
    ctx.textAlign = 'right'; ctx.fillText(rate ? top + '+' : '10+', bx + bw, by + bh + 26);
    ctx.textAlign = 'left';
    if (grey) {
      ctx.fillStyle = '#9ca3af'; ctx.fillRect(bx, by + bh + 42, 22, 22);
      ctx.fillStyle = '#374151'; ctx.fillText('Grey: no rate yet', bx + 32, by + bh + 61);
    }
  }

  // A walk's Litter Index: its weighings' readings, weighted by their miles.
  function walkIndex(walk) {
    var t = 0, m = 0;
    (walk.stretches || []).forEach(function (s) {
      if (s.discarded || s.index == null) return;
      var mi = (Number(s.streetMi) || 0) + (Number(s.offMi) || 0) || 0.0001;
      t += s.index * mi; m += mi;
    });
    return m ? t / m : null;
  }
  function round(v, d) { var k = Math.pow(10, d); return Math.round(v * k) / k; }
  function rateMode(look) { return look && look.mapShows === 'Accumulation rate'; }
  // The walk's segments' accumulation rate, their average (|M1048).
  function walkRate(walk) {
    var r = (walk.segRates || []).map(function (g) { return g.rate; }).filter(function (v) { return v != null; });
    return r.length ? r.reduce(function (a, b) { return a + b; }, 0) / r.length : null;
  }
  // The number under the map: the walk's Litter Index, or in rate mode its segments' rate.
  function headline(walk, look) { return rateMode(look) ? walkRate(walk) : walkIndex(walk); }
  // What the walk earned, on the same picture when ticked (|M1047, |Q1019, |M1671): its new
  // badges, the level it reached, and the weekly streak, each only while its tick is on.
  function extrasParts(walk, look) {
    var x = walk.extras, on = (look && look.extras) || {}, parts = [];
    if (!x) return parts;
    var shown = function (k) { return on[k] !== false; };
    if (x.level && shown('level')) parts.push('⬆ Level ' + x.level + '!');
    if (shown('badges')) (x.badges || []).forEach(function (b) { parts.push((b.badge || '🏅') + ' ' + b.name); });
    if (x.streak && shown('streak')) parts.push('🔥 ' + x.streak + '-week streak');
    return parts;
  }
  // The gold band's lines: the parts, as many to a line as fit, up to three lines.
  var EXTRA_FONT = '800 34px system-ui, sans-serif', EXTRA_W = W - 160, EXTRA_STEP = 46, measurer = null;
  function extrasLines(walk, look) {
    var parts = extrasParts(walk, look), lines = [], line = '';
    if (!parts.length) return lines;
    measurer = measurer || document.createElement('canvas').getContext('2d');
    measurer.font = EXTRA_FONT;
    parts.forEach(function (p) { var t = line ? line + '  ·  ' + p : p; if (line && measurer.measureText(t).width > EXTRA_W) { lines.push(line); line = p; } else line = t; });
    if (line) lines.push(line);
    return lines.slice(0, 3);
  }
  function extrasHeight(n) { return n ? 70 + (n - 1) * EXTRA_STEP : 0; }
  // What the picture shows, as admins set it in Settings (S6-P5 round 2): a
  // layout, each part on or off on top of it, and the app's name.
  var current = { numbers: true, index: true, scale: true, when: true, who: true, name: true, track: true, mapShows: 'Litter Index', rateTop: 5, appName: 'HABO Litter Collection' };
  function setLook(l) { if (l && typeof l === 'object') current = Object.assign({}, current, l); }
  // "10:02 to 10:19 AM", or "11:50 AM to 12:20 PM".
  function times(a, b) {
    var t = function (ms) { return new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }); };
    if (!b || b <= a) return t(a);
    var s = t(a), e = t(b), am = / (AM|PM)$/;
    return (s.match(am) || [])[1] === (e.match(am) || [])[1] ? s.replace(am, '') + ' to ' + e : s + ' to ' + e;
  }

  // The words under the map.
  function drawWords(ctx, walk, L) {
    var look = L || current, MAP_H = mapHeight(look, walk);
    if (MAP_H >= H) return;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, MAP_H, W, H - MAP_H);
    ctx.fillStyle = '#15803d';
    ctx.fillRect(0, MAP_H, W, 10);
    var x = 60, y = MAP_H + 92;
    ctx.fillStyle = '#111827';
    ctx.font = '800 70px system-ui, sans-serif';
    if (look.numbers) {
      ctx.fillText(round(walk.pounds || 0, 2) + ' lb  ·  ' + round(walk.miles || 0, 2) + ' mi', x, y);
      y += 74;
    }
    var idx = look.index ? headline(walk, look) : null, rate = rateMode(look);
    ctx.font = '700 44px system-ui, sans-serif';
    if (idx != null) {
      ctx.fillStyle = G.indexColour(rate ? Math.min(10, idx / (look.rateTop || 5) * 10) : idx, walk.colours || ['#2c7bb6', '#f6e8c3', '#8c510a']);
      ctx.fillRect(x, y - 36, 40, 40);
      ctx.strokeStyle = '#111827'; ctx.lineWidth = 2; ctx.strokeRect(x, y - 36, 40, 40);
      ctx.fillStyle = '#111827';
      ctx.fillText(rate ? 'Accumulation rate ' + round(idx, 2) + ' lb/mi·day⁻¹' : 'Litter Index ' + idx.toFixed(1), x + 58, y);
      y += 64;
    }
    ctx.font = '500 38px system-ui, sans-serif';
    ctx.fillStyle = '#374151';
    var day = new Date(walk.started || Date.now()).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
    // And its time, start to end (Jeremy, Nov 6: "the time should be on there too"; "agree").
    if (look.when) {
      ctx.fillText(day + (walk.started ? '  ·  ' + times(walk.started, walk.ended) : ''), x, y);
      y += 70;
    }
    // Your handle, with your level as a badge.
    ctx.font = '800 46px system-ui, sans-serif';
    ctx.fillStyle = '#111827';
    var who = look.who ? walk.handle || '' : '';
    if (who) ctx.fillText(who, x, y);
    if (look.who && walk.level != null) {
      var hw = ctx.measureText(who).width, badge = 'Level ' + walk.level;
      ctx.font = '800 32px system-ui, sans-serif';
      var bw = ctx.measureText(badge).width + 36, bx = x + hw + 22, by = y - 38;
      ctx.fillStyle = '#fef3c7'; ctx.strokeStyle = '#b45309'; ctx.lineWidth = 3;
      roundRect(ctx, bx, by, bw, 48, 24); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#78350f';
      ctx.fillText(badge, bx + 18, by + 35);
    }
    if (look.who) y += 60;
    // What the walk earned, as ticked (|M1047, |M1671): on a gold band, a line or more; none ticked, no band.
    var extra = extrasLines(walk, look);
    if (extra.length) {
      ctx.font = EXTRA_FONT;
      var ew = Math.min(W - 2 * x, Math.max.apply(null, extra.map(function (t) { return ctx.measureText(t).width; })) + 40), eh = 54 + (extra.length - 1) * EXTRA_STEP;
      ctx.fillStyle = '#fef3c7'; ctx.strokeStyle = '#b45309'; ctx.lineWidth = 3;
      roundRect(ctx, x, y - 40, ew, eh, 27); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#78350f';
      ctx.save(); ctx.beginPath(); ctx.rect(x, y - 40, ew - 12, eh); ctx.clip();
      extra.forEach(function (t, i) { ctx.fillText(t, x + 20, y - 2 + i * EXTRA_STEP); });
      ctx.restore();
      y += extrasHeight(extra.length);
    }
    // The app's name, from Settings (S6-P5 round 2, |Q687 (a)).
    if (look.name) {
      ctx.font = '800 36px system-ui, sans-serif';
      ctx.fillStyle = '#15803d';
      ctx.fillText('🌱 ' + look.appName, x, H - 50);
    }
  }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  // The picture, as a PNG blob.
  // The picture drawn on a canvas, with a look of its own when given (the
  // Settings preview, |C914), else the one set.
  function drawOn(canvas, walk, L) {
    canvas.width = W; canvas.height = H;
    var ctx = canvas.getContext('2d');
    return drawMap(ctx, walk, L).then(function () { drawWords(ctx, walk, L); return canvas; });
  }
  function picture(walk) {
    var canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    var ctx = canvas.getContext('2d');
    // The player's choices at Share, on top of Settings' (S6-P5, |Q728 (b)).
    var L = walk.look ? Object.assign({}, current, walk.look) : undefined;
    return drawMap(ctx, walk, L).then(function () {
      drawWords(ctx, walk, L);
      return new Promise(function (resolve, reject) {
        try { canvas.toBlob(function (b) { if (b) resolve(b); else reject(new Error('The picture couldn\'t be made.')); }, 'image/png'); }
        catch (e) { reject(new Error('The picture couldn\'t be made.')); }
      });
    });
  }

  function ymdOf(ms) { var d = new Date(ms || Date.now()); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }

  // A picture handed to the phone's share sheet, or downloaded.
  function deliver(blob, name, title, text) {
    var file = new File([blob], name, { type: 'image/png' });
    if (canShare()) {
      return navigator.share({ files: [file], title: title, text: text })
        .then(function () { return 'shared'; }, function (e) { if (e && e.name === 'AbortError') return 'cancelled'; throw e; });
    }
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
    return Promise.resolve('downloaded');
  }
  function toBlob(canvas) {
    return new Promise(function (resolve, reject) {
      try { canvas.toBlob(function (b) { if (b) resolve(b); else reject(new Error('The picture couldn\'t be made.')); }, 'image/png'); }
      catch (e) { reject(new Error('The picture couldn\'t be made.')); }
    });
  }

  // Makes the picture, then shares it or downloads it. `walk`: { started,
  // pounds, miles, track, stretches, handle, level, colours }.
  // Before the picture (S6-P5, |Q728 (b), |M1069): the track on or off, and
  // what the map shows, starting from Settings, Sharing. Accumulation rate
  // only when the walk collected a segment with a rate. Resolves with the
  // choices, or null for Cancel.
  function ask(walk) {
    return new Promise(function (resolve) {
      var hasRate = (walk.segRates || []).some(function (g) { return g.rate != null; });
      var mk = function (tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
      var scrim = mk('div', 'lt-scrim'); scrim.id = 'sh-opts'; scrim.setAttribute('role', 'dialog'); scrim.setAttribute('aria-modal', 'true');
      var box = mk('div', 'lt-scrim-box'); scrim.appendChild(box);
      box.appendChild(mk('p', 'lt-scrim-title', 'Share your walk'));
      var tl = mk('label', 'choice-row'), tc = mk('input'); tc.type = 'checkbox'; tc.id = 'sh-track'; tc.checked = current.track !== false;
      tl.appendChild(tc); tl.appendChild(document.createTextNode(' Show the track')); box.appendChild(tl);
      box.appendChild(mk('p', 'lt-label', 'The map shows'));
      var radio = function (v) { var l = mk('label', 'choice-row'), r = mk('input'); r.type = 'radio'; r.name = 'sh-shows'; r.value = v; r.id = 'sh-shows-' + (v === 'Litter Index' ? 'index' : 'rate'); l.appendChild(r); l.appendChild(document.createTextNode(' ' + v)); box.appendChild(l); return r; };
      var ri = radio('Litter Index'), rr = radio('Accumulation rate');
      rr.disabled = !hasRate;
      (current.mapShows === 'Accumulation rate' && hasRate ? rr : ri).checked = true;
      if (!hasRate) box.appendChild(mk('p', 'muted small', 'None of this walk\'s segments has an accumulation rate yet, so the map shows the Litter Index.'));
      // The skills you sent on this walk, as their pins (S7-P4 item 9, |Q734's addendum): only when you choose them.
      var pc = null;
      if ((walk.pins || []).length) {
        var pl = mk('label', 'choice-row'); pc = mk('input'); pc.type = 'checkbox'; pc.id = 'sh-pins'; pc.checked = false;
        pl.appendChild(pc); pl.appendChild(document.createTextNode(' Show the skills you sent (' + walk.pins.length + ')')); box.appendChild(pl);
      }
      // What the walk earned, a tick each, ticked to start (|Q1019, |M1671): the picture's gold band has what's ticked.
      var ex = walk.extras || {}, xt = {};
      var tick = function (key, words) {
        var l = mk('label', 'choice-row'), cb = mk('input'); cb.type = 'checkbox'; cb.id = 'sh-x-' + key; cb.checked = true;
        l.appendChild(cb); l.appendChild(document.createTextNode(' ' + words)); box.appendChild(l); xt[key] = cb;
      };
      if ((ex.badges || []).length || ex.level || ex.streak) box.appendChild(mk('p', 'lt-label', 'On the picture too'));
      if ((ex.badges || []).length) tick('badges', 'Its new badges (' + ex.badges.length + ')');
      if (ex.level) tick('level', 'Level ' + ex.level + ' reached');
      if (ex.streak) tick('streak', 'Your weekly streak: ' + ex.streak + (ex.streak === 1 ? ' week' : ' weeks'));
      var go = mk('button', 'btn btn-primary', 'Share'); go.type = 'button'; go.id = 'sh-go';
      var no = mk('button', 'link-btn', 'Cancel'); no.type = 'button'; no.id = 'sh-cancel';
      box.appendChild(go); var c = mk('div', 'center'); c.appendChild(no); box.appendChild(c);
      var done = function (v) { scrim.remove(); resolve(v); };
      go.addEventListener('click', function () {
        var on = function (k) { return !!(xt[k] && xt[k].checked); };
        done({ track: tc.checked, mapShows: rr.checked && hasRate ? 'Accumulation rate' : 'Litter Index', pins: !!(pc && pc.checked), extras: { badges: on('badges'), level: on('level'), streak: on('streak') } });
      });
      no.addEventListener('click', function () { done(null); });
      document.body.appendChild(scrim);
    });
  }
  function walkPicture(walk) {
    if (!walk.look) return ask(walk).then(function (look) {
      if (!look) return 'cancelled';
      return walkPicture(Object.assign({}, walk, { look: look }));
    });
    return picture(walk).then(function (blob) {
      return deliver(blob, 'habo-litter-walk-' + ymdOf(walk.started) + '.png', 'My HABO litter walk', round(walk.pounds || 0, 2) + ' lb of litter collected with HABO.');
    });
  }

  // A badge or a streak (S6-P6, |Q647's addendum, |Q648): `b`: { badge (an
  // emoji), title, line, handle, level, when }. Several at once, from the main
  // page's card's one Share (|Q1025 (a)): `b.items`, each { badge, title, line },
  // a row each under "New on HABO".
  var EMOJI_FONT = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
  function badgePicture(b) {
    var items = b.items && b.items.length ? b.items : [b];
    var canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    var ctx = canvas.getContext('2d');
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#ecfdf5'); g.addColorStop(1, '#fef3c7');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#15803d';
    ctx.fillRect(0, 0, W, 14);
    ctx.textAlign = 'center';
    var y;
    if (items.length === 1) {
      var one = items[0];
      // The badge, in a ring.
      ctx.beginPath(); ctx.arc(W / 2, 400, 230, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff'; ctx.fill();
      ctx.lineWidth = 14; ctx.strokeStyle = '#b45309'; ctx.stroke();
      ctx.font = '240px ' + EMOJI_FONT;
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#111827';
      ctx.fillText(one.badge || '🏅', W / 2, 410);
      ctx.textBaseline = 'alphabetic';
      ctx.font = '800 76px system-ui, sans-serif';
      wrap(ctx, one.title || '', W / 2, 760, W - 120, 86);
      ctx.font = '500 42px system-ui, sans-serif';
      ctx.fillStyle = '#374151';
      y = wrap(ctx, one.line || '', W / 2, 900, W - 160, 54);
    } else {
      // A row each: its emoji in a ring, its title and its line (two lines where there's room); as many as
      // fit. The whole block sits in the middle of the space above your handle, so few rows leave no gap.
      var shown = items.slice(0, 5), step = Math.min(220, Math.floor(820 / shown.length)), r = Math.min(70, step / 2 - 12), two = step >= 200;
      var top = 40 + Math.max(0, (H - 260 - (120 + step * shown.length + 70)) / 2);
      ctx.font = '800 72px system-ui, sans-serif';
      ctx.fillStyle = '#111827';
      ctx.fillText('New on HABO', W / 2, top + 80);
      shown.forEach(function (it, i) {
        var cy = top + 120 + step * i + step / 2;
        ctx.beginPath(); ctx.arc(150, cy, r, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff'; ctx.fill();
        ctx.lineWidth = 8; ctx.strokeStyle = '#b45309'; ctx.stroke();
        ctx.font = Math.round(r * 1.1) + 'px ' + EMOJI_FONT;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#111827';
        ctx.fillText(it.badge || '🏅', 150, cy + 4);
        ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
        ctx.font = '800 52px system-ui, sans-serif';
        ctx.fillText(fit(ctx, it.title || '', W - 330), 260, cy - (two ? 20 : 4));
        ctx.font = '500 34px system-ui, sans-serif'; ctx.fillStyle = '#374151';
        lines(ctx, it.line || '', W - 330, two ? 2 : 1).forEach(function (l, k) { ctx.fillText(l, 260, cy + (two ? 28 : 44) + k * 42); });
      });
      ctx.textAlign = 'center';
      y = top + 120 + step * shown.length + 10;
      ctx.fillStyle = '#374151';
    }
    ctx.font = '500 36px system-ui, sans-serif';
    ctx.fillText(new Date(b.when || items[0].when || Date.now()).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }), W / 2, y + 30);
    // Your handle, with your level.
    ctx.font = '800 46px system-ui, sans-serif';
    ctx.fillStyle = '#111827';
    ctx.fillText((b.handle || '') + (b.level != null ? '  ·  Level ' + b.level : ''), W / 2, H - 150);
    ctx.font = '800 36px system-ui, sans-serif';
    ctx.fillStyle = '#15803d';
    ctx.fillText('🌱 ' + current.appName, W / 2, H - 70);
    var many = items.length > 1, title = many ? 'New on HABO' : items[0].title || '';
    var name = 'habo-litter-' + String(title || 'badge').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + ymdOf(b.when || items[0].when) + '.png';
    var says = many ? items.map(function (it) { return it.title; }).join(', ') + '. With HABO.' : title + ': ' + (items[0].line || '') + ' With HABO.';
    return toBlob(canvas).then(function (blob) { return deliver(blob, name, title || 'My HABO badge', says); });
  }
  // One line cut to a width, with … if it had to be.
  function fit(ctx, text, width) {
    var t = String(text);
    if (ctx.measureText(t).width <= width) return t;
    while (t.length > 1 && ctx.measureText(t + '…').width > width) t = t.slice(0, -1);
    return t.replace(/\s+$/, '') + '…';
  }
  // Words in lines that fit a width, at most `most`; the last cut with … if more is left.
  function lines(ctx, text, width, most) {
    var words = String(text).split(' '), out = [], line = '';
    words.forEach(function (w) { var t = line ? line + ' ' + w : w; if (line && ctx.measureText(t).width > width) { out.push(line); line = w; } else line = t; });
    if (line) out.push(line);
    if (out.length > most) { out = out.slice(0, most); out[most - 1] = fit(ctx, out[most - 1] + ' …', width).replace(/ …$/, '…'); }
    return out;
  }
  // Centred lines, wrapped to a width. Returns the last line's y.
  function wrap(ctx, text, x, y, width, step) {
    var words = String(text).split(' '), line = '', lines = [];
    words.forEach(function (w) { var t = line ? line + ' ' + w : w; if (ctx.measureText(t).width > width && line) { lines.push(line); line = w; } else line = t; });
    if (line) lines.push(line);
    lines.forEach(function (l, i) { ctx.fillText(l, x, y + i * step); });
    return y + (lines.length - 1) * step + step;
  }

  return { walkPicture: walkPicture, badgePicture: badgePicture, label: label, canShare: canShare, setLook: setLook, look: function () { return current; }, drawOn: drawOn };
})();
