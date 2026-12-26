'use strict';
const $ = (s) => document.querySelector(s),
  $$ = (s) => Array.from(document.querySelectorAll(s));
const esc = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
const icons = {
  search: 'M17 17l4 4 M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0',
  ind: 'M3 3v18h18M6 15l4-5 4 3 6-8',
  grid: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  keys: 'M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2M6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M8 15.5h8',
  full: 'M3 9V4h6m6 0h6v5m0 6v5h-6m-6 0H3v-5',
  pointer: 'M12 2v7m0 6v7M2 12h7m6 0h7M12 12h.01',
  line: 'M6 18 18 6M6 19a2 2 0 1 1-4 0 2 2 0 1 1 4 0M22 5a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  parallel: 'M3 13 18 3M6 21l15-10M5 17l3-2m3-2 3-2m3-2 3-2',
  level: 'M2 12h8m4 0h8m-8 0a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  measure: 'M2 16 16 2l6 6L8 22zM6 12l3 3m1-7 2 2m2-6 3 3',
  undo: 'M3 10c4-6 18-6 18 4q0 5-6 6M3 4v6h6',
  trash: 'M3.5 6h17M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
  center:
    'M12 2v4m0 12v4M2 12h4m12 0h4M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  calendar:
    'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M7.5 3v4m9-4v4M3 10h18M8 14h.2m3.8 0h.2m3.8 0h.2m-8.2 3h.2m3.8 0h.2',
  down: 'M6 9l6 6 6-6',
  first: 'M4 5v14M19 5l-10 7 10 7Z',
  last: 'M20 5v14M5 5l10 7-10 7Z',
  prev: 'M6 5v14M19 5l-10 7 10 7Z',
  next: 'M18 5v14M5 5l10 7-10 7Z',
  play: 'M7 4.7q0-1.6 1.4-.8l12 7.2q1.4.9 0 1.8l-12 7.2Q7 21 7 19.3Z',
  pause: 'M6 5h3v14H6z M15 5h3v14h-3z',
  shuffle: 'M3 6h2c6 0 8 12 14 12h2m-3-3 3 3-3 3M3 18h2q2 0 4-3m6-7q2-2 4-2h2m-3-3 3 3-3 3',
  mark: 'M6 4q0-1 1-1h10q1 0 1 1v17l-6-4-6 4Z',
  x: 'M6 6l12 12M18 6 6 18',
};
function icon(id) {
  return (
    '<svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" fill="' +
    (['play', 'pause', 'prev', 'next'].includes(id) ? 'currentColor' : 'none') +
    '"><path d="' +
    icons[id] +
    '"/></svg>'
  );
}
$$('[data-i]').forEach((el) => {
  el.insertAdjacentHTML('afterbegin', icon(el.dataset.i));
  if (el.title) el.setAttribute('aria-label', el.title);
});
function badge(s) {
  return s === 'BTC'
    ? '<b class="coin btc">₿</b>'
    : s === 'ETH'
      ? '<b class="coin eth"></b>'
      : '<b class="coin">' + esc(s[0]) + '</b>';
}
function read(k, def) {
  try {
    return JSON.parse(localStorage.getItem('replay1.' + k)) ?? def;
  } catch {
    return def;
  }
}
function save(k, x) {
  try {
    localStorage.setItem('replay1.' + k, JSON.stringify(x));
  } catch {}
}
const dialog = $('#dialog'),
  content = $('#content'),
  slider = $('#slider');
const initial = read('session', {}),
  defaultCut = Date.parse('2024-03-04T18:00Z') / 60000;
let symbol = 'BTC',
  period = 15,
  cut = defaultCut,
  range = MARKET.BTC,
  multi = !!initial.multi,
  tool = 'pointer',
  plots = [],
  current = [],
  playing = false,
  timer,
  serial = 0,
  ready = false,
  loading = false;
let paintings = read('draw', {}),
  marks = read('marks', []),
  indicators = read('ind', [
    { kind: 'EMA', args: [20], show: true, color: palette[0], panel: 'main' },
    { kind: 'VOL', args: [], show: true, color: UP, panel: 'sub' },
  ]);
