// Client-side quantitative engines mirroring M2, M3, M4, M5, M6 and M7 mathematics

export interface DcfInputs {
  revenue0: number; // $M
  operatingMargin: number; // 0..1
  taxRate: number; // 0..1
  roic: number; // 0..1
  growthStage1: number; // 0..1
  terminalGrowth: number; // 0..1
  wacc: number; // 0..1
  netDebt: number; // $M
  sharesM: number; // millions
  marketPrice: number; // $/share
}

export interface DcfProjectionRow {
  year: number;
  revenue: number;
  ebit: number;
  nopat: number;
  reinvestment: number;
  fcff: number;
  pvFcff: number;
  growth: number;
}

export interface DcfOutput {
  projections: DcfProjectionRow[];
  pvExplicit: number;
  terminalValue: number;
  pvTerminal: number;
  enterpriseValue: number;
  equityValue: number;
  intrinsicPrice: number;
  upsidePct: number;
  tvSharePct: number;
  impliedEvSales: number;
  classification: 'SUBVALORADA' | 'RAZONABLE' | 'SOBREVALORADA';
}

export function computeThreeStageDcf(inp: DcfInputs): DcfOutput {
  const years = 10;
  const g1 = inp.growthStage1;
  const gT = Math.min(inp.terminalGrowth, inp.wacc - 0.015);
  const effectiveWacc = Math.max(inp.wacc, gT + 0.015);
  const safeRoic = Math.max(inp.roic, 0.04);

  let rev = inp.revenue0;
  let pvExplicit = 0;
  const projections: DcfProjectionRow[] = [];

  for (let y = 1; y <= years; y++) {
    // 3-stage smooth fade: years 1-3 g1, years 4-10 linear fade to gT
    const growth = y <= 3 ? g1 : g1 + ((gT - g1) * (y - 3)) / (years - 3);
    rev = rev * (1 + growth);
    const ebit = rev * inp.operatingMargin;
    const nopat = ebit * (1 - inp.taxRate);
    // Reinvestment rate = g / ROIC (capped reasonably for extreme growth)
    const reinvRate = Math.max(0, Math.min(0.92, growth / safeRoic));
    const reinvestment = nopat * reinvRate;
    const fcff = nopat - reinvestment;
    const discount = Math.pow(1 + effectiveWacc, y);
    const pvFcff = fcff / discount;
    pvExplicit += pvFcff;

    projections.push({
      year: y,
      revenue: rev,
      ebit,
      nopat,
      reinvestment,
      fcff,
      pvFcff,
      growth,
    });
  }

  const last = projections[projections.length - 1];
  const nopatT = last.nopat * (1 + gT);
  const reinvRateT = Math.max(0, Math.min(0.85, gT / safeRoic));
  const fcffT = nopatT * (1 - reinvRateT);
  const terminalValue = fcffT / Math.max(effectiveWacc - gT, 0.01);
  const pvTerminal = terminalValue / Math.pow(1 + effectiveWacc, years);

  const enterpriseValue = pvExplicit + pvTerminal;
  const equityValue = Math.max(0, enterpriseValue - inp.netDebt);
  const intrinsicPrice = equityValue / Math.max(inp.sharesM, 0.01);
  const upsidePct = ((intrinsicPrice - inp.marketPrice) / Math.max(inp.marketPrice, 0.01)) * 100;
  const tvSharePct = (pvTerminal / Math.max(enterpriseValue, 1e-6)) * 100;
  const impliedEvSales = enterpriseValue / Math.max(inp.revenue0, 1e-6);

  const classification =
    upsidePct >= 15 ? 'SUBVALORADA' : upsidePct <= -15 ? 'SOBREVALORADA' : 'RAZONABLE';

  return {
    projections,
    pvExplicit,
    terminalValue,
    pvTerminal,
    enterpriseValue,
    equityValue,
    intrinsicPrice,
    upsidePct,
    tvSharePct,
    impliedEvSales,
    classification,
  };
}

