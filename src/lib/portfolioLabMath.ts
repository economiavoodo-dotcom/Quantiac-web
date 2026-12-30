// Client-side quantitative portfolio weighting, covariance cleaning,
// pre-delivery diagnostics, and multi-platform export generators.

import { M6_M7_POSITIONS } from '../data/quanticData';
import { parseCsvObjects } from './quantMath';

export type CovEstimatorId = 'ledoit_wolf' | 'rmt' | 'tyler' | 'sample';

export type AllocMethodId =
  | 'michaud_m6'
  | 'hrp'
  | 'erc'
  | 'cvar'
  | 'cdar'
  | 'black_litterman';

export type ExportPlatformId = 'quantiacs' | 'worldquant_brain' | 'csv_generic';

export interface ReturnsMatrix {
  sourceLabel: string;
  isIllustrative: boolean;
  tickers: string[];
  sectors: string[];
  dates: string[];
  returns: number[][]; // T x N daily log returns
  baselineWeights: number[]; // length N (sums to ~1)
  viewsAnnual: number[]; // length N (expected annual return views)
}

export interface MethodResult {
  id: AllocMethodId;
  label: string;
  shortLabel: string;
  description: string;
  weights: number[]; // length N, sums to targetExposure
  rcPct: number[]; // relative risk contribution (sums to 1)
  mrcAnnualPct: number[]; // marginal risk contribution annualized %
  volAnnualPct: number;
  stressVolAnnualPct: number;
  expectedRetAnnualPct: number;
  cvar95DailyPct: number;
  cdar95Pct: number;
  enb: number;
  maxWeightPct: number;
  turnoverL1Pct: number; // sum |w - w_ref| * 100
  condSigma: number;
  hhiConcentration: number;
}

export interface EigenSpectrum {
  index: number;
  sample: number;
  cleaned: number;
  mpUpper: number;
}

export interface LabEvaluation {
  covEstimator: CovEstimatorId;
  condSample: number;
  condCleaned: number;
  mpUpper: number;
  eigenSpectrum: EigenSpectrum[];
  methods: MethodResult[];
  corrMatrix: number[][];
}

// ---------------------------------------------------------------------------
// Matrix & linear algebra helpers (pure TypeScript, no external deps)
// ---------------------------------------------------------------------------

function zeros(n: number, m: number): number[][] {
  return Array.from({ length: n }, () => new Array(m).fill(0));
}

function eye(n: number): number[][] {
  const M = zeros(n, n);
  for (let i = 0; i < n; i++) M[i][i] = 1;
  return M;
}

function cloneMat(A: number[][]): number[][] {
  return A.map((row) => row.slice());
}

function symmetrize(A: number[][]): number[][] {
  const n = A.length;
  const out = zeros(n, n);
  for (let i = 0; i < n; i++) {
    for (let j = i; j < n; j++) {
      const v = 0.5 * (A[i][j] + A[j][i]);
      out[i][j] = v;
      out[j][i] = v;
    }
  }
  return out;
}

function matVec(A: number[][], x: number[]): number[] {
  const n = A.length;
  const out = new Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = 0; j < x.length; j++) s += A[i][j] * x[j];
    out[i] = s;
  }
  return out;
}

function matMul(A: number[][], B: number[][]): number[][] {
  const n = A.length;
  const k = B.length;
  const m = B[0]?.length ?? 0;
  const out = zeros(n, m);
  for (let i = 0; i < n; i++) {
    for (let p = 0; p < k; p++) {
      const a = A[i][p];
      if (a === 0) continue;
      for (let j = 0; j < m; j++) out[i][j] += a * B[p][j];
    }
  }
  return out;
}

function dot(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

function trace(A: number[][]): number {
  let s = 0;
  for (let i = 0; i < A.length; i++) s += A[i][i];
  return s;
}

// Gauss-Jordan inverse with small ridge guard
function invertMatrix(A: number[][]): number[][] {
  const n = A.length;
  const aug = A.map((row, i) => [...row, ...eye(n)[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    let maxVal = Math.abs(aug[col][col]);
    for (let r = col + 1; r < n; r++) {
      const val = Math.abs(aug[r][col]);
      if (val > maxVal) {
        maxVal = val;
        pivot = r;
      }
    }
    if (pivot !== col) {
      const tmp = aug[col];
      aug[col] = aug[pivot];
      aug[pivot] = tmp;
    }
    const diag = Math.abs(aug[col][col]) < 1e-12 ? 1e-12 : aug[col][col];
    for (let j = 0; j < 2 * n; j++) aug[col][j] /= diag;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = aug[r][col];
      if (factor === 0) continue;
      for (let j = 0; j < 2 * n; j++) aug[r][j] -= factor * aug[col][j];
    }
  }
  return aug.map((row) => row.slice(n));
}

// Jacobi symmetric eigendecomposition: returns eigenvalues sorted descending & eigenvector matrix V (columns)
function eigenSymmetric(A: number[][], maxSweeps = 60): { vals: number[]; vecs: number[][] } {
  const n = A.length;
  const M = symmetrize(A);
  const V = eye(n);

  for (let sweep = 0; sweep < maxSweeps; sweep++) {
    let p = 0;
    let q = 1;
    let maxOff = 0;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const a = Math.abs(M[i][j]);
        if (a > maxOff) {
          maxOff = a;
          p = i;
          q = j;
        }
      }
    }
    if (maxOff < 1e-10) break;
    const diff = M[q][q] - M[p][p];
    const t =
      Math.abs(M[p][q]) < Math.abs(diff) * 1e-36
        ? M[p][q] / diff
        : Math.sign(diff >= 0 ? 1 : -1) /
          (Math.abs(diff) / (2 * M[p][q]) +
            Math.sqrt(1 + (diff / (2 * M[p][q])) ** 2));
    const c = 1 / Math.sqrt(1 + t * t);
    const s = t * c;
    const tau = s / (1 + c);
    const apq = M[p][q];
    M[p][q] = 0;
    M[q][p] = 0;
    M[p][p] -= t * apq;
    M[q][q] += t * apq;
    for (let r = 0; r < n; r++) {
      if (r === p || r === q) continue;
      const mrp = M[r][p];
      const mrq = M[r][q];
      M[r][p] = mrp - s * (mrq + tau * mrp);
      M[p][r] = M[r][p];
      M[r][q] = mrq + s * (mrp - tau * mrq);
      M[q][r] = M[r][q];
    }
    for (let r = 0; r < n; r++) {
      const vrp = V[r][p];
      const vrq = V[r][q];
      V[r][p] = vrp - s * (vrq + tau * vrp);
      V[r][q] = vrq + s * (vrp - tau * vrq);
    }
  }

  const pairs = Array.from({ length: n }, (_, i) => ({
    val: M[i][i],
    col: V.map((row) => row[i]),
  })).sort((a, b) => b.val - a.val);

  const vals = pairs.map((x) => x.val);
  const vecs = zeros(n, n);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) vecs[i][j] = pairs[j].col[i];
  }
  return { vals, vecs };
}

