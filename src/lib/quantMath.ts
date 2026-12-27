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