// Brent-style bisection root finder for Reverse DCF implied growth (M4 Ec. 1.5)
export function solveImpliedGrowth(
  base: Omit<DcfInputs, 'growthStage1'>,
): { impliedGrowth: number; errorPct: number; converged: boolean } {
  const targetPrice = base.marketPrice;
  let lo = -0.25;
  let hi = 0.45;
  let fLo = computeThreeStageDcf({ ...base, growthStage1: lo }).intrinsicPrice - targetPrice;
  let fHi = computeThreeStageDcf({ ...base, growthStage1: hi }).intrinsicPrice - targetPrice;

  if (fLo > 0) {
    return { impliedGrowth: lo, errorPct: (fLo / targetPrice) * 100, converged: false };
  }
  if (fHi < 0) {
    return { impliedGrowth: hi, errorPct: (fHi / targetPrice) * 100, converged: false };
  }

  let mid = 0;
  let fMid = 0;
  for (let i = 0; i < 48; i++) {
    mid = 0.5 * (lo + hi);
    fMid = computeThreeStageDcf({ ...base, growthStage1: mid }).intrinsicPrice - targetPrice;
    if (Math.abs(fMid) < 0.01) {
      return { impliedGrowth: mid, errorPct: (fMid / targetPrice) * 100, converged: true };
    }
    if (fMid < 0) {
      lo = mid;
      fLo = fMid;
    } else {
      hi = mid;
      fHi = fMid;
    }
  }
  void fLo;
  void fHi;
  return { impliedGrowth: mid, errorPct: (fMid / targetPrice) * 100, converged: true };
}

// Seeded PRNG (Mulberry32) so Markov bridge charts are deterministic per parameters
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normalSample(rng: () => number): number {
  const u1 = Math.max(rng(), 1e-12);
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

export interface MarkovParams {
  p0: number;
  targetVm: number;
  sigmaAnnual: number; // e.g. 0.346
  barrierPct: number; // negative e.g. -0.20
  horizonDays: number; // e.g. 252
  stressProb: number; // 0..0.3
  paths: number;
}

export interface MarkovPoint {
  day: number;
  p10: number;
  p50: number;
  p90: number;
  sampleA: number;
  sampleB: number;
  barrier: number;
}

export interface MarkovOutput {
  series: MarkovPoint[];
  pStopSimulated: number;
  pStopAnalytical: number;
  pHitTarget: number;
  terminalMedian: number;
}

// Standard normal CDF (Abramowitz & Stegun approximation)
function normCdf(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x) / Math.sqrt(2);
  const t = 1 / (1 + 0.3275911 * ax);
  const a1 = 0.254829592;
  const a2 = -0.284496736;
  const a3 = 1.421413741;
  const a4 = -1.453152027;
  const a5 = 1.061405429;
  const y = 1 - (((((a5 * t + a4) * t + a3) * t + a2) * t + a1) * t) * Math.exp(-ax * ax);
  return 0.5 * (1 + sign * y);
}