function covToCorr(S: number[][]): { corr: number[][]; sd: number[] } {
  const n = S.length;
  const sd = Array.from({ length: n }, (_, i) => Math.sqrt(Math.max(S[i][i], 1e-12)));
  const corr = zeros(n, n);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      corr[i][j] = i === j ? 1 : Math.max(-0.999, Math.min(0.999, S[i][j] / (sd[i] * sd[j])));
    }
  }
  return { corr, sd };
}

function corrToCov(corr: number[][], sd: number[]): number[][] {
  const n = corr.length;
  const S = zeros(n, n);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) S[i][j] = corr[i][j] * sd[i] * sd[j];
  }
  return symmetrize(S);
}

function ensurePsd(S: number[][], floor = 1e-8): number[][] {
  const { vals, vecs } = eigenSymmetric(S);
  const minVal = vals[vals.length - 1] ?? 0;
  if (minVal >= floor) return symmetrize(S);
  const n = S.length;
  const out = cloneMat(S);
  const lift = floor - minVal;
  for (let i = 0; i < n; i++) out[i][i] += lift;
  void vecs;
  return symmetrize(out);
}

function projBoxedSimplex(v: number[], cap: number, targetSum: number): number[] {
  const n = v.length;
  const maxTotal = cap * n;
  const ts = Math.max(0, Math.min(targetSum, maxTotal));
  if (ts <= 1e-12) return new Array(n).fill(0);
  if (Math.abs(ts - maxTotal) <= 1e-12) return new Array(n).fill(cap);
  let lo = Math.min(...v) - cap - 1;
  let hi = Math.max(...v) + 1;
  for (let it = 0; it < 55; it++) {
    const mid = 0.5 * (lo + hi);
    let s = 0;
    for (let i = 0; i < n; i++) s += Math.max(0, Math.min(cap, v[i] - mid));
    if (Math.abs(s - ts) < 1e-9) {
      return v.map((x) => Math.max(0, Math.min(cap, x - mid)));
    }
    if (s > ts) lo = mid;
    else hi = mid;
  }
  const lam = 0.5 * (lo + hi);
  return v.map((x) => Math.max(0, Math.min(cap, x - lam)));
}

function conditionNumber(S: number[][]): number {
  const { vals } = eigenSymmetric(S);
  const maxV = Math.max(vals[0] ?? 1e-10, 1e-10);
  const minV = Math.max(vals[vals.length - 1] ?? 1e-10, 1e-10);
  return maxV / minV;
}

// ---------------------------------------------------------------------------
// Covariance estimators (Sample, Ledoit-Wolf, RMT Marčenko-Pastur, Tyler)
// ---------------------------------------------------------------------------

function sampleCov(returns: number[][]): { cov: number[][]; centered: number[][] } {
  const T = returns.length;
  const N = returns[0].length;
  const means = new Array(N).fill(0);
  for (let t = 0; t < T; t++) {
    for (let j = 0; j < N; j++) means[j] += returns[t][j];
  }
  for (let j = 0; j < N; j++) means[j] /= T;
  const centered = returns.map((row) => row.map((v, j) => v - means[j]));
  const S = zeros(N, N);
  for (let t = 0; t < T; t++) {
    const r = centered[t];
    for (let i = 0; i < N; i++) {
      for (let j = i; j < N; j++) S[i][j] += r[i] * r[j];
    }
  }
  const denom = Math.max(T - 1, 1);
  for (let i = 0; i < N; i++) {
    for (let j = i; j < N; j++) {
      S[i][j] /= denom;
      S[j][i] = S[i][j];
    }
  }
  return { cov: symmetrize(S), centered };
}

