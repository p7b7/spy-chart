// SPY 10m phone chart - indicator math. Pure functions, no DOM.
// Mirrors Pablo's TradingView scripts:
//   spy-qqq-key-levels.pine, checklist-dual-scenarios-with-alerts.pine,
//   SatyPhaseOscillatorDivergence.pine (Time Warp off, auto-tune, regular divergences).
// Sessions use America/New_York; the chart displays US Central time.
(function (root) {
  'use strict';

  const nyFmt = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short'
  });

  // Adds date/session info to a bar {t: unix seconds, o,h,l,c,v}. Cached on the bar.
  function annotate(b) {
    if (b.d) return b;
    const p = {};
    for (const x of nyFmt.formatToParts(new Date(b.t * 1000))) p[x.type] = x.value;
    b.d = `${p.year}-${p.month}-${p.day}`;          // New York trading date
    b.m = Number(p.hour) * 60 + Number(p.minute);    // New York minutes since midnight
    b.cm = b.m - 60;                                 // Central minutes (always 1h behind NY)
    b.wd = p.weekday;
    b.s = b.m >= 240 && b.m < 570 ? 'pre' : b.m >= 570 && b.m < 960 ? 'rth' : b.m >= 960 && b.m < 1200 ? 'post' : 'off';
    return b;
  }

  function ema(xs, n) {
    const a = 2 / (n + 1), out = new Array(xs.length);
    for (let i = 0; i < xs.length; i++) out[i] = i === 0 ? xs[0] : a * xs[i] + (1 - a) * out[i - 1];
    return out;
  }

  function sma(xs, n) {
    const out = new Array(xs.length).fill(null);
    let s = 0;
    for (let i = 0; i < xs.length; i++) {
      s += xs[i];
      if (i >= n) s -= xs[i - n];
      if (i >= n - 1) out[i] = s / n;
    }
    return out;
  }

  // Wilder ATR (ta.atr): SMA seed at bar n-1, then RMA.
  function atr(bars, n) {
    const out = new Array(bars.length).fill(null);
    let sum = 0;
    for (let i = 0; i < bars.length; i++) {
      const b = bars[i];
      const tr = i === 0 ? b.h - b.l : Math.max(b.h - b.l, Math.abs(b.h - bars[i - 1].c), Math.abs(b.l - bars[i - 1].c));
      if (i < n - 1) sum += tr;
      else if (i === n - 1) out[i] = (sum + tr) / n;
      else out[i] = (out[i - 1] * (n - 1) + tr) / n;
    }
    return out;
  }

  // ta.stdev (population / biased)
  function stdev(xs, n) {
    const out = new Array(xs.length).fill(null);
    for (let i = n - 1; i < xs.length; i++) {
      let m = 0;
      for (let j = i - n + 1; j <= i; j++) m += xs[j];
      m /= n;
      let v = 0;
      for (let j = i - n + 1; j <= i; j++) v += (xs[j] - m) ** 2;
      out[i] = Math.sqrt(v / n);
    }
    return out;
  }

  // Strict pivot at src[i - right]: strictly below (low) / above (high) every other bar in the window.
  function strictPivot(src, i, left, right, low) {
    const c = src[i - right];
    if (i - left - right < 0 || c == null) return false;
    for (let j = i - left - right; j <= i; j++) {
      if (j === i - right) continue;
      const v = src[j];
      if (v == null) return false;
      const d = low ? v - c : c - v;
      if (d <= 0) return false;
    }
    return true;
  }

  // Saty divergence presets keyed on chart minutes (Pine "Auto-tune by Timeframe").
  function divPreset(tf) {
    return {
      lb: tf <= 3 ? 5 : tf <= 7 ? 4 : 3,
      lo: tf <= 3 ? 5 : 4,
      hi: tf <= 3 ? 60 : tf <= 10 ? 30 : Math.max(15, Math.round(300 / tf)),
      sw: tf <= 5 ? 12 : 10
    };
  }

  function compute(bars, opt) {
    opt = Object.assign({ tf: 10, orbMinutes: 60, volMa: 20 }, opt || {});
    const n = bars.length;
    bars.forEach(annotate);
    const close = bars.map(b => b.c);
    const out = { n };

    // ---------- VWAP (resets each New York date) ----------
    const vwapH = new Array(n), vwapC = new Array(n);
    {
      let pvH = 0, pvC = 0, vv = 0;
      for (let i = 0; i < n; i++) {
        const b = bars[i];
        if (i === 0 || b.d !== bars[i - 1].d) { pvH = 0; pvC = 0; vv = 0; }
        const v = b.v || 0;
        pvH += (b.h + b.l + b.c) / 3 * v; pvC += b.c * v; vv += v;
        vwapH[i] = vv > 0 ? pvH / vv : (b.h + b.l + b.c) / 3;
        vwapC[i] = vv > 0 ? pvC / vv : b.c;
      }
    }
    out.vwap = vwapH;          // plotted line: ta.vwap(hlc3)
    out.vwapClose = vwapC;     // checklist row: ta.vwap(close)
    out.volMa = sma(bars.map(b => b.v || 0), opt.volMa);

    // ---------- Daily RTH summary (prev close, PDH/PDL) ----------
    const days = [];           // [{d, hi, lo, close}] in order
    const dayIdx = {};
    for (const b of bars) {
      if (!(b.d in dayIdx)) { dayIdx[b.d] = days.length; days.push({ d: b.d, hi: null, lo: null, close: null }); }
      if (b.s === 'rth') {
        const D = days[dayIdx[b.d]];
        D.hi = D.hi == null ? b.h : Math.max(D.hi, b.h);
        D.lo = D.lo == null ? b.l : Math.min(D.lo, b.l);
        D.close = b.c;
      }
    }
    const prevDay = d => { for (let k = dayIdx[d] - 1; k >= 0; k--) if (days[k].close != null) return days[k]; return null; };

    // ---------- Key Levels + Checklist ranges ----------
    const kl = { orbH: [], orbL: [], pmH: [], pmL: [], pdh: [], pdl: [] };
    const ck = { preH: [], preL: [], orH: [], orL: [], prevClose: [] };
    let orbH = null, orbL = null, rthStart = null, pmH = null, pmL = null;
    let preH = null, preL = null, orH = null, orL = null;
    let box = null;
    for (let i = 0; i < n; i++) {
      const b = bars[i];
      const newDay = i === 0 || b.d !== bars[i - 1].d;
      if (newDay) { orbH = orbL = rthStart = pmH = pmL = null; preH = preL = orH = orL = null; box = null; }
      // key levels: ORB = first orbMinutes of RTH (bar open time <= start + orbMinutes)
      if (b.s === 'rth') {
        if (rthStart == null) { rthStart = b.t; orbH = b.h; orbL = b.l; }
        else if ((b.t - rthStart) / 60 <= opt.orbMinutes) { orbH = Math.max(orbH, b.h); orbL = Math.min(orbL, b.l); }
      }
      if (b.s === 'pre') { pmH = pmH == null ? b.h : Math.max(pmH, b.h); pmL = pmL == null ? b.l : Math.min(pmL, b.l); }
      const pd = prevDay(b.d);
      kl.orbH.push(orbH); kl.orbL.push(orbL); kl.pmH.push(pmH); kl.pmL.push(pmL);
      kl.pdh.push(pd ? pd.hi : null); kl.pdl.push(pd ? pd.lo : null);
      // checklist: pre-market 04:00-09:30, ORB 09:30-10:30 (end exclusive)
      if (b.m >= 240 && b.m < 570) { preH = preH == null ? b.h : Math.max(preH, b.h); preL = preL == null ? b.l : Math.min(preL, b.l); }
      if (b.m >= 570 && b.m < 630) {
        orH = orH == null ? b.h : Math.max(orH, b.h); orL = orL == null ? b.l : Math.min(orL, b.l);
        if (!box) box = { i0: i, i1: i, hi: orH, lo: orL };
      }
      if (box) { box.hi = orH; box.lo = orL; box.i1 = i; }
      ck.preH.push(preH); ck.preL.push(preL); ck.orH.push(orH); ck.orL.push(orL);
      ck.prevClose.push(pd ? pd.close : null);
    }
    out.kl = kl; out.ck = ck; out.orbBox = box;   // box: today's (last date's) ORB box only

    // ---------- Saty Phase Oscillator ----------
    const at = atr(bars, 14), sd = stdev(close, 21), piv = ema(close, 21);
    const raw = close.map((c, i) => at[i] ? (c - piv[i]) / (3 * at[i]) * 100 : 0);
    const osc = ema(raw, 3);
    const comp = new Array(n).fill(false);
    let prevCompression = null;
    for (let i = 0; i < n; i++) {
      if (at[i] == null || sd[i] == null) { comp[i] = false; continue; }
      const above = close[i] >= piv[i];
      const bbUp = piv[i] + 2 * sd[i], bbDn = piv[i] - 2 * sd[i];
      const compression = above ? bbUp - (piv[i] + 2 * at[i]) : (piv[i] - 2 * at[i]) - bbDn;
      const inExp = above ? bbUp - (piv[i] + 1.854 * at[i]) : (piv[i] - 1.854 * at[i]) - bbDn;
      const expansion = prevCompression != null && prevCompression <= compression;
      comp[i] = (expansion && inExp > 0) ? false : compression <= 0;
      prevCompression = compression;
    }
    out.osc = osc; out.comp = comp;

    // ---------- Saty Pivot Ribbon Pro (defaults, Time Warp off) ----------
    const e8 = ema(close, 8), e13 = ema(close, 13), e48 = ema(close, 48), e200 = ema(close, 200);
    const e21 = piv;
    const ribbon = {
      e8, e13, e21, e48, e200,
      fastBull: e8.map((v, i) => v >= e21[i]),          // fast cloud 8/21: green vs red
      slowBull: e13.map((v, i) => v >= e48[i]),         // pullback-overlap cloud 13/48: aqua vs orange
      pivotBull: e8.map((v, i) => v >= e21[i]),         // pivot EMA line colour (bias EMA 8 vs 21)
      ltBull: e21.map((v, i) => v >= e200[i]),          // 200 EMA colour (21 vs 200): blue vs orange
      arrows: []
    };
    for (let i = 1; i < n; i++) {                        // conviction arrows: 13/48 cross
      const now = e13[i] >= e48[i], was = e13[i - 1] >= e48[i - 1];
      if (now && !was) ribbon.arrows.push({ i, bull: true });
      if (!now && was) ribbon.arrows.push({ i, bull: false });
    }
    // Candle bias colours: compression first, then close vs 48 EMA
    ribbon.candle = bars.map((b, i) => {
      const up = b.o < b.c, down = b.o > b.c;
      if (comp[i] && up) return 'cmpUp';
      if (comp[i] && down) return 'cmpDn';
      const above = b.c >= e48[i];
      if (up) return above ? 'up' : 'upBear';
      if (down) return above ? 'dnBull' : 'dn';
      return 'doji';
    });
    out.ribbon = ribbon;

    const dots = [];
    for (let i = 1; i < n; i++) {
      const a = osc[i - 1], b = osc[i];
      if ((a <= -61.8 && b > -61.8) || (a <= -100 && b > -100)) dots.push({ i, y: a - 30 });
      if ((a >= 61.8 && b < 61.8) || (a >= 100 && b < 100)) dots.push({ i, y: a + 30 });
    }
    out.dots = dots;

    // ---------- Regular divergences (streaming, same as the Pine script) ----------
    const P = divPreset(opt.tf);
    const lb = P.lb, divs = [];
    const lows = [], highs = [];                 // stored oscillator pivots {osc, price, bar, day}
    const used = new Set();
    let dayId = 0;
    const dayOf = new Array(n);
    for (let i = 0; i < n; i++) {
      if (i > 0 && bars[i].d !== bars[i - 1].d) dayId++;
      dayOf[i] = dayId;
      if (i < lb * 2) continue;
      const p = i - lb;
      for (const low of [true, false]) {
        if (!strictPivot(osc, i, lb, lb, low)) continue;
        const store = low ? lows : highs;
        const curOsc = osc[p], curPrice = low ? bars[p].l : bars[p].h;
        let m = null;
        for (let k = store.length - 1; k >= 0; k--) {
          const s = store[k], dist = p - s.bar;
          if (dist > P.hi) break;
          if (dist < P.lo) continue;
          const ok = low
            ? curPrice < s.price && curOsc > s.osc && curOsc - s.osc >= P.sw
            : curPrice > s.price && curOsc < s.osc && s.osc - curOsc >= P.sw;
          if (ok) m = s;                          // keep going: farthest qualifying wins
        }
        if (m) {
          const kind = low ? 0 : 2, key = m.bar * 4 + kind;
          const inZone = low ? m.osc <= -61.8 : m.osc >= 61.8;
          if (inZone && m.day === dayId && !used.has(key)) {
            used.add(key);
            divs.push({ bull: low, a: m.bar, b: p, conf: i, oa: m.osc, ob: curOsc, pa: m.price, pb: curPrice });
          }
        }
        store.push({ osc: curOsc, price: curPrice, bar: p, day: dayOf[p] });
        if (store.length > 25) store.shift();
      }
    }
    out.divs = divs;
    out.preset = P;

    // ---------- Checklist rows for the last bar ----------
    if (n) {
      const i = n - 1, c = close[i];
      const std = (label, v) => v == null ? { label, text: 'Calc…', tone: 'gray' }
        : { label, text: (c > v ? '✔ Above' : '✘ Below') + ` (${v.toFixed(2)})`, tone: c > v ? 'up' : 'down' };
      const rng = (label, h, l) => {
        if (h == null) return { label, text: 'Inside Range', tone: 'gray' };
        if (c > h) return { label, text: `✔ Breakout UP (${h.toFixed(2)})`, tone: 'up' };
        if (c < l) return { label, text: `✘ Breakout DOWN (${l.toFixed(2)})`, tone: 'down' };
        return { label, text: 'Inside Range', tone: 'gray' };
      };
      out.checklist = [
        std('Prev Close', ck.prevClose[i]),
        rng('Pre-Market', ck.preH[i], ck.preL[i]),
        rng('1H ORB', ck.orH[i], ck.orL[i]),
        std('VWAP', vwapC[i])
      ];
      const pd = prevDay(bars[i].d);
      out.prevClose = pd ? pd.close : null;
    }
    return out;
  }

  // ---------- ATR Levels [Saty x MMT], Day mode, default inputs ----------
  // daily: [{d:'YYYY-MM-DD', h, l, c}] oldest first (from 1Day bars). Uses the prior day's
  // close and the prior day's Wilder ATR(14), like close[1] / ta.atr(14)[1] on 'D'.
  const ATR_RATIOS = [
    [0, '#ffffff', 'prev'], [-0.236, '#ffeb3b', 'trigDn'], [0.236, '#00bcd4', 'trigUp'],
    [-0.618, '#ba68c8', 'mid'], [0.618, '#ba68c8', 'mid'], [-1, '#ffffff', 'atr'], [1, '#ffffff', 'atr'],
    [-0.382, '#9e9e9e', 'gate'], [0.382, '#9e9e9e', 'gate'], [-0.5, '#9e9e9e', ''], [0.5, '#9e9e9e', ''],
    [-0.786, '#9e9e9e', ''], [0.786, '#9e9e9e', '']
  ];
  function atrLevels(daily, bars, res) {
    if (!bars.length || !daily || daily.length < 15) return null;
    const today = bars[bars.length - 1].d;
    const past = daily.filter(x => x.d < today);
    if (past.length < 15) return null;
    // prior-day close: the RTH close from intraday bars when we have it (official close), else the daily bar
    const basis = res.prevClose != null ? res.prevClose : past[past.length - 1].c;
    let a = null, sum = 0;
    for (let i = 0; i < past.length; i++) {
      const x = past[i];
      const tr = i === 0 ? x.h - x.l : Math.max(x.h - x.l, Math.abs(x.h - past[i - 1].c), Math.abs(x.l - past[i - 1].c));
      if (i < 13) sum += tr; else if (i === 13) a = (sum + tr) / 14; else a = (a * 13 + tr) / 14;
    }
    let i0 = bars.length - 1;
    while (i0 > 0 && bars[i0 - 1].d === today) i0--;
    let hi = -Infinity, lo = Infinity;
    for (let i = i0; i < bars.length; i++) { hi = Math.max(hi, bars[i].h); lo = Math.min(lo, bars[i].l); }
    const levels = ATR_RATIOS.map(([r, col, tag]) => ({ r, col, tag, y: basis + r * a }));
    // info box: trend from 9/21/34 EMAs on the chart timeframe
    const c = bars.map(b => b.c), f = ema(c, 9), p = ema(c, 21), s = ema(c, 34), k = c.length - 1;
    const bull = c[k] >= f[k] && f[k] >= p[k] && p[k] >= s[k];
    const bear = c[k] <= f[k] && f[k] <= p[k] && p[k] <= s[k];
    const range = hi - lo, pct = a > 0 ? range / a * 100 : null;
    return {
      i0, basis, atr: a, levels,
      trend: bull ? 'up' : bear ? 'down' : 'mixed',
      range, pct, rangeTone: pct == null ? 'gray' : pct <= 70 ? 'up' : pct >= 90 ? 'down' : 'mixed',
      upTrig: basis + 0.236 * a, dnTrig: basis - 0.236 * a
    };
  }

  const api = { annotate, compute, atrLevels, ema, sma, atr, stdev, strictPivot, divPreset };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Calc = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