export function simulateMarkovBridge(params: MarkovParams): MarkovOutput {
  const { p0, targetVm, sigmaAnnual, barrierPct, horizonDays, stressProb, paths } = params;
  const rng = mulberry32(42071);
  const T = horizonDays / 252;
  const x0 = Math.log(Math.max(p0, 0.01));
  const xT = Math.log(Math.max(targetVm, 0.01));
  const barrierPrice = p0 * (1 + barrierPct);
  const xB = Math.log(Math.max(barrierPrice, 0.01));

  // Analytical Brownian bridge hitting probability for lower barrier (Ec. 1.5c approximation)
  let pStopAnalytical = 0;
  if (xB < x0 && xB < xT) {
    const denom = Math.max(sigmaAnnual * sigmaAnnual * T, 1e-6);
    pStopAnalytical = Math.exp((-2 * (x0 - xB) * (xT - xB)) / denom);
  } else {
    pStopAnalytical = 1;
  }
  pStopAnalytical = Math.min(1, Math.max(0, pStopAnalytical));

  const nPaths = Math.min(Math.max(paths, 60), 400);
  const nSteps = Math.max(20, Math.min(horizonDays, 252));
  const stepDt = T / nSteps;

  const snapshots: number[][] = Array.from({ length: nSteps + 1 }, () => []);
  let stopped = 0;
  let hitTarget = 0;
  let sampleA: number[] = [];
  let sampleB: number[] = [];

  for (let p = 0; p < nPaths; p++) {
    let x = x0;
    let breached = false;
    let reached = false;
    const pathVals: number[] = [p0];
    snapshots[0].push(p0);

    for (let s = 1; s <= nSteps; s++) {
      const tRemain = Math.max(T - (s - 1) * stepDt, stepDt);
      // Regime switching volatility multiplier (stress regime lifts sigma by 1.55x)
      const isStress = rng() < stressProb;
      const sigmaLocal = sigmaAnnual * (isStress ? 1.55 : 1.0);
      // Dynamic Brownian bridge drift pulling log-price toward target log(V(m))
      const driftBridge = ((xT - x) / tRemain) * stepDt;
      const shock = sigmaLocal * Math.sqrt(stepDt) * normalSample(rng);
      x += driftBridge + shock;

      // Exact terminal anchor on last step
      if (s === nSteps) {
        x = xT;
      }

      const price = Math.exp(x);
      if (price <= barrierPrice) breached = true;
      if (price >= targetVm) reached = true;
      pathVals.push(price);
      snapshots[s].push(price);
    }

    if (breached) stopped++;
    if (reached) hitTarget++;
    if (p === 0) sampleA = pathVals;
    if (p === 1) sampleB = pathVals;
  }

  // Output ~40 evenly spaced points for crisp chart rendering
  const stride = Math.max(1, Math.floor(nSteps / 42));
  const series: MarkovPoint[] = [];
  for (let s = 0; s <= nSteps; s += stride) {
    const arr = [...snapshots[s]].sort((a, b) => a - b);
    const q = (pct: number) => arr[Math.min(arr.length - 1, Math.floor(pct * (arr.length - 1)))];
    series.push({
      day: Math.round((s / nSteps) * horizonDays),
      p10: Number(q(0.1).toFixed(2)),
      p50: Number(q(0.5).toFixed(2)),
      p90: Number(q(0.9).toFixed(2)),
      sampleA: Number((sampleA[s] ?? p0).toFixed(2)),
      sampleB: Number((sampleB[s] ?? p0).toFixed(2)),
      barrier: Number(barrierPrice.toFixed(2)),
    });
  }

  // Keep reference to normCdf cleanly if needed for free MC
  void normCdf;

  return {
    series,
    pStopSimulated: stopped / nPaths,
    pStopAnalytical,
    pHitTarget: hitTarget / nPaths,
    terminalMedian: series[series.length - 1]?.p50 ?? targetVm,
  };
}

export interface GirfPoint {
  horizon: number;
  positiveShockAtr: number;
  negativeShockAtr: number;
  regimeProbStay: number;
}

export function computeGirfCurve(
  p11: number,
  phi1Pos: number,
  phi1Neg: number,
  kappaSigma: number,
  shockAtr: number,
): { curve: GirfPoint[]; expectedDuration: number; halfLifeDays: number } {
  const safeP11 = Math.min(0.995, Math.max(0.5, p11));
  const expectedDuration = 1 / (1 - safeP11);
  const decay = Math.max(0.15, Math.min(0.95, 0.55 + Math.abs(phi1Pos) * 1.4));
  const halfLifeDays = Math.log(0.5) / Math.log(decay);

  const curve: GirfPoint[] = [];
  for (let h = 0; h <= 20; h++) {
    const pos = shockAtr * Math.pow(decay, h) * (1 + phi1Pos);
    const neg =
      -shockAtr *
      Math.pow(Math.min(0.96, decay + Math.abs(phi1Neg) * 0.8), h) *
      (1 + 0.12 * (kappaSigma - 1));
    const stay = Math.pow(safeP11, h) * 100;
    curve.push({
      horizon: h,
      positiveShockAtr: Number(pos.toFixed(3)),
      negativeShockAtr: Number(neg.toFixed(3)),
      regimeProbStay: Number(stay.toFixed(1)),
    });
  }
  return { curve, expectedDuration, halfLifeDays };
}