function ledoitWolfConstCorr(returns: number[][]): number[][] {
  const T = returns.length;
  const N = returns[0].length;
  const { cov: S, centered } = sampleCov(returns);
  const { corr, sd } = covToCorr(S);
  let sumOff = 0;
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) if (i !== j) sumOff += corr[i][j];
  }
  const rBar = Math.max(-0.5, Math.min(0.99, sumOff / Math.max(N * (N - 1), 1)));
  const F = zeros(N, N);
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) F[i][j] = i === j ? S[i][i] : rBar * sd[i] * sd[j];
  }
  let phiHat = 0;
  let gammaHat = 0;
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      let s2 = 0;
      for (let t = 0; t < T; t++) {
        const prod = centered[t][i] * centered[t][j];
        const diff = prod - S[i][j];
        s2 += diff * diff;
      }
      phiHat += s2 / Math.max(T, 1);
      const fg = F[i][j] - S[i][j];
      gammaHat += fg * fg;
    }
  }
  const delta = Math.max(0, Math.min(1, phiHat / Math.max(T, 1) / Math.max(gammaHat, 1e-12)));
  const out = zeros(N, N);
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) out[i][j] = (1 - delta) * S[i][j] + delta * F[i][j];
  }
  return ensurePsd(out);
}

function rmtCleanCov(returns: number[][]): { cov: number[][]; mpUpper: number } {
  const T = returns.length;
  const N = returns[0].length;
  const { cov: S } = sampleCov(returns);
  const { corr, sd } = covToCorr(S);
  const { vals, vecs } = eigenSymmetric(corr);
  const q = Math.max(T / Math.max(N, 1), 1.05);
  const mpUpper = (1 + Math.sqrt(1 / q)) ** 2;

  const noiseVals = vals.filter((v) => v <= mpUpper);
  const signalCount = vals.length - noiseVals.length;
  const noiseMean =
    noiseVals.length > 0 && signalCount >= 1
      ? Math.max(noiseVals.reduce((a, b) => a + b, 0) / noiseVals.length, 1e-4)
      : 1e-4;
  let cleanedVals = vals.map((v) => (v <= mpUpper && signalCount >= 1 ? noiseMean : Math.max(v, 1e-4)));
  const sumVals = cleanedVals.reduce((a, b) => a + b, 0);
  cleanedVals = cleanedVals.map((v) => (v * N) / Math.max(sumVals, 1e-8));

  const diag = zeros(N, N);
  for (let i = 0; i < N; i++) diag[i][i] = cleanedVals[i];
  const vecsT = zeros(N, N);
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) vecsT[i][j] = vecs[j][i];
  const corrRaw = matMul(matMul(vecs, diag), vecsT);
  const { corr: corrClean } = covToCorr(corrRaw);
  return { cov: ensurePsd(corrToCov(corrClean, sd)), mpUpper };
}

function tylerCov(returns: number[][], shrink = 0.15, maxIter = 30): number[][] {
  const T = returns.length;
  const N = returns[0].length;
  const { cov: S, centered } = sampleCov(returns);
  const { sd } = covToCorr(S);
  const trScale = Math.max(trace(S) / N, 1e-10);
  let M = S.map((row, i) => row.map((v, j) => v / trScale + (i === j ? 1e-4 : 0)));
  let mTr = Math.max(trace(M) / N, 1e-10);
  M = M.map((row) => row.map((v) => v / mTr));

  for (let it = 0; it < maxIter; it++) {
    const Minv = invertMatrix(M);
    const Mnew = zeros(N, N);
    for (let t = 0; t < T; t++) {
      const r = centered[t];
      const qVal = Math.max(dot(r, matVec(Minv, r)), 1e-10);
      const w = N / qVal;
      for (let i = 0; i < N; i++) {
        for (let j = i; j < N; j++) Mnew[i][j] += w * r[i] * r[j];
      }
    }
    for (let i = 0; i < N; i++) {
      for (let j = i; j < N; j++) {
        const val = (1 - shrink) * (Mnew[i][j] / T) + (i === j ? shrink : 0);
        Mnew[i][j] = val;
        Mnew[j][i] = val;
      }
    }
    mTr = Math.max(trace(Mnew) / N, 1e-10);
    let diff = 0;
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        Mnew[i][j] /= mTr;
        diff += (Mnew[i][j] - M[i][j]) ** 2;
      }
    }
    M = Mnew;
    if (Math.sqrt(diff) < 1e-4) break;
  }
  const { corr } = covToCorr(M);
  return ensurePsd(corrToCov(corr, sd));
}

// ---------------------------------------------------------------------------
// Portfolio weighting engines
// ---------------------------------------------------------------------------

