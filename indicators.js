'use strict';
const presets = {
  EMA: [20],
  MA: [30],
  BOLL: [20, 2],
  RSI: [14],
  MACD: [12, 26, 9],
  ATR: [14],
  VOL: [],
  FORMULA: [],
};
const palette = ['#f6bd60', '#9490ff', '#52bdff', '#eb81ca', '#c3d36c', '#f78254'];
function sma(a, n, std = false) {
  let s = 0,
    q = 0,
    k = 0;
  return a.map((v, i) => {
    if (Number.isFinite(v)) {
      s += v;
      q += v * v;
      k++;
    }
    if (i >= n && Number.isFinite(a[i - n])) {
      s -= a[i - n];
      q -= a[i - n] ** 2;
      k--;
    }
    return k === n ? (std ? Math.sqrt(Math.max(0, q / n - (s / n) ** 2)) : s / n) : NaN;
  });
}
function ema(a, n, alpha = 2 / (n + 1)) {
  let s = 0,
    k = 0;
  return a.map((v) => {
    if (!Number.isFinite(v)) return NaN;
    k++;
    if (k <= n) {
      s += v / n;
      return k === n ? s : NaN;
    }
    s += alpha * (v - s);
    return s;
  });
}
function rsi(a, n) {
  const diff = a.map((v, i) => v - a[i - 1]),
    up = ema(
      diff.map((v) => Math.max(v, 0)),
      n,
      1 / n,
    ),
    down = ema(
      diff.map((v) => Math.max(-v, 0)),
      n,
      1 / n,
    );
  return up.map((v, i) => (v + down[i] === 0 ? 50 : (100 * v) / (v + down[i])));
}
function formula(input, bars) {
  // Restricted arithmetic grammar, with finite periods and a bounded token count.
  const s = input.replace(/\s+/g, '').toUpperCase(),
    tokens = s.match(/\d+(?:\.\d+)?|[A-Z]+|[()+*,/\-]/g) || [];
  if (!s || tokens.join('') !== s || tokens.length > 120) throw Error('公式为空、过长或含有未支持的字符');
  let idx = 0;
  const vec = (n) => Array(bars.length).fill(n),
    consume = (x) => {
      if (tokens[idx++] !== x) throw Error('公式中缺少 ' + x);
    };
  const fields = {
    C: 'c',
    CLOSE: 'c',
    O: 'o',
    OPEN: 'o',
    H: 'h',
    HIGH: 'h',
    L: 'l',
    LOW: 'l',
    V: 'v',
    VOL: 'v',
    VOLUME: 'v',
  };
  function value() {
    const k = tokens[idx++];
    if (k === '-') return value().map((x) => -x);
    if (k === '(') {
      const a = expr();
      consume(')');
      return a;
    }
    if (Number.isFinite(+k)) return vec(+k);
    if (Object.hasOwn(fields, k)) return bars.map((b) => b[fields[k]]);
    if (!['SMA', 'MA', 'EMA', 'RSI', 'STD', 'REF', 'HHV', 'LLV', 'ABS'].includes(k))
      throw Error('未知字段或函数 ' + (k || ''));
    consume('(');
    const a = expr();
    if (k === 'ABS') {
      consume(')');
      return a.map(Math.abs);
    }
    consume(',');
    const n = +tokens[idx++];
    consume(')');
    if (!Number.isInteger(n) || n < 1 || n > 300) throw Error('周期须为 1 至 300 的整数');
    if (k === 'EMA') return ema(a, n);
    if (k === 'RSI') return rsi(a, n);
    if (k === 'REF') return a.map((v, i) => (i >= n ? a[i - n] : NaN));
    if (k === 'HHV' || k === 'LLV')
      return a.map((v, i) =>
        i < n - 1 ? NaN : (k === 'HHV' ? Math.max : Math.min)(...a.slice(i - n + 1, i + 1)),
      );
    return sma(a, n, k === 'STD');
  }
  function expr(level = 0) {
    let a = value();
    while (idx < tokens.length) {
      const op = tokens[idx],
        rank = op === '+' || op === '-' ? 1 : op === '*' || op === '/' ? 2 : 0;
      if (rank <= level) break;
      idx++;
      const b = expr(rank);
      a = a.map((v, i) =>
        op === '+' ? v + b[i] : op === '-' ? v - b[i] : op === '*' ? v * b[i] : b[i] === 0 ? NaN : v / b[i],
      );
    }
    return a;
  }
  const out = expr();
  if (idx !== tokens.length) throw Error('请检查括号或运算符');
  return out.map((x) => (Number.isFinite(x) ? x : NaN));
}
function titleOf(it) {
  return it.kind === 'FORMULA' ? it.name : it.kind + (it.args.length ? ' ' + it.args.join(', ') : '');
}
function linesOf(it, a) {
  const [n, m, w] = it.args,
    prices = a.map((x) => x.c),
    kind = it.kind,
    label = titleOf(it);
  const line = (values, color = it.color, name = label, hist = false) => ({ values, color, name, hist });
  if (kind === 'FORMULA') return [line(formula(it.expr, a))];
  if (kind === 'VOL')
    return [
      line(
        a.map((x) => x.v),
        it.color,
        '成交量',
        true,
      ),
    ];
  if (kind === 'RSI') return [line(rsi(prices, n))];
  if (kind === 'EMA') return [line(ema(prices, n))];
  if (kind === 'MA') return [line(sma(prices, n))];
  if (kind === 'BOLL') {
    const b = sma(prices, n),
      d = sma(prices, n, true);
    return [
      line(b),
      line(
        b.map((v, i) => v + m * d[i]),
        it.color,
        '上轨',
      ),
      line(
        b.map((v, i) => v - m * d[i]),
        it.color,
        '下轨',
      ),
    ];
  }
  if (kind === 'MACD') {
    const slow = ema(prices, m),
      dif = ema(prices, n).map((x, i) => x - slow[i]),
      dea = ema(dif, w);
    return [
      line(
        dif.map((x, i) => x - dea[i]),
        it.color,
        'MACD',
        true,
      ),
      line(dif, it.color, 'DIF'),
      line(dea, '#9797ff', 'DEA'),
    ];
  }
  if (kind === 'ATR')
    return [
      line(
        ema(
          a.map((x, i) =>
            Math.max(
              x.h - x.l,
              Math.abs(x.h - (prices[i - 1] ?? x.o)),
              Math.abs(x.l - (prices[i - 1] ?? x.o)),
            ),
          ),
          n,
          1 / n,
        ),
      ),
    ];
  return [];
}