export function rebalanceWithCap(
  weights: number[],
  cap: number,
  cashReserve: number,
): number[] {
  const targetSum = Math.max(0.1, 1 - cashReserve);
  const n = weights.length;
  const out = new Array(n).fill(0);
  const free = new Set<number>(weights.map((_, i) => i));
  let remaining = targetSum;

  for (let iter = 0; iter < n; iter++) {
    const freeWeightSum = Array.from(free).reduce((acc, idx) => acc + weights[idx], 0);
    if (freeWeightSum <= 1e-12) break;
    let cappedAny = false;
    for (const idx of Array.from(free)) {
      const candidate = (weights[idx] / freeWeightSum) * remaining;
      if (candidate > cap) {
        out[idx] = cap;
        remaining -= cap;
        free.delete(idx);
        cappedAny = true;
      }
    }
    if (!cappedAny) {
      for (const idx of Array.from(free)) {
        out[idx] = (weights[idx] / freeWeightSum) * remaining;
      }
      break;
    }
  }
  return out;
}

export function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]): void {
  const csv = [
    headers.join(','),
    ...rows.map((r) =>
      r
        .map((cell) => {
          const str = String(cell);
          return str.includes(',') || str.includes('"')
            ? `"${str.replace(/"/g, '""')}"`
            : str;
        })
        .join(','),
    ),
  ].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export interface DcfScenarioSummary {
  name: 'Bear' | 'Base' | 'Bull';
  growthStage1Pct: number;
  operatingMarginPct: number;
  waccPct: number;
  intrinsicPrice: number;
  upsidePct: number;
  classification: DcfOutput['classification'];
}

export function computeDcfScenarios(inp: DcfInputs): DcfScenarioSummary[] {
  const configs: Array<{
    name: 'Bear' | 'Base' | 'Bull';
    dg: number;
    dm: number;
    dw: number;
  }> = [
    { name: 'Bear', dg: -0.04, dm: -0.025, dw: 0.0125 },
    { name: 'Base', dg: 0, dm: 0, dw: 0 },
    { name: 'Bull', dg: 0.04, dm: 0.025, dw: -0.0075 },
  ];

  return configs.map((c) => {
    const g1 = Math.max(-0.15, Math.min(0.35, inp.growthStage1 + c.dg));
    const margin = Math.max(0.02, Math.min(0.65, inp.operatingMargin + c.dm));
    const wacc = Math.max(0.045, Math.min(0.2, inp.wacc + c.dw));
    const out = computeThreeStageDcf({
      ...inp,
      growthStage1: g1,
      operatingMargin: margin,
      wacc,
    });
    return {
      name: c.name,
      growthStage1Pct: g1 * 100,
      operatingMarginPct: margin * 100,
      waccPct: wacc * 100,
      intrinsicPrice: out.intrinsicPrice,
      upsidePct: out.upsidePct,
      classification: out.classification,
    };
  });
}

export function computeDcfSensitivityMatrix(
  inp: DcfInputs,
): { waccAxis: number[]; gInfAxis: number[]; cells: number[][] } {
  const waccAxis = [-0.015, -0.0075, 0, 0.0075, 0.015].map((d) =>
    Number(Math.max(0.045, inp.wacc + d).toFixed(4)),
  );
  const gInfAxis = [-0.01, -0.005, 0, 0.005, 0.01].map((d) =>
    Number(Math.max(0.005, Math.min(0.045, inp.terminalGrowth + d)).toFixed(4)),
  );
  const cells = waccAxis.map((w) =>
    gInfAxis.map((gInf) => {
      const out = computeThreeStageDcf({ ...inp, wacc: w, terminalGrowth: gInf });
      return out.upsidePct;
    }),
  );
  return { waccAxis, gInfAxis, cells };
}

export function computeReverseDcfMatrix(
  base: Omit<DcfInputs, 'growthStage1' | 'wacc' | 'marketPrice'>,
  centerWacc: number,
  centerPrice: number,
): { waccAxis: number[]; priceAxis: number[]; cells: number[][] } {
  const waccAxis = [-0.015, -0.0075, 0, 0.0075, 0.015].map((d) =>
    Number(Math.max(0.05, centerWacc + d).toFixed(4)),
  );
  const priceAxis = [0.8, 0.9, 1.0, 1.1, 1.2].map((mult) =>
    Number((Math.max(1, centerPrice) * mult).toFixed(2)),
  );
  const cells = waccAxis.map((w) =>
    priceAxis.map((p) => {
      const res = solveImpliedGrowth({ ...base, wacc: w, marketPrice: p });
      return res.impliedGrowth * 100;
    }),
  );
  return { waccAxis, priceAxis, cells };
}

export function parseCsvObjects(text: string): Record<string, string>[] {
  const cleaned = text.replace(/^\uFEFF/, '').trim();
  if (!cleaned) return [];
  const lines = cleaned.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];

  const splitLine = (line: string): string[] => {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  // Support semicolon-delimited exports too if no commas appear in header
  const headerLine = lines[0];
  const sep = headerLine.includes(',') ? ',' : headerLine.includes(';') ? ';' : ',';
  const parseRow = (line: string) =>
    sep === ',' ? splitLine(line) : line.split(sep).map((c) => c.trim().replace(/^"|"$/g, ''));

  const headers = parseRow(headerLine).map((h) => h.trim());
  const rows: Record<string, string>[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = parseRow(lines[i]);
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = cols[idx] ?? '';
    });
    rows.push(obj);
  }
  return rows;
}