function solveHrp(Sigma: number[][], cap: number, targetSum: number): number[] {
  const N = Sigma.length;
  if (N <= 1) return [targetSum];
  const { corr } = covToCorr(Sigma);
  const dist = zeros(N, N);
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) dist[i][j] = i === j ? 0 : Math.sqrt(Math.max(0.5 * (1 - corr[i][j]), 0));
  }

  let clusters: number[][] = Array.from({ length: N }, (_, i) => [i]);
  while (clusters.length > 1) {
    let bestD = Infinity;
    let bi = 0;
    let bj = 1;
    for (let i = 0; i < clusters.length; i++) {
      for (let j = i + 1; j < clusters.length; j++) {
        let minD = Infinity;
        for (const a of clusters[i]) {
          for (const b of clusters[j]) if (dist[a][b] < minD) minD = dist[a][b];
        }
        if (minD < bestD) {
          bestD = minD;
          bi = i;
          bj = j;
        }
      }
    }
    const merged = [...clusters[bi], ...clusters[bj]];
    clusters = clusters.filter((_, idx) => idx !== bi && idx !== bj);
    clusters.push(merged);
  }
  const order = clusters[0];
  const w = new Array(N).fill(1);
  const queue: number[][] = [order];

  const clusterVar = (idxs: number[]): number => {
    const ivp = idxs.map((i) => 1 / Math.max(Sigma[i][i], 1e-10));
    const s = ivp.reduce((a, b) => a + b, 0);
    const vn = ivp.map((x) => x / s);
    let q = 0;
    for (let a = 0; a < idxs.length; a++) {
      for (let b = 0; b < idxs.length; b++) q += vn[a] * Sigma[idxs[a]][idxs[b]] * vn[b];
    }
    return q;
  };

  while (queue.length > 0) {
    const sub = queue.shift()!;
    if (sub.length <= 1) continue;
    const mid = Math.floor(sub.length / 2);
    const left = sub.slice(0, mid);
    const right = sub.slice(mid);
    const vl = clusterVar(left);
    const vr = clusterVar(right);
    const alpha = 1 - vl / Math.max(vl + vr, 1e-12);
    for (const i of left) w[i] *= alpha;
    for (const i of right) w[i] *= 1 - alpha;
    queue.push(left, right);
  }
  const s = w.reduce((a, b) => a + b, 0);
  return projBoxedSimplex(w.map((x) => (x / Math.max(s, 1e-12)) * targetSum), cap, targetSum);
}

function solveErc(Sigma: number[][], cap: number, targetSum: number): number[] {
  const N = Sigma.length;
  let w = Array.from({ length: N }, (_, i) => 1 / Math.sqrt(Math.max(Sigma[i][i], 1e-10)));
  let s = w.reduce((a, b) => a + b, 0);
  w = w.map((x) => x / s);
  for (let it = 0; it < 200; it++) {
    const Sw = matVec(Sigma, w);
    const portVar = Math.max(dot(w, Sw), 1e-12);
    const targetRc = portVar / N;
    const wNew = w.map((wi, i) => {
      const rc = Math.max(wi * Sw[i], 1e-12);
      const ratio = Math.max(0.25, Math.min(4.0, Math.sqrt(targetRc / rc)));
      return wi * ratio;
    });
    const sn = wNew.reduce((a, b) => a + b, 0);
    let diff = 0;
    for (let i = 0; i < N; i++) {
      const wn = wNew[i] / sn;
      diff += (wn - w[i]) ** 2;
      w[i] = 0.5 * w[i] + 0.5 * wn;
    }
    if (Math.sqrt(diff) < 1e-6) break;
  }
  s = w.reduce((a, b) => a + b, 0);
  return projBoxedSimplex(w.map((x) => (x / Math.max(s, 1e-12)) * targetSum), cap, targetSum);
}

function solveMeanCvar(
  returns: number[][],
  muAnnual: number[],
  cap: number,
  targetSum: number,
  riskAversion: number,
): number[] {
  const T = returns.length;
  const N = muAnnual.length;
  let w = projBoxedSimplex(new Array(N).fill(targetSum / N), cap, targetSum);
  let bestW = w.slice();
  let bestObj = -Infinity;
  const alpha = 0.95;

  for (let it = 0; it < 95; it++) {
    const losses = returns.map((r) => -dot(r, w));
    const sorted = losses.slice().sort((a, b) => a - b);
    const qIdx = Math.min(T - 1, Math.floor(alpha * T));
    const varQ = sorted[qIdx];
    const gradCvar = new Array(N).fill(0);
    let tailSum = 0;
    let tailCnt = 0;
    for (let t = 0; t < T; t++) {
      if (losses[t] >= varQ) {
        tailSum += losses[t];
        tailCnt++;
        for (let j = 0; j < N; j++) gradCvar[j] -= returns[t][j];
      }
    }
    if (tailCnt === 0) tailCnt = 1;
    for (let j = 0; j < N; j++) gradCvar[j] = (gradCvar[j] / tailCnt) * Math.sqrt(252);
    const cvarAnn = (tailSum / tailCnt) * Math.sqrt(252);
    const obj = dot(muAnnual, w) - riskAversion * 0.45 * cvarAnn;
    if (obj > bestObj) {
      bestObj = obj;
      bestW = w.slice();
    }
    const step = 0.14 / Math.sqrt(it + 1);
    const next = w.map((wi, j) => wi + step * (muAnnual[j] - riskAversion * 0.45 * gradCvar[j]));
    w = projBoxedSimplex(next, cap, targetSum);
  }
  return bestW;
}

function solveMeanCdar(
  returns: number[][],
  muAnnual: number[],
  cap: number,
  targetSum: number,
  riskAversion: number,
): number[] {
  const T = returns.length;
  const N = muAnnual.length;
  let w = projBoxedSimplex(new Array(N).fill(targetSum / N), cap, targetSum);
  let bestW = w.slice();
  let bestObj = -Infinity;
  const alpha = 0.95;

  for (let it = 0; it < 70; it++) {
    const cum: number[] = new Array(T).fill(0);
    const peakIdx: number[] = new Array(T).fill(0);
    const dds: number[] = new Array(T).fill(0);
    let acc = 0;
    let peak = 0;
    let pIdx = 0;
    for (let t = 0; t < T; t++) {
      acc += dot(returns[t], w);
      cum[t] = acc;
      if (acc >= peak) {
        peak = acc;
        pIdx = t;
      }
      peakIdx[t] = pIdx;
      dds[t] = peak - acc;
    }
    const sortedDd = dds.slice().sort((a, b) => a - b);
    const qDd = sortedDd[Math.min(T - 1, Math.floor(alpha * T))];
    const gradDd = new Array(N).fill(0);
    let ddSum = 0;
    let cnt = 0;
    for (let t = 0; t < T; t++) {
      if (dds[t] >= qDd) {
        ddSum += dds[t];
        cnt++;
        for (let k = peakIdx[t] + 1; k <= t; k++) {
          for (let j = 0; j < N; j++) gradDd[j] -= returns[k][j];
        }
      }
    }
    if (cnt === 0) cnt = 1;
    const cdar = ddSum / cnt;
    for (let j = 0; j < N; j++) gradDd[j] /= cnt;
    const obj = dot(muAnnual, w) - riskAversion * 0.65 * cdar;
    if (obj > bestObj) {
      bestObj = obj;
      bestW = w.slice();
    }
    const step = 0.12 / Math.sqrt(it + 1);
    const next = w.map((wi, j) => wi + step * (muAnnual[j] - riskAversion * 0.65 * gradDd[j]));
    w = projBoxedSimplex(next, cap, targetSum);
  }
  return bestW;
}