let msgTimer, loadTimer;
function toast(msg, duration = 2500) {
  clearTimeout(msgTimer);
  $('#msg').textContent = msg;
  $('#msg').hidden = false;
  msgTimer = setTimeout(() => ($('#msg').hidden = true), duration);
}
function modal(title, html) {
  pause();
  $('#dialog h2').textContent = title;
  content.innerHTML = html;
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}
$('#close').onclick = () => dialog.close();
dialog.onclick = (e) => {
  if (e.target === dialog) {
    let r = dialog.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
      dialog.close();
  }
};
function setRunning(active) {
  playing = active;
  $('#play').innerHTML = icon(playing ? 'pause' : 'play');
  $('#state').classList.toggle('running', playing);
  $('#state').textContent = playing ? '播放中' : cut >= range.end ? '已到末尾' : '已暂停';
}
function pause() {
  clearTimeout(timer);
  setRunning(false);
}
function seekTo(t) {
  pause();
  return render(symbol, period, t);
}
function step(dir) {
  return render(symbol, period, moveTime(range, cut, period, dir));
}
async function loop() {
  if (!playing) return;
  const t = performance.now();
  await step(1);
  if (playing && cut < range.end)
    timer = setTimeout(loop, Math.max(5, 1000 / parseFloat($('#speed').value) - (performance.now() - t)));
  else pause();
}
async function toggle() {
  if (playing) return pause();
  if (!ready || loading) return;
  if (cut >= range.end) await seekTo(edge(range, period));
  setRunning(true);
  timer = setTimeout(loop, 1000 / parseFloat($('#speed').value));
}
function activate(p) {
  if (p === period) return;
  pause();
  period = p;
  sync();
}
function chooseTool(k) {
  if (tool === 'parallel' && k === 'pointer' && $('#msg').textContent.startsWith('再点一下'))
    $('#msg').hidden = true;
  tool = k;
  $$('[data-tool]').forEach((b) => b.classList.toggle('active', b.dataset.tool === k));
  plots.forEach((g) => {
    g.pos = [];
    g.draw();
  });
}
function plotData() {
  if (current.length !== plots.length || current.some((d, i) => d.p !== plots[i].p)) {
    plots.forEach((g) => g.remove());
    $('#plots').classList.toggle('multi', multi);
    plots = current.map((d) => new Plot(d.p));
  }
  plots.forEach((g, i) => {
    g.update(current[i].series);
    g.wrap.classList.toggle('chosen', period === g.p);
  });
}
let yearKey = '';
function track() {
  const len = range.end - range.first || 1,
    val = (cut - range.first) / len;
  slider.value = Math.round(val * 1000000);
  slider.style.setProperty('--progress', val * 100 + '%');
  const key = symbol + ':' + range.end + ':' + innerWidth;
  if (key === yearKey) return;
  yearKey = key;
  const y0 = +fmt(range.first).slice(0, 4),
    y1 = +fmt(range.end).slice(0, 4),
    btns = [];
  function year(t, txt, left) {
    btns.push('<button style="left:' + left + '%" data-jump="' + t + '">' + txt + '</button>');
  }
  year(range.first, y0, 0);
  const gap = (100 * (innerWidth < 500 ? 42 : 54)) / Math.max(260, slider.offsetWidth);
  let prev = 0;
  for (let y = y0 + 1; y < y1; y++) {
    const time = Date.UTC(y, 0, 1, -8) / 60000,
      x = ((time - range.first) / len) * 100;
    if (x - prev < gap * (prev === 0 ? 1.3 : 1) || x > 100 - gap * 1.3) continue;
    year(time, y, x);
    prev = x;
  }
  if (y0 !== y1) year(Date.UTC(y1, 0, 1, -8) / 60000, y1, 100);
  $('#years').innerHTML = btns.join('');
}
function sync() {
  const extra = $('#extra');
  extra.hidden = !!MARKET[symbol];
  extra.dataset.coin = symbol;
  extra.textContent = symbol;
  $$('[data-coin]').forEach((b) => b.classList.toggle('active', b.dataset.coin === symbol));
  $$('[data-tf]').forEach((b) => b.classList.toggle('active', +b.dataset.tf === period));
  $('#multi').classList.toggle('active', multi);
  plots.forEach((g) => g.wrap.classList.toggle('chosen', period === g.p));
  $('#jump time').textContent = fmt(cut);
  $('#origin').textContent =
    MARKET[symbol] && cut <= MARKET[symbol].end ? 'Binance · 本地数据' : 'Binance · 在线数据';
  $('#dates').textContent = fmt(range.first, true) + ' — ' + fmt(range.end, true);
  $('#first').disabled = $('#back').disabled = cut <= edge(range, period);
  $('#next').disabled = $('#last').disabled = cut === range.end;
  $('#bookmark').classList.toggle(
    'active',
    marks.some((m) => m.t === cut && m.sym === symbol),
  );
  setRunning(playing);
  track();
  save('session', { symbol, period, multi, cut, speed: $('#speed').value });
}
async function render(sym, p, t, layout = multi) {
  const ver = ++serial;
  loading = true;
  clearTimeout(loadTimer);
  loadTimer = setTimeout(() => ($('#loader').hidden = false), 175);
  try {
    const r = await limits(sym);
    if (ver !== serial) return;
    let target =
      t === 'start'
        ? edge(r, p)
        : t === 'end'
          ? r.end
          : t < r.first
            ? Math.min(r.end, edge(r, p) + 100 * p)
            : clamp(t, r.first + 1, r.end);
    for (const [a, b] of r.gaps)
      if (target > a && target <= b) {
        target = Math.min(r.end, b + 1);
        toast('该时段缺少行情，已跳至下一条记录');
      }
    const data = await view(sym, target, layout ? PERIODS : [p]);
    if (ver !== serial) return;
    if (sym !== symbol || p !== period || multi !== layout)
      plots.forEach((g) => {
        g.pos = [];
        g.bars = null;
        g.zoom = 1;
        g.hover = null;
      });
    range = r;
    symbol = sym;
    period = p;
    cut = target;
    multi = layout;
    current = data;
    plotData();
    sync();
    ready = true;
  } catch (err) {
    if (ver === serial) {
      pause();
      track();
      toast(err.message, 5500);
      console.warn(err.message);
      if (!ready && (sym !== 'BTC' || p !== 15)) return render('BTC', 15, defaultCut, false);
    }
  } finally {
    if (ver === serial) {
      clearTimeout(loadTimer);
      $('#loader').hidden = true;
      loading = false;
    }
  }
}
function goCoin(k) {
  pause();
  dialog.close();
  render(k, period, cut);
}
$('#pairs').onclick = (e) => {
  const b = e.target.closest('[data-coin]');
  if (b) goCoin(b.dataset.coin);
};
$('#periods').onclick = (e) => {
  let b = e.target.closest('button');
  if (!b) return;
  pause();
  if (multi) activate(+b.dataset.tf);
  else render(symbol, +b.dataset.tf, cut);
};
$('#multi').onclick = () => {
  pause();
  render(symbol, period, cut, !multi);
};
$('#play').onclick = toggle;
$('#first').onclick = () => seekTo('start');
$('#last').onclick = () => seekTo('end');
$('#back').onclick = () => {
  pause();
  step(-1);
};
$('#next').onclick = () => {
  pause();
  step(1);
};
$('#home').onclick = () => plots.forEach((g) => g.reset());
$('#shuffle').onclick = () => {
  let t = range.first + Math.random() * Math.max(1, range.end - range.first - period * 40);
  seekTo(Math.max(edge(range, period), floorT(t, period)));
};
$('#years').onclick = (e) => {
  if (e.target.dataset.jump) seekTo(+e.target.dataset.jump <= range.first ? 'start' : +e.target.dataset.jump);
};
function at(v) {
  return clamp(
    Math.round((range.first + (range.end - range.first) * v) / period) * period,
    edge(range, period),
    range.end,
  );
}
let slideTimer;
slider.oninput = () => {
  pause();
  let x = +slider.value / 1e6;
  slider.style.setProperty('--progress', x * 100 + '%');
  $('#jump time').textContent = fmt(at(x));
  clearTimeout(slideTimer);
  slideTimer = setTimeout(() => seekTo(at(x)), 130);
};
slider.onchange = () => {
  clearTimeout(slideTimer);
  seekTo(+slider.value === 1000000 ? 'end' : at(+slider.value / 1e6));
  slider.blur();
};
slider.onpointermove = (e) => {
  const b = $('#bubble'),
    r = slider.getBoundingClientRect(),
    x = clamp((e.clientX - r.left) / r.width, 0, 1);
  b.hidden = false;
  b.style.left = clamp(x * r.width, 78, r.width - 78) + 'px';
  b.textContent = fmt(at(x));
};
slider.onpointerleave = () => ($('#bubble').hidden = true);
$('#speed').onchange = () => {
  sync();
  $('#speed').blur();
  if (playing && !loading) {
    clearTimeout(timer);
    timer = setTimeout(loop, 1000 / parseFloat($('#speed').value));
  }
};
$('#tools').onclick = (e) => {
  const b = e.target.closest('[data-tool]');
  if (b) {
    pause();
    chooseTool(b.dataset.tool);
  }
};
$('#undo').onclick = () => {
  const a = paintings[symbol] || [],
    i = a.findLastIndex((d) => d.p === period);
  if (i >= 0) a.splice(i, 1);
  save('draw', paintings);
  chooseTool('pointer');
};
$('#clear').onclick = () => {
  if (!paintings[symbol]?.length) return toast('当前币种还没有画线');
  modal(
    '清除画线',
    '<p>清除 ' +
      esc(symbol) +
      ' 四个周期中的全部画线？</p><button id="confirm" class="primary wide">清除画线</button>',
  );
  $('#confirm').onclick = () => {
    paintings[symbol] = [];
    save('draw', paintings);
    chooseTool('pointer');
    dialog.close();
  };
};
$('#full').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    toast('当前窗口不支持全屏，可用 F11 切换');
  }
};
$('#jump').onclick = () => {
  const dt = (t) => fmt(t).replace(' ', 'T');
  modal(
    '跳转到回放时刻',
    '<form id="go"><input class="wide" type="datetime-local" required id="cal" min="' +
      dt(range.first + 1) +
      '" max="' +
      dt(range.end) +
      '" value="' +
      dt(cut) +
      '"><p>北京时间 UTC+8，显示此时刻之前已走完的分钟。日线从北京时间 08:00 开始。</p><div class="row"><button type="button" id="goFirst">第一根</button><button type="button" id="goEnd">最后一根</button><button type="button" id="update">联网更新</button><div class="spacer"></div><button class="primary">跳转</button></div></form>',
  );
  $('#goFirst').onclick = () => {
    dialog.close();
    seekTo('start');
  };
  $('#goEnd').onclick = () => {
    dialog.close();
    seekTo('end');
  };
  $('#update').onclick = async (e) => {
    const b = e.target,
      s = symbol;
    b.disabled = true;
    b.textContent = '更新中…';
    try {
      await refreshRange(s);
      if (s !== symbol || !b.isConnected || !dialog.open) return;
      dialog.close();
      await seekTo('end');
      if (cut === remoteLimits[s].end) toast('已到最新收盘分钟 · ' + fmt(cut));
    } catch (err) {
      b.disabled = false;
      b.textContent = '重试更新';
      if (!$('#go .err')) $('#go').insertAdjacentHTML('beforeend', '<p class="err"></p>');
      $('#go .err').textContent = err.message;
    }
  };
  $('#go').onsubmit = (e) => {
    e.preventDefault();
    const t = Date.parse($('#cal').value + '+08:00') / 60000;
    dialog.close();
    seekTo(t);
  };
};
const nick = {
  BTC: '比特币 BITCOIN 大饼',
  ETH: '以太坊 ETHEREUM 以太',
  SOL: 'SOLANA 索拉纳',
  BNB: '币安币',
  XRP: '瑞波',
  DOGE: '狗狗币 DOGECOIN',
  LTC: '莱特币',
  ADA: 'CARDANO 艾达',
  BCH: '比特币现金',
  TRX: '波场 TRON',
  DOT: '波卡',
  LINK: 'CHAINLINK',
  AVAX: 'AVALANCHE 雪崩',
  SHIB: '柴犬币',
  SUI: 'SUI',
  PEPE: '佩佩',
};
$('#search').onclick = () => {
  modal(
    '选择币种',
    '<input id="query" class="wide" autocomplete="off" placeholder="搜索币种或交易对，如 SOL、狗狗币" aria-label="搜索币种"><p>BTC、ETH 已内置。其他 USDT 现货交易对需联网读取。</p><div id="results" class="list"></div>',
  );
  const q = $('#query'),
    box = $('#results'),
    list = [...new Set([...Object.keys(nick).filter((s) => COINS.includes(s)), ...COINS])];
  function filter() {
    const s = q.value
      .toUpperCase()
      .replace(/[ \/_-]/g, '')
      .replace(/USDT$/, '');
    const found = list
      .filter((k) => !s || k.toUpperCase().includes(s) || nick[k]?.includes(s))
      .sort((a, b) => Number(b === s) - Number(a === s) || Number(b.startsWith(s)) - Number(a.startsWith(s)));
    box.innerHTML =
      found
        .map(
          (k) =>
            '<button class="item" data-symbol="' +
            esc(k) +
            '">' +
            badge(k) +
            '<strong>' +
            esc(k) +
            '/USDT</strong><small>' +
            (k === symbol ? '当前' : MARKET[k] ? '本地' : '在线') +
            '</small></button>',
        )
        .join('') || '<p>没有匹配的 USDT 现货交易对</p>';
    box.scrollTop = 0;
  }
  q.oninput = filter;
  q.onkeydown = (e) => {
    if (e.key === 'Enter') box.querySelector('button')?.click();
  };
  filter();
  q.focus();
  box.onclick = (e) => {
    const el = e.target.closest('button');
    if (el) goCoin(el.dataset.symbol);
  };
};
$('#bookmark').onclick = () => {
  modal(
    '回放书签',
    '<form id="addmark" class="row"><input id="note" placeholder="备注，如 15 分钟熊旗" maxlength="64" style="flex:1"><button class="primary">收藏当前</button></form><p>' +
      esc(symbol) +
      ' · ' +
      LABEL[period] +
      ' · ' +
      fmt(cut) +
      '</p><div class="list" id="marks"></div>',
  );
  const list = $('#marks');
  list.innerHTML =
    marks
      .map(
        (m, i) =>
          '<div class="item"><button class="link" data-mark="' +
          i +
          '">' +
          esc(m.sym) +
          ' · ' +
          LABEL[m.p] +
          '　' +
          fmt(m.t) +
          '<br>' +
          esc(m.note) +
          '</button><button data-remove="' +
          i +
          '" title="删除">' +
          icon('trash') +
          '</button></div>',
      )
      .join('') || '<p>还没有书签。添加后可以回到同一币种、周期和时刻。</p>';
  $('#addmark').onsubmit = (e) => {
    e.preventDefault();
    marks = marks.filter((m) => m.t !== cut || m.sym !== symbol || m.p !== period);
    marks.unshift({ sym: symbol, t: cut, p: period, note: $('#note').value });
    save('marks', marks);
    sync();
    dialog.close();
    toast('已收藏当前回放时刻');
  };
  list.onclick = (e) => {
    const d = e.target.closest('button')?.dataset;
    if (!d) return;
    if (d.mark != null) {
      const m = marks[+d.mark];
      dialog.close();
      render(m.sym, m.p, m.t);
    } else {
      marks.splice(+d.remove, 1);
      save('marks', marks);
      sync();
      $('#bookmark').click();
    }
  };
};
function indList() {
  modal(
    '图表指标',
    '<div class="row">' +
      Object.keys(presets)
        .map(
          (k) =>
            '<button data-add="' +
            k +
            '">' +
            (k === 'FORMULA' ? '＋ 自定义公式' : k === 'VOL' ? '成交量' : k === 'BOLL' ? 'BOLL 布林带' : k) +
            '</button>',
        )
        .join('') +
      '</div><h3>已添加 · ' +
      indicators.length +
      '</h3><div id="activeInd">' +
      (indicators
        .map(
          (it, i) =>
            '<div class="item"><span style="color:' +
            it.color +
            '">●</span><span class="markname">' +
            esc(titleOf(it)) +
            '</span><small>' +
            (it.panel === 'sub' ? '副图' : '主图') +
            '</small><button data-vis="' +
            i +
            '">' +
            (it.show ? '隐藏' : '显示') +
            '</button>' +
            (it.kind === 'VOL' ? '' : '<button data-edit="' + i + '">编辑</button>') +
            '<button data-del="' +
            i +
            '" title="移除">' +
            icon('trash') +
            '</button></div>',
        )
        .join('') || '<p>点击上方指标将其添加到图表。</p>') +
      '</div>',
  );
  content.querySelectorAll('[data-add]').forEach(
    (el) =>
      (el.onclick = () => {
        const kind = el.dataset.add;
        if (kind === 'VOL') {
          const old = indicators.find((i) => i.kind === 'VOL');
          if (old) old.show = true;
          else indicators.push({ kind, args: [], panel: 'sub', show: true, color: UP });
          commitInd();
          return;
        }
        editor({
          kind,
          args: presets[kind].slice(),
          color: palette[indicators.filter((x) => x.kind !== 'VOL').length % palette.length],
          show: true,
          panel: ['ATR', 'RSI', 'MACD', 'FORMULA'].includes(kind) ? 'sub' : 'main',
        });
      }),
  );
  $('#activeInd').onclick = (e) => {
    let d = e.target.closest('button')?.dataset;
    if (!d) return;
    if (d.edit != null) return editor(indicators[d.edit], +d.edit);
    if (d.del != null) indicators.splice(+d.del, 1);
    else indicators[d.vis].show = !indicators[d.vis].show;
    commitInd();
  };
}
function commitInd() {
  save('ind', indicators);
  plotData();
  indList();
}
function editor(it, index = -1) {
  const k = it.kind,
    custom = k === 'FORMULA',
    labels = k === 'BOLL' ? ['周期', '标准差倍数'] : k === 'MACD' ? ['快线', '慢线', '信号线'] : ['周期'];
  modal(
    (index < 0 ? '添加' : '编辑') + ' · ' + (custom ? '自定义指标' : k),
    '<form id="edit">' +
      (custom
        ? '<input class="wide" id="iname" maxlength="22" required placeholder="指标名称" value="' +
          esc(it.name || '涨跌幅 %') +
          '"><p>公式</p><input class="wide formula" id="formula" required maxlength="250" value="' +
          esc(it.expr || '(C / REF(C, 15) - 1) * 100') +
          '"><p>O、H、L、C、V 分别表示开、高、低、收、成交量。支持四则运算、括号及 MA、EMA、RSI、STD、REF、HHV、LLV、ABS。</p><p>例如 <code>EMA(C, 12) - EMA(C, 26)</code>。REF 只能取过去的值，周期为 1 至 300 的整数。</p>'
        : '<div class="row">' +
          it.args
            .map(
              (v, i) =>
                '<label>' +
                labels[i] +
                '<input type="number" required min="' +
                (k === 'BOLL' && i === 1 ? 0.1 : 1) +
                '" max="300" step="' +
                (k === 'BOLL' && i === 1 ? 0.1 : 1) +
                '" value="' +
                v +
                '"></label>',
            )
            .join('') +
          '</div>') +
      '<div class="row"><label>颜色<input id="color" type="color" value="' +
      it.color +
      '"></label><div class="select"><select id="panel" aria-label="指标位置"><option value="main">主图叠加</option><option value="sub">独立副图</option></select></div></div><p class="err" role="alert"></p><div class="row"><button type="button" id="cancel">返回</button><div class="spacer"></div><button class="primary">应用到图表</button></div></form>',
  );
  $('#panel').value = it.panel;
  $('#cancel').onclick = indList;
  $('#edit').onsubmit = (e) => {
    e.preventDefault();
    try {
      const obj = {
        ...it,
        args: $$('#edit input[type=number]').map((x) => +x.value),
        color: $('#color').value,
        panel: $('#panel').value,
        show: true,
      };
      if (custom) {
        obj.name = $('#iname').value.trim();
        obj.expr = $('#formula').value;
        formula(obj.expr, current[0]?.series || []);
        if (!obj.name) throw Error('请填写指标名称');
      }
      if (k === 'MACD' && obj.args[0] >= obj.args[1]) throw Error('快线周期需要小于慢线周期');
      if (index < 0) indicators.push(obj);
      else indicators[index] = obj;
      save('ind', indicators);
      plotData();
      dialog.close();
    } catch (err) {
      $('#edit .err').textContent = err.message;
    }
  };
}
$('#ind').onclick = indList;
$('#source').onclick = $('#help').onclick = () => {
  modal(
    '回放与数据说明',
    '<p>空格播放或暂停，左右方向键逐根移动。Home 和 End 跳到首尾，G 选择日期，/ 搜索币种，R 复位，1–4 切换周期。1× 每秒一根。</p><p>滚轮缩放，拖动图表平移，拖动右侧价格轴调整比例。四图共用回放时间，点击图表选择推进周期。</p><p>L 画趋势线，C 画平行通道，H 画水平线，M 测距。依次点选端点，通道再点一次确定宽度。Esc 取消，Ctrl+Z 撤销。</p><h3>' +
      esc(symbol) +
      '/USDT · 币安现货</h3><p>' +
      fmt(range.first) +
      ' 至 ' +
      fmt(range.end) +
      '（UTC+8）。时间轴以北京时间显示，交易日按 UTC 划分。回放时刻指已收盘分钟的结束时间，大周期只展示当时可见的数据。</p><p>' +
      (MARKET[symbol]
        ? '已内置至 ' +
          fmt(MARKET[symbol].end) +
          '，共 ' +
          range.counts[0].toLocaleString() +
          ' 根分钟线，源数据存在 ' +
          range.gaps.length +
          ' 处间隔，未补造行情。日期菜单中的「联网更新」可临时查看归档后的新行情。'
        : '其他币种依赖币安公开接口，需保持联网。') +
      ' 书签、画线及指标设置保存在当前浏览器。</p><p><a href="https://github.com/binance/binance-public-data" target="_blank" rel="noreferrer">行情数据来源</a></p>',
  );
};
document.addEventListener('keydown', (e) => {
  if (dialog.open || e.altKey || e.target.matches('input,select,textarea')) return;
  if (e.ctrlKey || e.metaKey) {
    if (e.key.toLowerCase() === 'z') {
      e.preventDefault();
      $('#undo').click();
    }
    return;
  }
  const k = e.key.toLowerCase(),
    map = {
      arrowright: 'next',
      arrowleft: 'back',
      ' ': 'play',
      home: 'first',
      end: 'last',
      g: 'jump',
      '/': 'search',
      r: 'home',
    },
    draw = { l: 'line', c: 'parallel', h: 'level', m: 'measure', escape: 'pointer' };
  if (map[k]) {
    e.preventDefault();
    if (!e.repeat || k !== ' ') $('#' + map[k]).click();
  }
  if (draw[k]) {
    pause();
    chooseTool(draw[k]);
  }
  if ('1234'.includes(k) && k.length === 1) $$('[data-tf]')[+k - 1].click();
});
window.addEventListener('resize', track);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause();
});
if (initial.speed) $('#speed').value = initial.speed;
chooseTool('pointer');
render(
  COINS.includes(initial.symbol) ? initial.symbol : 'BTC',
  PERIODS.includes(initial.period) ? initial.period : 15,
  initial.cut && MARKET[initial.symbol] && initial.cut > MARKET[initial.symbol].end
    ? 'end'
    : initial.cut || defaultCut,
);