export function pickNum(row: Record<string, string>, keys: string[]): number | undefined {
  const lowerMap = new Map<string, string>();
  Object.entries(row).forEach(([k, v]) => lowerMap.set(k.toLowerCase(), v));
  for (const k of keys) {
    const raw = lowerMap.get(k.toLowerCase());
    if (raw === undefined || raw === '') continue;
    const n = Number(raw.replace(/[$,%\s]/g, ''));
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

export function pickStr(row: Record<string, string>, keys: string[]): string | undefined {
  const lowerMap = new Map<string, string>();
  Object.entries(row).forEach(([k, v]) => lowerMap.set(k.toLowerCase(), v));
  for (const k of keys) {
    const raw = lowerMap.get(k.toLowerCase());
    if (raw !== undefined && raw.trim() !== '') return raw.trim();
  }
  return undefined;
}

export interface PriceSeriesAnalysis {
  label: string;
  nObs: number;
  startDate: string;
  endDate: string;
  lastClose: number;
  annualVolPct: number;
  atr14Pct: number;
  hasOhlc: boolean;
  runsObserved: number;
  runsExpected: number;
  runsZ: number;
  runsPVal: number;
  phi1Pos: number;
  phi1Neg: number;
  sig1Pos: number;
  sig1Neg: number;
  kappaSigma: number;
  es95Pct: number;
  es95Atr: number;
  maxDdPct: number;
  p11Approx: number;
  asArVerdict: string;
}

function olsSlope(xs: number[], ys: number[]): { slope: number; residStd: number } {
  const n = xs.length;
  if (n < 10) return { slope: 0, residStd: 0 };
  let mx = 0;
  let my = 0;
  for (let i = 0; i < n; i++) {
    mx += xs[i];
    my += ys[i];
  }
  mx /= n;
  my /= n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx;
    num += dx * (ys[i] - my);
    den += dx * dx;
  }
  const slope = den > 1e-12 ? num / den : 0;
  const intercept = my - slope * mx;
  let ss = 0;
  for (let i = 0; i < n; i++) {
    const e = ys[i] - (intercept + slope * xs[i]);
    ss += e * e;
  }
  const residStd = Math.sqrt(ss / Math.max(n - 2, 1));
  return { slope, residStd };
}

export function analyzePriceSeries(
  rows: Record<string, string>[],
  label: string,
): PriceSeriesAnalysis | null {
  if (rows.length < 35) return null;

  const parsed: Array<{ date: string; close: number; high?: number; low?: number }> = [];
  for (const r of rows) {
    const close = pickNum(r, ['close', 'adj close', 'adj_close', 'precio', 'price', 'c']);
    if (close === undefined || close <= 0) continue;
    const high = pickNum(r, ['high', 'max', 'h']);
    const low = pickNum(r, ['low', 'min', 'l']);
    const date = pickStr(r, ['date', 'fecha', 'time', 'timestamp', 'datetime']) ?? `#${parsed.length + 1}`;
    parsed.push({ date, close, high, low });
  }
  if (parsed.length < 35) return null;

  // Ensure chronological order if dates parse cleanly
  const d0 = Date.parse(parsed[0].date);
  const dLast = Date.parse(parsed[parsed.length - 1].date);
  if (Number.isFinite(d0) && Number.isFinite(dLast) && d0 > dLast) {
    parsed.reverse();
  }

  const hasOhlc = parsed.filter((p) => p.high !== undefined && p.low !== undefined).length > parsed.length * 0.8;
  const rets: number[] = [];
  for (let i = 1; i < parsed.length; i++) {
    rets.push(Math.log(parsed[i].close / parsed[i - 1].close));
  }
  const n = rets.length;
  const mean = rets.reduce((a, b) => a + b, 0) / n;
  const varD = rets.reduce((a, b) => a + (b - mean) * (b - mean), 0) / Math.max(n - 1, 1);
  const stdD = Math.sqrt(Math.max(varD, 1e-12));
  const annualVolPct = stdD * Math.sqrt(252) * 100;

  // Wilder ATR(14) (true OHLC when present, close-to-close proxy otherwise)
  let atr = hasOhlc && parsed[0].high !== undefined && parsed[0].low !== undefined
    ? Math.max(parsed[0].high - parsed[0].low, 1e-6)
    : Math.abs(parsed[1].close - parsed[0].close);
  for (let i = 1; i < parsed.length; i++) {
    const prevC = parsed[i - 1].close;
    const tr =
      hasOhlc && parsed[i].high !== undefined && parsed[i].low !== undefined
        ? Math.max(
            parsed[i].high! - parsed[i].low!,
            Math.abs(parsed[i].high! - prevC),
            Math.abs(parsed[i].low! - prevC),
          )
        : Math.abs(parsed[i].close - prevC);
    atr = (1 - 1 / 14) * atr + (1 / 14) * tr;
  }
  const lastClose = parsed[parsed.length - 1].close;
  const atr14Pct = (atr / Math.max(lastClose, 1e-6)) * 100;

  // Max Drawdown
  let peak = parsed[0].close;
  let maxDd = 0;
  for (const p of parsed) {
    if (p.close > peak) peak = p.close;
    const dd = (p.close - peak) / peak;
    if (dd < maxDd) maxDd = dd;
  }

  // Wald-Wolfowitz Runs Test around 0
  const signs = rets.map((r) => (r >= 0 ? 1 : -1));
  const nPos = signs.filter((s) => s > 0).length;
  const nNeg = signs.length - nPos;
  let runs = 1;
  for (let i = 1; i < signs.length; i++) {
    if (signs[i] !== signs[i - 1]) runs++;
  }
  const expectedRuns = nPos > 0 && nNeg > 0 ? (2 * nPos * nNeg) / (nPos + nNeg) + 1 : 1;
  const denomVar = (nPos + nNeg) * (nPos + nNeg) * (nPos + nNeg - 1);
  const runsVar =
    denomVar > 0
      ? (2 * nPos * nNeg * (2 * nPos * nNeg - nPos - nNeg)) / denomVar
      : 1;
  const runsZ = runsVar > 1e-9 ? (runs - expectedRuns) / Math.sqrt(runsVar) : 0;
  const runsPVal = 2 * (1 - normCdf(Math.abs(runsZ)));

  // Threshold AR(1) / asAR(1) conditioned on sign of r_{t-1}
  const xp: number[] = [];
  const yp: number[] = [];
  const xn: number[] = [];
  const yn: number[] = [];
  for (let i = 1; i < rets.length; i++) {
    if (rets[i - 1] >= 0) {
      xp.push(rets[i - 1]);
      yp.push(rets[i]);
    } else {
      xn.push(rets[i - 1]);
      yn.push(rets[i]);
    }
  }
  const posFit = olsSlope(xp, yp);
  const negFit = olsSlope(xn, yn);
  const phi1Pos = Number(Math.max(-0.4, Math.min(0.4, posFit.slope)).toFixed(4));
  const phi1Neg = Number(Math.max(-0.4, Math.min(0.4, negFit.slope)).toFixed(4));
  const sig1Pos = Number(Math.max(0.0005, posFit.residStd).toFixed(4));
  const sig1Neg = Number(Math.max(0.0005, negFit.residStd).toFixed(4));

  // Tail Expected Shortfall at 95% (loss side)
  const losses = rets.map((r) => -r).sort((a, b) => a - b);
  const qIdx = Math.floor(losses.length * 0.95);
  const tail = losses.slice(qIdx);
  const es95 = tail.length > 0 ? tail.reduce((a, b) => a + b, 0) / tail.length : 0;
  const es95Pct = es95 * 100;
  const es95Atr = es95 / Math.max(atr14Pct / 100, 1e-4);

  // Regime persistence proxy using rolling 20-day volatility vs median
  const rollVols: number[] = [];
  for (let i = 20; i <= rets.length; i++) {
    const win = rets.slice(i - 20, i);
    const mw = win.reduce((a, b) => a + b, 0) / win.length;
    const vw = win.reduce((a, b) => a + (b - mw) * (b - mw), 0) / win.length;
    rollVols.push(Math.sqrt(vw));
  }
  const sortedVol = [...rollVols].sort((a, b) => a - b);
  const medVol = sortedVol[Math.floor(sortedVol.length / 2)] ?? stdD;
  const states = rollVols.map((v) => (v <= medVol * 1.15 ? 1 : 0)); // 1 = calm/trend, 0 = stress
  let stayCalm = 0;
  let totalCalm = 0;
  let calmSum = 0;
  let calmCnt = 0;
  let stressSum = 0;
  let stressCnt = 0;
  for (let i = 0; i < states.length; i++) {
    if (states[i] === 1) {
      calmSum += rollVols[i];
      calmCnt++;
      if (i + 1 < states.length) {
        totalCalm++;
        if (states[i + 1] === 1) stayCalm++;
      }
    } else {
      stressSum += rollVols[i];
      stressCnt++;
    }
  }
  const p11Approx = totalCalm > 5 ? Math.max(0.7, Math.min(0.99, stayCalm / totalCalm)) : 0.92;
  const kappaSigma =
    calmCnt > 0 && stressCnt > 0
      ? Math.max(1.0, Math.min(3.0, stressSum / stressCnt / Math.max(calmSum / calmCnt, 1e-6)))
      : 1.5;

  const asArVerdict =
    runsZ < -1.96
      ? 'PERSISTENCIA_SIGNIFICATIVA'
      : runsZ > 1.96
        ? 'REVERSION_SIGNIFICATIVA'
        : Math.abs(phi1Neg) > Math.abs(phi1Pos) + 0.05
          ? 'LEVERAGE_ASIMETRICO'
          : 'RUIDO_MIXTO';

  return {
    label,
    nObs: parsed.length,
    startDate: parsed[0].date,
    endDate: parsed[parsed.length - 1].date,
    lastClose,
    annualVolPct,
    atr14Pct,
    hasOhlc,
    runsObserved: runs,
    runsExpected: expectedRuns,
    runsZ,
    runsPVal,
    phi1Pos,
    phi1Neg,
    sig1Pos,
    sig1Neg,
    kappaSigma,
    es95Pct,
    es95Atr,
    maxDdPct: maxDd * 100,
    p11Approx,
    asArVerdict,
  };
}