function solveBlackLitterman(
  SigmaAnnual: number[][],
  muViewsAnnual: number[],
  wPrior: number[],
  cap: number,
  targetSum: number,
  riskAversion: number,
  tau = 0.05,
): number[] {
  const N = SigmaAnnual.length;
  const pi = matVec(SigmaAnnual, wPrior).map((x) => riskAversion * x);
  const tauS = SigmaAnnual.map((row) => row.map((v) => v * tau));
  const Omega = zeros(N, N);
  for (let i = 0; i < N; i++) Omega[i][i] = Math.max(tauS[i][i], 1e-6);
  const tauSInv = invertMatrix(ensurePsd(tauS, 1e-6));
  const omegaInv = invertMatrix(Omega);
  const sumInv = tauSInv.map((row, i) => row.map((v, j) => v + omegaInv[i][j]));
  const rhsA = matVec(tauSInv, pi);
  const rhsB = matVec(omegaInv, muViewsAnnual);
  const rhs = rhsA.map((v, i) => v + rhsB[i]);
  const muBl = matVec(invertMatrix(sumInv), rhs);

  // Projected gradient ascent on BL posterior mean-variance utility
  let w = projBoxedSimplex(wPrior.map((x) => x * targetSum), cap, targetSum);
  for (let it = 0; it < 120; it++) {
    const Sw = matVec(SigmaAnnual, w);
    const step = 0.25 / Math.sqrt(it + 1);
    const next = w.map((wi, i) => wi + step * (muBl[i] - riskAversion * Sw[i]));
    w = projBoxedSimplex(next, cap, targetSum);
  }
  return w;
}

// ---------------------------------------------------------------------------
// Pre-delivery diagnostics (ENB, MRC/CRC, stress correlation, CVaR/CDaR)
// ---------------------------------------------------------------------------

function computeEnb(w: number[], Sigma: number[][]): number {
  const { vals, vecs } = eigenSymmetric(Sigma);
  const portVar = Math.max(dot(w, matVec(Sigma, w)), 1e-12);
  const p: number[] = [];
  let sumP = 0;
  for (let k = 0; k < vals.length; k++) {
    let load = 0;
    for (let i = 0; i < w.length; i++) load += vecs[i][k] * w[i];
    const pk = Math.max((load * load * Math.max(vals[k], 1e-12)) / portVar, 1e-12);
    p.push(pk);
    sumP += pk;
  }
  let ent = 0;
  for (const pk of p) {
    const pn = pk / sumP;
    ent -= pn * Math.log(pn);
  }
  return Math.exp(ent);
}

function empiricalTailStats(returns: number[][], w: number[]): { cvar95DailyPct: number; cdar95Pct: number } {
  const T = returns.length;
  const pRets = returns.map((r) => dot(r, w));
  const losses = pRets.map((r) => -r).sort((a, b) => a - b);
  const qIdx = Math.min(T - 1, Math.floor(0.95 * T));
  const tail = losses.slice(qIdx);
  const cvar = tail.length > 0 ? tail.reduce((a, b) => a + b, 0) / tail.length : 0;

  let acc = 0;
  let peak = 0;
  const dds: number[] = [];
  for (let t = 0; t < T; t++) {
    acc += pRets[t];
    if (acc > peak) peak = acc;
    dds.push(peak - acc);
  }
  dds.sort((a, b) => a - b);
  const ddQ = Math.min(T - 1, Math.floor(0.95 * T));
  const ddTail = dds.slice(ddQ);
  const cdar = ddTail.length > 0 ? ddTail.reduce((a, b) => a + b, 0) / ddTail.length : 0;
  return { cvar95DailyPct: cvar * 100, cdar95Pct: cdar * 100 };
}

