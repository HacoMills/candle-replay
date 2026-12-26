'use strict';
// Times are integer UTC minutes. The playhead is an exclusive cutoff.
const PERIODS = [1440, 240, 15, 1],
  LABEL = { 1440: '1D', 240: '4H', 15: '15min', 1: '1min' },
  API_TF = { 1440: '1d', 240: '4h', 15: '15m', 1: '1m' };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)),
  floorT = (t, p) => Math.floor(t / p) * p;
const fmt = (t, dateOnly = false) =>
  new Date((t + 480) * 60000)
    .toISOString()
    .slice(0, dateOnly ? 10 : 16)
    .replace('T', ' ');
const packCache = new Map(),
  pending = new Map(),
  remoteCache = new Map(),
  remoteLimits = {},
  online = 'https://data-api.binance.vision/api/v3/';
const price = (x, d = 2) =>
  x == null || !Number.isFinite(x)
    ? '—'
    : x.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const compact = (x) =>
  !Number.isFinite(x)
    ? '—'
    : Math.abs(x) >= 1e9
      ? (x / 1e9).toFixed(2) + 'B'
      : Math.abs(x) >= 1e6
        ? (x / 1e6).toFixed(2) + 'M'
        : Math.abs(x) >= 1e3
          ? (x / 1e3).toFixed(2) + 'K'
          : x.toFixed(2);
const decimals = (x) =>
  x >= 100 ? 2 : x >= 1 ? 3 : x >= 0.01 ? 5 : x > 0 ? Math.min(12, Math.ceil(-Math.log10(x)) + 4) : 2;
