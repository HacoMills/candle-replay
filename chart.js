'use strict';
const UP = '#23c9a2',
  DOWN = '#f26578',
  GRID = '#1d2530',
  FONT = '#8f9eb5',
  MONO = ' "Cascadia Mono",Consolas,monospace';
function niceTick(span) {
  if (!Number.isFinite(span) || span <= 0) return 1;
  const base = 10 ** Math.floor(Math.log10(span));
  return ([1, 2, 2.5, 5, 10].find((x) => x * base >= span) || 10) * base;
}
class Plot {
  constructor(p) {
    this.p = p;
    this.wrap = document.createElement('section');
    this.wrap.className = 'plot';
    this.wrap.innerHTML =
      '<div class="legend"><div class="pairname"></div><div class="ohlc"></div></div><div class="indval"></div><div class="surface"><canvas></canvas></div>';
    $('#plots').append(this.wrap);
    this.canvas = this.wrap.querySelector('canvas');
    this.ctx = this.canvas.getContext('2d');
    this.canvas.setAttribute('aria-label', LABEL[p] + ' 蜡烛图');
    this.hover = null;
    this.pos = [];
    this.offset = 0;
    this.bars = null;
    this.zoom = 1;
    this.wrap.querySelector('.legend').onclick = () => activate(this.p);
    const cv = this.canvas,
      point = (e) => {
        let r = cv.getBoundingClientRect();
        return [e.clientX - r.left, e.clientY - r.top];
      };
    cv.onwheel = (e) => {
      e.preventDefault();
      if (!this.layout) return;
      let [x] = point(e);
      let { w, dx } = this.layout;
      if (x >= w) this.zoom = clamp(this.zoom * Math.exp(-e.deltaY * 0.0015), 0.25, 5);
      else {
        let old = this.bars;
        this.bars = clamp(
          Math.round(old * Math.exp(clamp(e.deltaY * 0.0017, -0.4, 0.4))),
          14,
          Math.min(650, Math.floor(w / 1.7)),
        );
        if (this.offset) this.offset = Math.max(0, this.offset + Math.round((old - this.bars) * (1 - x / w)));
      }
      this.draw();
    };
    cv.ondblclick = () => this.reset();
    cv.onpointerdown = (e) => {
      if (!this.layout) return;
      activate(this.p);
      cv.setPointerCapture(e.pointerId);
      const [x, y] = point(e);
      this.hover = [x, y];
      if (e.button === 2) {
        chooseTool('pointer');
        return;
      }
      if (tool !== 'pointer' && x <= this.layout.w && y <= this.layout.bottom) {
        const pt = this.anchor(x, y);
        if (!pt) return;
        this.pos.push(pt);
        if (this.pos.length === { line: 2, parallel: 3, level: 1, measure: 2 }[tool]) {
          const list = (paintings[symbol] ??= []);
          list.push({ kind: tool, p: this.p, points: this.pos.slice() });
          if (list.length > 150) list.shift();
          save('draw', paintings);
          chooseTool('pointer');
        } else if (tool === 'parallel' && this.pos.length === 2) toast('再点一下，确定通道宽度');
        this.draw();
        return;
      }
      this.drag = { x, y, off: this.offset, scale: this.zoom, axis: x > this.layout.w };
      this.draw();
    };
    cv.oncontextmenu = (e) => e.preventDefault();
    cv.onpointermove = (e) => {
      if (!this.layout) return;
      const [x, y] = point(e);
      this.hover = [x, y];
      const d = this.drag;
      cv.style.cursor = x > this.layout.w ? 'ns-resize' : d ? 'grabbing' : 'crosshair';
      if (d) {
        if (d.axis) this.zoom = clamp(d.scale * Math.exp((d.y - y) * 0.006), 0.25, 5);
        else this.offset = d.off + Math.round((x - d.x) / this.layout.dx);
      }
      if (!this.raf)
        this.raf = requestAnimationFrame(() => {
          this.raf = null;
          this.draw();
        });
    };
    cv.onpointerup = cv.onpointercancel = () => {
      this.drag = null;
    };
    cv.onpointerleave = () => {
      this.hover = null;
      this.draw();
    };
    this.obs = new ResizeObserver(() => this.draw());
    this.obs.observe(cv);
  }
  reset() {
    this.bars = null;
    this.zoom = 1;
    this.offset = 0;
    this.hover = null;
    this.draw();
  }
  remove() {
    this.obs.disconnect();
    this.wrap.remove();
  }
  anchor(x, y) {
    const l = this.layout;
    const i = clamp(Math.round((x - l.x0) / l.dx) + l.start, l.start, l.end - 1);
    if (!this.a[i]) return;
    return { t: this.a[i].t, v: l.max - (y - l.top) / l.unit };
  }
  update(a) {
    this.a = a;
    this.offset = 0;
    this.sym = symbol;
    this.wrap.querySelector('.pairname').innerHTML =
      badge(symbol) +
      '<b>' +
      esc(symbol) +
      '/USDT</b><span class="tf">' +
      LABEL[this.p] +
      '</span><span class="dot">·　Binance 现货</span>';
    this.curves = indicators.filter((it) => it.show).map((it) => ({ ...it, lines: linesOf(it, a) }));
    this.draw();
  }
  draw() {
    if (!this.a) return;
    const a = this.a,
      p = this.p,
      cv = this.canvas,
      c = this.ctx,
      W = cv.clientWidth,
      H = cv.clientHeight,
      ratio = Math.min(3, window.devicePixelRatio || 1);
    if (!W || !H || !cv.isConnected) return;
    if (cv.width !== Math.round(W * ratio) || cv.height !== Math.round(H * ratio)) {
      cv.width = Math.round(W * ratio);
      cv.height = Math.round(H * ratio);
    }
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    c.clearRect(0, 0, W, H);
    const tiny = W < 340,
      narrow = W < 640,
      small = H < 370,
      fs = tiny ? 10 : narrow ? 11 : 12;
    const stroke = (x, y, X, Y, col = GRID, width = 1, dash = []) => {
      c.strokeStyle = col;
      c.lineWidth = width;
      c.setLineDash(dash);
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(X, Y);
      c.stroke();
      c.setLineDash([]);
    };
    const text = (s, x, y, col = FONT, align = 'left', sz = fs) => {
      c.font = sz + 'px' + MONO;
      c.fillStyle = col;
      c.textBaseline = 'middle';
      c.textAlign = align;
      c.fillText(s, x, y);
    };
    const tag = (s, x, y, bg, fg, ww, hh = 22) => {
      c.fillStyle = bg;
      c.beginPath();
      c.roundRect(x, y - hh / 2, ww, hh, 3);
      c.fill();
      text(s, x + ww / 2, y, fg, 'center');
    };
    if (!a.length) {
      this.layout = null;
      text('此时段无数据', W / 2, H / 2, FONT, 'center');
      return;
    }
    const prec = MARKET[this.sym] ? 2 : decimals(a.at(-1).c),
      axis = Math.max(tiny ? 55 : narrow ? 68 : 85, price(a.at(-1).c, prec).length * fs * 0.61 + 13),
      w = W - axis;
    if (w < 25) return;
    const foot = H - (small ? 22 : 29),
      sub = this.curves.filter((it) => it.panel === 'sub'),
      over = this.curves.filter((it) => it.panel === 'main'),
      top = over.length && !tiny ? (small ? 26 : 35) : 10,
      baseH = Math.max(24, foot - top),
      subH = sub.length
        ? Math.min((baseH * 0.46) / sub.length, baseH * (sub[0].kind === 'VOL' ? 0.18 : 0.21))
        : 0,
      bottom = foot - sub.length * subH,
      hh = Math.max(1, bottom - top);
    if (!this.bars) this.bars = clamp(Math.round(w / (tiny ? 6.3 : narrow ? 7.2 : 9.8)), 17, 180);
    this.offset = clamp(this.offset, 0, Math.max(0, a.length - this.bars));
    const dx = w / (this.bars + Math.max(1.5, Math.round(this.bars * 0.055))),
      end = a.length - this.offset,
      start = Math.max(0, end - this.bars),
      x0 = (this.bars - (end - start) + 0.5) * dx;
    const X = (i) => x0 + (i - start) * dx;
    let hi = -Infinity,
      lo = Infinity,
      hiI = start,
      loI = start;
    for (let i = start; i < end; i++) {
      if (a[i].h > hi) {
        hi = a[i].h;
        hiI = i;
      }
      if (a[i].l < lo) {
        lo = a[i].l;
        loI = i;
      }
    }
    for (const it of over)
      for (const line of it.lines)
        for (let i = start; i < end; i++) {
          const v = line.values[i];
          if (Number.isFinite(v)) {
            hi = Math.max(hi, v);
            lo = Math.min(lo, v);
          }
        }
    const mid = (hi + lo) / 2,
      span = (Math.max(hi - lo, Math.abs(mid) * 0.0005, 1e-12) * (small ? 1.17 : 1.21)) / this.zoom,
      max = mid + span / 2,
      min = mid - span / 2,
      unit = hh / span,
      Y = (v) => top + (max - v) * unit;
    this.layout = { w, dx, x0, start, end, top, bottom, unit, max };
    const hover = this.hover,
      idx = hover ? clamp(start + Math.round((hover[0] - x0) / dx), start, end - 1) : end - 1;
    const b = a[idx],
      pct = (b.c / b.o - 1) * 100,
      col = b.c >= b.o ? UP : DOWN;
    this.wrap.querySelector('.ohlc').innerHTML =
      ['开', '高', '低', '收']
        .map(
          (k, i) =>
            '<i>' + k + '<em style="color:' + col + '">' + price([b.o, b.h, b.l, b.c][i], prec) + '</em></i>',
        )
        .join('') +
      '<em class="change" style="color:' +
      col +
      '">' +
      (pct >= 0 ? '+' : '') +
      pct.toFixed(2) +
      '%</em>';
    this.wrap.querySelector('.indval').innerHTML = over
      .flatMap((it) => it.lines)
      .map(
        (line) =>
          '<span style="color:' +
          line.color +
          '">' +
          esc(line.name) +
          '　' +
          price(line.values[idx], prec) +
          '</span>',
      )
      .join('');
    const tick = niceTick(span / Math.max(2, hh / (small ? 42 : 62)));
    for (let j = 0, y = Math.ceil(min / tick) * tick; y <= max && j < 30; j++, y += tick) {
      const py = Math.round(Y(y)) + 0.5;
      stroke(0, py, w, py);
      if (Math.abs(py - Y(a[end - 1].c)) > 18) text(price(y, prec), W - 9, py, FONT, 'right');
    }
    const timeFmt = (t) => {
      let v = fmt(t);
      return p === 1440
        ? v.slice(0, 10)
        : p === 240
          ? v.slice(5, 10)
          : v.endsWith('00:00')
            ? v.slice(5, 10)
            : v.slice(11);
    };
    const stride =
      [1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 60, 72, 96, 120, 160, 240, 360, 480].find(
        (k) => k * dx >= (p === 1440 ? 107 : tiny ? 54 : narrow ? 77 : 94),
      ) || 600;
    let prevX = -1000;
    for (let i = start; i < end; i++) {
      const x = X(i);
      if (Math.floor(a[i].t / p) % stride || x < (p === 1440 ? 39 : 20) || x > w - 17 || x - prevX < 45)
        continue;
      prevX = x;
      stroke(Math.round(x) + 0.5, top - 6, Math.round(x) + 0.5, foot);
      text(timeFmt(a[i].t), x, (foot + H) / 2, FONT, 'center');
    }
    stroke(w + 0.5, 0, w + 0.5, foot, '#27303d');
    stroke(0, foot + 0.5, W, foot + 0.5, '#27303d');
    function clip(yy, hh) {
      c.save();
      c.beginPath();
      c.rect(0, yy, w, hh);
      c.clip();
    }
    function curve(line, fy, opacity = 1) {
      c.globalAlpha = opacity;
      c.strokeStyle = line.color;
      c.lineWidth = small ? 1.1 : 1.45;
      c.beginPath();
      let begun = false;
      for (let i = start; i < end; i++) {
        const v = line.values[i];
        if (!Number.isFinite(v)) {
          begun = false;
          continue;
        }
        if (begun) c.lineTo(X(i), fy(v));
        else c.moveTo(X(i), fy(v));
        begun = true;
      }
      c.stroke();
      c.globalAlpha = 1;
    }
    const bw = Math.max(1, Math.floor(dx * 0.72));
    clip(top - 3, hh + 3);
    for (let i = start; i < end; i++) {
      const b = a[i],
        x = Math.round(X(i)) + 0.5,
        color = b.c >= b.o ? UP : DOWN;
      stroke(x, Y(b.h), x, Y(b.l), color, dx > 13 ? 1.4 : 1);
      c.fillStyle = color;
      const y = Y(Math.max(b.c, b.o));
      c.fillRect(Math.round(x - bw / 2), y, bw, Math.max(1, Math.abs(b.c - b.o) * unit));
    }
    for (const it of over) it.lines.forEach((line, j) => curve(line, Y, j ? 0.68 : 1));
    const px = (pt) => {
      const at = lower(a, pt.t);
      return at === 0 && pt.t < a[0].t ? X(0) + ((pt.t - a[0].t) * dx) / p : X(at);
    };
    const drawPath = (type, pts) => {
      const [u, v, z] = pts;
      if (!u) return;
      const x = px(u),
        y = Y(u.v),
        ink = type === 'measure' ? '#ddba77' : '#74b6ff';
      if (type === 'level') stroke(0, y, w, y, ink, 1.2, [6, 4]);
      if (!v) return;
      const x2 = px(v),
        y2 = Y(v.v);
      if (type === 'measure') {
        c.fillStyle = '#76b0ff22';
        c.fillRect(x, y, x2 - x, y2 - y);
        const label =
          ((v.v / u.v - 1) * 100).toFixed(2) + '% · ' + Math.abs(Math.round((v.t - u.t) / p)) + ' 根';
        tag(
          label,
          clamp((x + x2) / 2 - 63, 0, w - 126),
          clamp((y + y2) / 2, top + 12, bottom - 12),
          '#263649',
          '#f2f6fc',
          126,
        );
      }
      stroke(x, y, x2, y2, ink, 1.6);
      if (z && type === 'parallel') {
        let dy = Y(z.v) - y - ((px(z) - x) * (y2 - y)) / (x2 - x || 1);
        c.fillStyle = '#70a9ff15';
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x2, y2);
        c.lineTo(x2, y2 + dy);
        c.lineTo(x, y + dy);
        c.fill();
        stroke(x, y + dy, x2, y2 + dy, ink, 1.5);
        stroke(x, y + dy / 2, x2, y2 + dy / 2, ink, 1, [5, 5]);
      }
    };
    for (const d of paintings[this.sym] || [])
      if (d.p === p && d.points.every((pt) => pt.t <= a.at(-1).t)) drawPath(d.kind, d.points);
    if (this.pos.length && hover) drawPath(tool, [...this.pos, this.anchor(...hover)]);
    c.restore();
    const last = a[end - 1],
      lc = last.c >= last.o ? UP : DOWN,
      ly = Y(last.c);
    if (ly >= top - 3 && ly <= bottom) {
      stroke(0, ly, w, ly, lc + 'a0', 1, [4, 4]);
      tag(price(last.c, prec), w + 1, ly, lc, '#061819', axis - 1);
    }
    if (!small && !narrow && !hover) {
      for (const [i, v, off] of [
        [hiI, a[hiI].h, -15],
        [loI, a[loI].l, 16],
      ]) {
        const x = X(i),
          y = Y(v),
          dir = x > w - 120 ? -1 : 1;
        if (y + off < top || y + off > bottom) continue;
        stroke(x, y + Math.sign(off) * 4, x + dir * 11, y + off, '#687990');
        text(price(v, prec), x + dir * 16, y + off, '#abb8c9', dir === 1 ? 'left' : 'right');
      }
    }
    sub.forEach((it, j) => {
      const y0 = bottom + j * subH,
        y1 = y0 + subH,
        vol = it.kind === 'VOL',
        lines = it.lines;
      stroke(0, Math.round(y0) + 0.5, W, Math.round(y0) + 0.5, '#27303d');
      let high = it.kind === 'RSI' ? 100 : -Infinity,
        low = it.kind === 'RSI' || lines.some((l) => l.hist) ? 0 : Infinity;
      for (const line of lines)
        for (let i = start; i < end; i++) {
          let v = line.values[i];
          if (Number.isFinite(v)) {
            high = Math.max(v, high);
            low = Math.min(v, low);
          }
        }
      if (!Number.isFinite(high + low)) {
        high = 1;
        low = 0;
      }
      const fy = (v) => y1 - 3 - ((v - low) / (high - low || 1)) * Math.max(1, subH - (subH < 60 ? 12 : 25));
      clip(y0, subH);
      if (low < 0 && high > 0) stroke(0, fy(0), w, fy(0), '#3b4758');
      for (const line of lines) {
        if (!line.hist) {
          curve(line, fy);
          continue;
        }
        for (let i = start; i < end; i++) {
          const v = line.values[i];
          if (!Number.isFinite(v) || v === 0) continue;
          c.fillStyle = ((vol ? a[i].c >= a[i].o : v >= 0) ? UP : DOWN) + (vol ? '80' : 'ab');
          let y = fy(v);
          c.fillRect(Math.round(X(i) - bw / 2), Math.min(y, fy(0)), bw, Math.max(0.7, Math.abs(fy(0) - y)));
        }
      }
      if (subH > 31) {
        let left = 12;
        for (const l of tiny ? lines.slice(0, 1) : lines) {
          const tx =
            l.name +
            ' ' +
            (vol ? compact(l.values[idx]) : price(l.values[idx], it.kind === 'RSI' ? 2 : prec));
          text(tx, left, y0 + 13, vol ? '#a9b6c9' : l.color);
          left += c.measureText(tx).width + 13;
        }
      }
      c.restore();
      if (subH > 28)
        text(vol ? compact(high) : price(high, it.kind === 'RSI' ? 0 : prec), W - 8, y0 + 13, FONT, 'right');
      if (subH > 60 && !vol) text(price(low, it.kind === 'RSI' ? 0 : prec), W - 8, y1 - 12, FONT, 'right');
    });
    if (hover && hover[0] < w && hover[1] < foot) {
      const x = X(idx),
        y = hover[1];
      stroke(x, 0, x, foot, '#8294ab', 1, [4, 4]);
      stroke(0, y, w, y, '#8294ab', 1, [4, 4]);
      if (y < bottom)
        tag(price(max - (y - top) / unit, prec), w + 1, Math.max(11, y), '#354358', '#f3f6fd', axis - 1);
      const tw = Math.min(144, W);
      tag(fmt(b.t), clamp(x - tw / 2, 0, W - tw), (H + foot) / 2, '#354358', '#f3f6fd', tw, small ? 19 : 23);
    }
    if (this.offset) tag('历史视图 · R 复位', Math.max(3, w - 143), top + 14, '#29374a', '#e2e9f4', 136);
  }
}