function buildDiagnostics(
  id: AllocMethodId,
  label: string,
  shortLabel: string,
  description: string,
  weights: number[],
  wRef: number[],
  SigmaDaily: number[][],
  returns: number[][],
  viewsAnnual: number[],
  stressCorr: number,
  condSigma: number,
): MethodResult {
  const N = weights.length;
  const Sw = matVec(SigmaDaily, weights);
  const portVarDaily = Math.max(dot(weights, Sw), 1e-12);
  const portStdDaily = Math.sqrt(portVarDaily);
  const volAnnualPct = portStdDaily * Math.sqrt(252) * 100;

  const rcRaw = weights.map((wi, i) => Math.max(0, wi * Sw[i]));
  const rcSum = rcRaw.reduce((a, b) => a + b, 0) || 1;
  const rcPct = rcRaw.map((x) => x / rcSum);
  const mrcAnnualPct = Sw.map((s) => (s / portStdDaily) * Math.sqrt(252) * 100);

  // Correlation stress test: blend off-diagonal correlations toward stressCorr
  const { corr, sd } = covToCorr(SigmaDaily);
  const corrStress = zeros(N, N);
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      corrStress[i][j] = i === j ? 1 : 0.4 * corr[i][j] + 0.6 * Math.max(corr[i][j], stressCorr);
    }
  }
  const SStress = corrToCov(corrStress, sd);
  const stressVolAnnualPct = Math.sqrt(Math.max(dot(weights, matVec(SStress, weights)), 1e-12)) * Math.sqrt(252) * 100;

  const { cvar95DailyPct, cdar95Pct } = empiricalTailStats(returns, weights);
  const expectedRetAnnualPct = dot(weights, viewsAnnual) * 100;
  const enb = computeEnb(weights, SigmaDaily);
  const maxWeightPct = Math.max(...weights) * 100;
  const turnoverL1Pct = weights.reduce((s, wi, i) => s + Math.abs(wi - (wRef[i] ?? 0)), 0) * 100;
  const wSum = weights.reduce((a, b) => a + b, 0) || 1;
  const hhiConcentration = weights.reduce((s, wi) => s + (wi / wSum) ** 2, 0);

  return {
    id,
    label,
    shortLabel,
    description,
    weights,
    rcPct,
    mrcAnnualPct,
    volAnnualPct,
    stressVolAnnualPct,
    expectedRetAnnualPct,
    cvar95DailyPct,
    cdar95Pct,
    enb,
    maxWeightPct,
    turnoverL1Pct,
    condSigma,
    hhiConcentration,
  };
}

// ---------------------------------------------------------------------------
// Deterministic illustrative matrix anchored to the 15 real M6 tickers
// (used only until user uploads their own returns CSV)
// ---------------------------------------------------------------------------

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