function lower(a, t) {
  let l = 0,
    r = a.length;
  while (l < r) {
    const i = (l + r) >> 1;
    if (a[i].t < t) l = i + 1;
    else r = i;
  }
  return l;
}
function combine(a, t) {
  if (!a.length) return;
  let h = -Infinity,
    l = Infinity,
    v = 0;
  for (const b of a) {
    h = Math.max(h, b.h);
    l = Math.min(l, b.l);
    v += b.v;
  }
  return { t, o: a[0].o, h, l, c: a.at(-1).c, v };
}
function resample(a, p) {
  let out = [],
    i = 0;
  while (i < a.length) {
    let t = floorT(a[i].t, p),
      j = i + 1;
    while (j < a.length && a[j].t < t + p) j++;
    out.push(combine(a.slice(i, j), t));
    i = j;
  }
  return out;
}
async function unpack(n, ps, vs, value) {
  const s = atob(value),
    arr = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) arr[i] = s.charCodeAt(i);
  const stream = new Blob([arr]).stream().pipeThrough(new DecompressionStream('gzip'));
  const b = new Uint8Array(await new Response(stream).arrayBuffer());
  if (b.length !== 28 * n) throw Error('行情数据不完整');
  function cell(k, i) {
    let x = 4 * k * n + i;
    return b[x] | (b[x + n] << 8) | (b[x + n * 2] << 16) | (b[x + n * 3] << 24);
  }
  let prev = 0,
    t = 0,
    out = new Array(n);
  for (let i = 0; i < n; i++) {
    t += cell(0, i);
    let o = prev + cell(1, i),
      c = o + cell(4, i);
    out[i] = {
      t,
      o: o / ps,
      h: (Math.max(o, c) + cell(2, i)) / ps,
      l: (Math.min(o, c) - cell(3, i)) / ps,
      c: c / ps,
      v: (cell(5, i) + 1073741824 * cell(6, i)) / vs,
    };
    prev = c;
  }
  return out;
}
function feed(key, ...args) {
  pending.get(key)?.ok(unpack(...args));
}
function packed(k) {
  if (!packCache.has(k)) {
    const s = document.createElement('script');
    s.src = 'data/' + k + '.js';
    const work = new Promise((ok, fail) => {
      pending.set(k, { ok, fail });
      s.onerror = () => fail(Error('未能读取 ' + k + '，请检查 data 文件夹或网络。'));
      s.onload = () => pending.get(k)?.fail(Error('行情文件格式异常'));
      document.head.append(s);
    })
      .catch((err) => {
        packCache.delete(k);
        throw err;
      })
      .finally(() => {
        s.remove();
        pending.delete(k);
      });
    packCache.set(k, work);
  }
  const work = packCache.get(k);
  packCache.delete(k);
  packCache.set(k, work);
  if (packCache.size > 10)
    for (const key of packCache.keys()) {
      if (!pending.has(key) && !key.endsWith('-15')) {
        packCache.delete(key);
        break;
      }
    }
  return packCache.get(k);
}
const baseCache = {};
async function tables(sym) {
  if (baseCache[sym]) return baseCache[sym];
  const a = await packed(sym + '-15'),
    h = resample(a, 240);
  return (baseCache[sym] = { 15: a, 240: h, 1440: resample(h, 1440) });
}
async function minutes(sym, cut, count) {
  const dt = new Date((cut - 1) * 60000),
    key = dt.toISOString().slice(0, 7),
    a = await packed(sym + '-' + key);
  const start = Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth(), 1) / 60000;
  const i = lower(a, cut),
    out = a.slice(Math.max(0, i - count), i);
  if (i < count && start > MARKET[sym].first) return (await minutes(sym, start, count - i)).concat(out);
  return out;
}
async function api(path) {
  const abort = new AbortController(),
    id = setTimeout(() => abort.abort(), 14000);
  try {
    const r = await fetch(online + path, { signal: abort.signal, credentials: 'omit' });
    if (!r.ok) throw Error();
    return await r.json();
  } catch {
    throw Error('币安公开行情暂时不可用，请检查网络后重试。BTC 和 ETH 可离线回放。');
  } finally {
    clearTimeout(id);
  }
}
function rows(a) {
  return a.map((b) => ({ t: Math.floor(b[0] / 60000), o: +b[1], h: +b[2], l: +b[3], c: +b[4], v: +b[5] }));
}
function requestBars(sym, p, params) {
  return api(
    'klines?symbol=' + encodeURIComponent(sym + 'USDT') + '&interval=' + API_TF[p] + '&' + params,
  ).then(rows);
}
async function refreshRange(sym) {
  const [now, last] = await Promise.all([api('time'), requestBars(sym, 1, 'limit=3')]);
  const until = Math.floor(now.serverTime / 60000),
    closed = last.filter((b) => b.t < until);
  if (!closed.length) throw Error('暂时没有已收盘的行情');
  const prev = await limits(sym);
  remoteCache.clear();
  remoteLimits[sym] = { ...prev, end: Math.max(prev.end, closed.at(-1).t + 1) };
  return remoteLimits[sym];
}
async function limits(sym) {
  if (Object.hasOwn(remoteLimits, sym)) return remoteLimits[sym];
  if (Object.hasOwn(MARKET, sym)) return MARKET[sym];
  if (!Object.hasOwn(remoteLimits, sym)) {
    const [a, now] = await Promise.all([requestBars(sym, 1, 'limit=1&startTime=0'), api('time')]);
    if (!a.length) throw Error('该交易对暂无分钟历史');
    remoteLimits[sym] = { first: a[0].t, end: Math.floor(now.serverTime / 60000), gaps: [] };
  }
  return remoteLimits[sym];
}
async function remote(sym, p, bound) {
  const key = sym + '-' + p,
    range = remoteLimits[sym],
    last = bound - p,
    cache = remoteCache.get(key);
  if (cache && bound >= cache.min && bound <= cache.max) return cache.rows;
  if (bound <= floorT(range.first, p)) return [];
  const to = Math.min(range.end, bound + 128 * p);
  const a = await requestBars(sym, p, 'limit=1000&endTime=' + (to * 60000 - 1));
  if (!a.length && last >= range.first) throw Error('当前时段缺少行情，请换一个日期');
  if (remoteCache.size > 32) remoteCache.clear();
  remoteCache.set(key, {
    min: a.length < 1000 ? floorT(range.first, p) : a[0].t + 650 * p,
    max: to,
    rows: a,
  });
  return a;
}
async function view(sym, cut, periods) {
  const local = Object.hasOwn(MARKET, sym) && cut <= MARKET[sym].end,
    map = {},
    req = new Set(periods);
  for (const p of periods)
    if (cut % p) {
      if (p > 15) req.add(15);
      if (cut % 15) req.add(1);
    }
  const table = local && [...req].some((p) => p > 1) ? await tables(sym) : null;
  await Promise.all(
    [...req].map(async (p) => {
      const bound = floorT(cut, p);
      map[p] = local
        ? p === 1
          ? await minutes(sym, cut, periods.includes(1) ? 2400 : 15)
          : table[p]
        : await remote(sym, p, bound);
    }),
  );
  return periods.map((p) => {
    const start = floorT(cut, p),
      all = map[p],
      end = lower(all, start);
    const series = all.slice(Math.max(0, end - (local ? 2300 : 820)), end);
    if (cut !== start) {
      let part = [];
      if (p > 15) {
        const a = map[15];
        part = a.slice(lower(a, start), lower(a, floorT(cut, 15)));
      }
      if (cut % 15) {
        const a = map[1];
        part.push(...a.slice(lower(a, floorT(cut, 15)), lower(a, cut)));
      }
      if (part.length) series.push(combine(part, start));
    }
    return { p, series };
  });
}
function edge(range, period) {
  return Math.min(range.end, floorT(range.first, period) + period);
}
function moveTime(range, t, p, sign) {
  const first = edge(range, p);
  let q = sign > 0 ? floorT(t, p) + p : Math.floor((t - 1) / p) * p;
  for (const [a, b] of range.gaps) {
    if (sign > 0 && q <= b && q - p >= a) q = floorT(b, p) + p;
    if (sign < 0 && q <= b && q - p >= a) q = Math.ceil(a / p) * p;
  }
  return clamp(q, Math.min(first, t), range.end);
}