function boxMuller(rng: () => number): number {
  const u1 = Math.max(rng(), 1e-12);
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

export function buildDefaultM6ReturnsMatrix(): ReturnsMatrix {
  const rng = mulberry32(20261218);
  const tickers = M6_M7_POSITIONS.map((p) => p.ticker);
  const sectors = M6_M7_POSITIONS.map((p) => p.sector);
  const rawW = M6_M7_POSITIONS.map((p) => p.targetWeight);
  const sumW = rawW.reduce((a, b) => a + b, 0);
  const baselineWeights = rawW.map((w) => w / sumW);

  // Calibrated annual vol proxy per asset derived from M6 rcPct/weight & beta profile
  const assetVols = M6_M7_POSITIONS.map((p) => {
    const ratio = p.rcPct / Math.max(p.targetWeight, 0.01);
    const base = p.sector === 'Salud' ? 0.22 : p.sector === 'Servicios de comunicación' ? 0.31 : 0.19;
    return Math.max(0.14, Math.min(0.36, base * Math.sqrt(ratio)));
  });

  // Sector latent factors + market factor + heavy-tail Student-t-like scaling
  const uniqueSectors = Array.from(new Set(sectors));
  const sectorIdx = sectors.map((s) => uniqueSectors.indexOf(s));
  const T = 252;
  const N = tickers.length;
  const returns: number[][] = [];
  const dates: string[] = [];
  const baseViews = M6_M7_POSITIONS.map((p) =>
    Number((0.065 + Math.max(0, Math.min(0.08, p.deltaJ * 0.032))).toFixed(4)),
  );

  const start = new Date('2025-12-18T00:00:00Z');
  for (let t = 0; t < T; t++) {
    const d = new Date(start.getTime() + t * 86400000 * 1.44);
    dates.push(d.toISOString().slice(0, 10));
    // Occasional volatility burst to showcase Tyler, CVaR and CDaR differentiation
    const tailScale = rng() < 0.06 ? 2.15 : 1.0;
    const mkt = boxMuller(rng);
    const secShocks = uniqueSectors.map(() => boxMuller(rng));
    const row = new Array(N).fill(0);
    for (let j = 0; j < N; j++) {
      const idio = boxMuller(rng);
      const muD = baseViews[j] / 252;
      const sigmaD = assetVols[j] / Math.sqrt(252);
      const rawZ = 0.52 * mkt + 0.38 * secShocks[sectorIdx[j]] + 0.76 * idio;
      row[j] = muD + sigmaD * rawZ * tailScale;
    }
    returns.push(row);
  }

  return {
    sourceLabel: 'Panel ilustrativo calibrado (15 activos M6 · 252 sesiones)',
    isIllustrative: true,
    tickers,
    sectors,
    dates,
    returns,
    baselineWeights,
    viewsAnnual: baseViews,
  };
}

// Parse wide CSV (date, TICKER1, TICKER2, ...) accepting either prices or returns
export function parseWideReturnsCsv(text: string, filename: string): ReturnsMatrix | null {
  const rows = parseCsvObjects(text);
  if (rows.length < 30) return null;
  const headers = Object.keys(rows[0]);
  const dateCol = headers.find((h) => ['date', 'fecha', 'time', 'timestamp'].includes(h.toLowerCase())) ?? headers[0];
  const assetCols = headers.filter((h) => h !== dateCol).slice(0, 25);
  if (assetCols.length < 3) return null;

  const matrix: number[][] = [];
  const dates: string[] = [];
  for (const r of rows) {
    const vals = assetCols.map((c) => Number(String(r[c] ?? '').replace(/[$,%\s]/g, '')));
    if (vals.every((v) => Number.isFinite(v))) {
      matrix.push(vals);
      dates.push(String(r[dateCol] ?? `#${matrix.length}`));
    }
  }
  if (matrix.length < 30) return null;

  // Detect if series are prices (all positive & median > 1) vs already returns
  const flatAbsMed =
    matrix
      .slice(0, 20)
      .flat()
      .map((x) => Math.abs(x))
      .sort((a, b) => a - b)[10] ?? 0;
  const isPrices = flatAbsMed > 0.5 && matrix.every((row) => row.every((v) => v > 0));

  const returns: number[][] = [];
  const retDates: string[] = [];
  if (isPrices) {
    for (let t = 1; t < matrix.length; t++) {
      returns.push(matrix[t].map((v, j) => Math.log(v / matrix[t - 1][j])));
      retDates.push(dates[t]);
    }
  } else {
    for (let t = 0; t < matrix.length; t++) {
      returns.push(matrix[t]);
      retDates.push(dates[t]);
    }
  }

  const N = assetCols.length;
  const baselineWeights = new Array(N).fill(1 / N);
  const viewsAnnual = assetCols.map((_, j) => {
    const m = returns.reduce((s, row) => s + row[j], 0) / returns.length;
    return Math.max(-0.2, Math.min(0.4, m * 252));
  });

  return {
    sourceLabel: `CSV local: ${filename} (${N} activos · ${returns.length} sesiones${isPrices ? ' · log-retornos' : ''})`,
    isIllustrative: false,
    tickers: assetCols,
    sectors: assetCols.map((t) => M6_M7_POSITIONS.find((p) => p.ticker === t)?.sector ?? 'CSV'),
    dates: retDates,
    returns,
    baselineWeights,
    viewsAnnual,
  };
}

// ---------------------------------------------------------------------------
// Full side-by-side evaluator
// ---------------------------------------------------------------------------

export function evaluatePortfolioLab(
  data: ReturnsMatrix,
  covEstimator: CovEstimatorId,
  maxWeightCap: number,
  cashReserve: number,
  riskAversion: number,
  stressCorr: number,
): LabEvaluation {
  const targetSum = Math.max(0.1, 1 - cashReserve);
  const { cov: SSample } = sampleCov(data.returns);
  const { corr: corrSample } = covToCorr(SSample);
  const eigSample = eigenSymmetric(corrSample).vals;

  const q = Math.max(data.returns.length / Math.max(data.tickers.length, 1), 1.05);
  const mpUpper = (1 + Math.sqrt(1 / q)) ** 2;

  let SClean: number[][];
  if (covEstimator === 'rmt') {
    SClean = rmtCleanCov(data.returns).cov;
  } else if (covEstimator === 'tyler') {
    SClean = tylerCov(data.returns);
  } else if (covEstimator === 'sample') {
    SClean = ensurePsd(SSample);
  } else {
    SClean = ledoitWolfConstCorr(data.returns);
  }

  const { corr: corrClean } = covToCorr(SClean);
  const eigClean = eigenSymmetric(corrClean).vals;
  const condSample = conditionNumber(ensurePsd(SSample));
  const condCleaned = conditionNumber(SClean);

  const eigenSpectrum: EigenSpectrum[] = eigSample.map((sv, i) => ({
    index: i + 1,
    sample: Number(sv.toFixed(3)),
    cleaned: Number((eigClean[i] ?? 0).toFixed(3)),
    mpUpper: Number(mpUpper.toFixed(3)),
  }));

  const SigmaAnnual = SClean.map((row) => row.map((v) => v * 252));
  const wRef = projBoxedSimplex(
    data.baselineWeights.map((w) => w * targetSum),
    maxWeightCap,
    targetSum,
  );
  const wHrp = solveHrp(SClean, maxWeightCap, targetSum);
  const wErc = solveErc(SClean, maxWeightCap, targetSum);
  const wCvar = solveMeanCvar(data.returns, data.viewsAnnual, maxWeightCap, targetSum, riskAversion);
  const wCdar = solveMeanCdar(data.returns, data.viewsAnnual, maxWeightCap, targetSum, riskAversion);
  const wBl = solveBlackLitterman(
    SigmaAnnual,
    data.viewsAnnual,
    data.baselineWeights,
    maxWeightCap,
    targetSum,
    riskAversion,
  );

  const methods: MethodResult[] = [
    buildDiagnostics(
      'michaud_m6',
      'Michaud REF (Snapshot M6)',
      'Michaud M6',
      'Frontera remuestreada elíptica bajo colapso GMVP (línea base de M6).',
      wRef,
      wRef,
      SClean,
      data.returns,
      data.viewsAnnual,
      stressCorr,
      condCleaned,
    ),
    buildDiagnostics(
      'hrp',
      'Hierarchical Risk Parity (HRP)',
      'HRP',
      'Agrupación jerárquica por correlación + bisección recursiva sin invertir Σ.',
      wHrp,
      wRef,
      SClean,
      data.returns,
      data.viewsAnnual,
      stressCorr,
      condCleaned,
    ),
    buildDiagnostics(
      'erc',
      'Equal Risk Contribution (ERC)',
      'ERC',
      'Iguala la contribución al riesgo (RC%) de cada activo en la cartera.',
      wErc,
      wRef,
      SClean,
      data.returns,
      data.viewsAnnual,
      stressCorr,
      condCleaned,
    ),
    buildDiagnostics(
      'cvar',
      'Mean–CVaR (Rockafellar–Uryasev)',
      'CVaR',
      'Optimiza directamente la pérdida esperada en el 5% peor de los días.',
      wCvar,
      wRef,
      SClean,
      data.returns,
      data.viewsAnnual,
      stressCorr,
      condCleaned,
    ),
    buildDiagnostics(
      'cdar',
      'Mean–CDaR (Conditional Drawdown)',
      'CDaR',
      'Minimiza el promedio del 5% de caídas máximas acumuladas.',
      wCdar,
      wRef,
      SClean,
      data.returns,
      data.viewsAnnual,
      stressCorr,
      condCleaned,
    ),
    buildDiagnostics(
      'black_litterman',
      'Black–Litterman',
      'B–L',
      'Mezcla el prior de equilibrio con tus vistas ML/fundamentales ponderadas por τΣ.',
      wBl,
      wRef,
      SClean,
      data.returns,
      data.viewsAnnual,
      stressCorr,
      condCleaned,
    ),
  ];

  return {
    covEstimator,
    condSample,
    condCleaned,
    mpUpper,
    eigenSpectrum,
    methods,
    corrMatrix: corrClean,
  };
}

// ---------------------------------------------------------------------------
// Multi-platform export generators
// ---------------------------------------------------------------------------

export function generateQuantiacsSnippet(
  method: MethodResult,
  tickers: string[],
  covEstimator: CovEstimatorId,
  cashReserve: number,
): string {
  const modeMap: Record<AllocMethodId, string> = {
    michaud_m6: 'max_sharpe_mv',
    hrp: 'hrp',
    erc: 'erc',
    cvar: 'cvar',
    cdar: 'cdar',
    black_litterman: 'black_litterman',
  };
  const entries = tickers
    .map((t, i) => `    "${t}": ${(method.weights[i] ?? 0).toFixed(6)},`)
    .join('\n');
  return `# -*- coding: utf-8 -*-
# Quantic Pipeline Studio — Exportación Quantiacs
# Método: ${method.label} | Covarianza: ${covEstimator} | Caja: ${(cashReserve * 100).toFixed(1)}%
# ENB=${method.enb.toFixed(2)} | Vol=${method.volAnnualPct.toFixed(2)}% | CVaR95(1d)=${method.cvar95DailyPct.toFixed(2)}%

import numpy as np
import xarray as xr

ALLOC_MODE = "${modeMap[method.id]}"
COV_ESTIMATOR = "${covEstimator}"
TARGET_WEIGHTS = {
${entries}
}

def strategy(data):
    assets = [str(a) for a in data.coords["asset"].values]
    weights = np.array([TARGET_WEIGHTS.get(a, 0.0) for a in assets], dtype=float)
    return xr.DataArray(weights, coords=[assets], dims=["asset"])
`;
}

export function generateWorldQuantBrainSnippet(
  method: MethodResult,
  tickers: string[],
  covEstimator: CovEstimatorId,
): string {
  const top = tickers
    .map((t, i) => ({ t, w: method.weights[i] ?? 0, rc: method.rcPct[i] ?? 0 }))
    .sort((a, b) => b.w - a.w)
    .slice(0, 6);
  const decay = method.id === 'cdar' || method.id === 'hrp' ? 12 : method.id === 'cvar' ? 10 : 8;
  const neut = method.id === 'erc' || method.id === 'hrp' ? 'SUBINDUSTRY' : 'INDUSTRY';

  const exprCore =
    method.id === 'hrp' || method.id === 'erc'
      ? `group_neutralize(rank(1 / ts_std_dev(returns, 63)), subindustry)`
      : method.id === 'cvar' || method.id === 'cdar'
        ? `group_neutralize(rank(ts_mean(returns, 21) / ts_max(abs(ts_min(returns, 63)), 0.01)), sector)`
        : method.id === 'black_litterman'
          ? `group_neutralize(0.6 * rank(ts_delta(close, 21) / ts_std_dev(returns, 63)) + 0.4 * rank(operating_income / enterprise_value), industry)`
          : `group_neutralize(rank(ts_zscore(close, 42)) * rank(1 / ts_std_dev(returns, 63)), industry)`;

  const comboWeights = top
    .map((item) => `    "${item.t}": ${(item.w / Math.max(method.weights.reduce((a, b) => a + b, 0), 1e-8)).toFixed(4)},`)
    .join('\n');

  return `# WorldQuant BRAIN — Traducción de idea desde ${method.label}
# Nota: BRAIN evalúa expresiones cross-sectional (no pesos fijos de tickers).
# Usa estos pesos únicamente para ponderar tus ALPHAS en un combo / super-alpha.

# 1) Expresión sugerida (Regular Alpha · delay=1 · truncation=0.08 · decay=${decay} · neutralization=${neut})
${exprCore}

# 2) Settings recomendados en el simulador BRAIN
# region: USA | universe: TOP3000 | delay: 1 | decay: ${decay}
# neutralization: ${neut} | truncation: 0.08 | pasteurization: ON | nanHandling: ON
# Diagnóstico local de referencia (${covEstimator}): ENB=${method.enb.toFixed(2)}, Vol=${method.volAnnualPct.toFixed(2)}%, CDaR95=${method.cdar95Pct.toFixed(2)}%

# 3) Referencia de ponderación relativa (Top 6 si lo aplicas como combo de señales)
ALPHA_COMBO_REF = {
${comboWeights}
}
`;
}
