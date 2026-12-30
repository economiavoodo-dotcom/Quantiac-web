import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import { BookOpen, Check, Copy, Download, FileCode2, Plus, Trash2, Upload } from 'lucide-react';
import { M8_ABLATIONS } from '../data/quanticData';
import { downloadCsv } from '../lib/quantMath';
import {
  ASSET_CONTENTS,
  downloadProjectAsset,
  triggerTextDownload,
  type DownloadAssetKey,
} from '../lib/downloadAssets';

interface ExperimentEntry {
  id: string;
  name: string;
  mode: string;
  sharpe: number;
  cagrPct: number;
  maxDdPct: number; // positive magnitude e.g. 15.06
  notes: string;
  isBaseline: boolean;
}

const STORAGE_KEY = 'quantic_m9_experiments_v1';

const M8_BASELINES: ExperimentEntry[] = M8_ABLATIONS.map((a) => ({
  id: `baseline_${a.strategy}`,
  name: a.label,
  mode: 'Referencia M8',
  sharpe: Number(a.sharpeNet.toFixed(4)),
  cagrPct: Number((a.cagr * 100).toFixed(2)),
  maxDdPct: Number((Math.abs(a.maxDd) * 100).toFixed(2)),
  notes: `Snapshot real M8 · Costo ${a.costAnnualBps.toFixed(1)} bps/año`,
  isBaseline: true,
}));

interface PastM9Run extends ExperimentEntry {
  sig?: string;
}

const M9_HISTORIAL_REAL: PastM9Run[] = [
  {
    id: 'm9_v10_precio',
    name: 'M9_v10_SOLO_PRECIO',
    mode: 'Solo precio',
    sharpe: 0.3424,
    cagrPct: 0,
    maxDdPct: 0,
    notes: 'Nasdaq 100 · Solo precio · v1.0 · rotación diaria',
    isBaseline: true,
  },
  {
    id: 'm9_v11_precio',
    name: 'M9_v11_SOLO_PRECIO_FIX',
    mode: 'Solo precio',
    sharpe: 0.3585,
    cagrPct: 8.54,
    maxDdPct: 43.44,
    notes: 'Nasdaq 100 · 2018-01-01 · Solo precio · Ensamble (3) · Mezcla GMVP 35% · rotación 23.08% · 8.8d',
    isBaseline: true,
  },
  {
    id: 'm9_v11_sec',
    name: 'M9_v11_PRECIO_MAS_SEC_FIX',
    mode: 'Precio + SEC',
    sharpe: 0.4168,
    cagrPct: 9.81,
    maxDdPct: 38.67,
    notes: 'Nasdaq 100 · 2018-01-01 · Precio+SEC · Ensamble (3) · Mezcla GMVP 35% · rotación 19.90% · 10.3d',
    isBaseline: true,
  },
  {
    id: 'm9_v12_ens_21d',
    name: 'M9_v12_ENS_MENSUAL_DEF',
    mode: 'Precio + SEC',
    sharpe: 0.7168,
    cagrPct: 16.52,
    maxDdPct: 32.49,
    notes: 'Nasdaq 100 · 2018-01-01 · Ensamble (3) · Mezcla GMVP 35% · rebalanceo 21d · ajuste 35% · ≤25 / 8% · rotación 3.56% · 103d',
    isBaseline: true,
    sig: 'stocks_nasdaq100|2018-01-01|1|ensemble|blend_gmvp|35|21|35|8|25|0.5',
  },
  {
    id: 'm9_v12_ridge_21d',
    name: 'M9_v12_RIDGE_MENSUAL_DEF',
    mode: 'Precio + SEC',
    sharpe: 0.7082,
    cagrPct: 16.43,
    maxDdPct: 32.37,
    notes: 'Nasdaq 100 · 2018-01-01 · Solo Ridge · Mezcla GMVP 35% · rebalanceo 21d · ajuste 35% · ≤25 / 8% · rotación 3.56% · 104d',
    isBaseline: true,
    sig: 'stocks_nasdaq100|2018-01-01|1|ridge|blend_gmvp|35|21|35|8|25|0.5',
  },
  {
    id: 'm9_v12_ridge_5d',
    name: 'M9_v12_RIDGE_SEMANAL_DEF',
    mode: 'Precio + SEC',
    sharpe: 0.5735,
    cagrPct: 13.39,
    maxDdPct: 36.08,
    notes: 'Nasdaq 100 · 2018-01-01 · Solo Ridge · Mezcla GMVP 35% · rebalanceo 5d · ajuste 30% · ≤25 / 8% · rotación 6.37% · 40.6d',
    isBaseline: true,
    sig: 'stocks_nasdaq100|2018-01-01|1|ridge|blend_gmvp|35|5|30|8|25|0.5',
  },
  {
    id: 'm9_v13_ridge_mv_g30_21d',
    name: 'v13_RIDGE_MV_G30_21D',
    mode: 'Precio + SEC',
    sharpe: 0.7525,
    cagrPct: 17.83,
    maxDdPct: 33.79,
    notes: 'Nasdaq 100 · 2018-01-01 · Solo Ridge · Máx. Sharpe (defensa 3.0, freno 1.5×) · rebalanceo 21d · ajuste 35% · ≤25 / 8% · rotación 3.72% · 99.6d',
    isBaseline: true,
    sig: 'stocks_nasdaq100|2018-01-01|1|ridge|max_sharpe_mv|3.0:1.5|21|35|8|25|0.5',
  },
  {
    id: 'm9_v13_ridge_mv_g15_21d',
    name: 'v13_RIDGE_MV_G15_21D',
    mode: 'Precio + SEC',
    sharpe: 0.7476,
    cagrPct: 18.33,
    maxDdPct: 36.36,
    notes: 'Nasdaq 100 · 2018-01-01 · Solo Ridge · Máx. Sharpe (defensa 1.5, freno 1.5×) · rebalanceo 21d · ajuste 35% · ≤25 / 8% · rotación 3.76% · 99.8d',
    isBaseline: true,
    sig: 'stocks_nasdaq100|2018-01-01|1|ridge|max_sharpe_mv|1.5:1.5|21|35|8|25|0.5',
  },
  {
    id: 'm9_v13_ridge_mv_g50_21d',
    name: 'v13_RIDGE_MV_G50_21D',
    mode: 'Precio + SEC',
    sharpe: 0.751,
    cagrPct: 17.23,
    maxDdPct: 31.82,
    notes: 'Nasdaq 100 · 2018-01-01 · Solo Ridge · Máx. Sharpe (defensa 5.0, freno 1.5×) · rebalanceo 21d · ajuste 35% · ≤25 / 8% · rotación 3.69% · 98.9d',
    isBaseline: true,
    sig: 'stocks_nasdaq100|2018-01-01|1|ridge|max_sharpe_mv|5.0:1.5|21|35|8|25|0.5',
  },
  {
    id: 'm9_v13_ridge_mv_g30_42d',
    name: 'v13_RIDGE_MV_G30_42D',
    mode: 'Precio + SEC',
    sharpe: 0.8617,
    cagrPct: 20.11,
    maxDdPct: 30.02,
    notes: 'Nasdaq 100 · 2018-01-01 · Solo Ridge · Máx. Sharpe (defensa 3.0, freno 1.5×) · rebalanceo 42d · ajuste 35% · ≤25 / 8% · rotación 2.91% · 164.5d',
    isBaseline: true,
    sig: 'stocks_nasdaq100|2018-01-01|1|ridge|max_sharpe_mv|3.0:1.5|42|35|8|25|0.5',
  },
  {
    id: 'm9_v13_ridge_mv_g30_63d',
    name: 'v13_RIDGE_MV_G30_63D',
    mode: 'Precio + SEC',
    sharpe: 0.8249,
    cagrPct: 18.4,
    maxDdPct: 31.66,
    notes: 'Nasdaq 100 · 2018-01-01 · Solo Ridge · Máx. Sharpe (defensa 3.0, freno 1.5×) · rebalanceo 63d · ajuste 35% · ≤25 / 8% · rotación 2.59% · 227.7d',
    isBaseline: true,
    sig: 'stocks_nasdaq100|2018-01-01|1|ridge|max_sharpe_mv|3.0:1.5|63|35|8|25|0.5',
  },
  {
    id: 'm9_v13_ens_mv_g30_42d',
    name: 'v13_ENS_MV_G30_42D',
    mode: 'Precio + SEC',
    sharpe: 0.899,
    cagrPct: 21.03,
    maxDdPct: 29.62,
    notes: 'Nasdaq 100 · 2018-01-01 · Ensamble (3) · Máx. Sharpe (defensa 3.0, freno 1.5×) · rebalanceo 42d · ajuste 35% · ≤25 / 8% · rotación 2.88% · 167.5d',
    isBaseline: true,
    sig: 'stocks_nasdaq100|2018-01-01|1|ensemble|max_sharpe_mv|3.0:1.5|42|35|8|25|0.5',
  },
  {
    id: 'm9_v13_ridge_mv_g30_42d_2006',
    name: 'v13_RIDGE_MV_G30_42D (2006)',
    mode: 'Precio + SEC',
    sharpe: 1.054,
    cagrPct: 23.7,
    maxDdPct: 49.57,
    notes: 'Nasdaq 100 · 2006-01-01 · Solo Ridge · Máx. Sharpe (defensa 3.0, freno 1.5×) · rebalanceo 42d · ajuste 35% · ≤25 / 8% · rotación 2.89% · 166.4d · 26.8m',
    isBaseline: true,
    sig: 'stocks_nasdaq100|2006-01-01|1|ridge|max_sharpe_mv|3.0:1.5|42|35|8|25|0.5',
  },
  {
    id: 'm9_v14_base_hamilton_2006',
    name: 'v14_BASE_HAMILTON (2006)',
    mode: 'Precio + SEC',
    sharpe: 1.13,
    cagrPct: 20.92,
    maxDdPct: 35.26,
    notes: 'Nasdaq 100 · 2006-01-01 · Solo Ridge · Máx. Sharpe 42d · Hamilton (mín. 65%) · vol 18.51% · rotación 2.48% · 157.7d · 21.8m',
    isBaseline: true,
    sig: 'stocks_nasdaq100|2006-01-01|1|ridge|max_sharpe_mv|3.0:1.5|42|35|8|25|0.5|v14:Hamilton (mín. 65%)',
  },
  {
    id: 'm9_v14_base_tail_evt_2006',
    name: 'v14_BASE_TAIL_EVT (2006)',
    mode: 'Precio + SEC',
    sharpe: 1.0487,
    cagrPct: 23.43,
    maxDdPct: 49.53,
    notes: 'Nasdaq 100 · 2006-01-01 · Solo Ridge · Máx. Sharpe 42d · Colas EVT/HDR/GIRF · vol 22.34% · rotación 2.88% · 167.0d · 21.9m',
    isBaseline: true,
    sig: 'stocks_nasdaq100|2006-01-01|1|ridge|max_sharpe_mv|3.0:1.5|42|35|8|25|0.5|v14:Colas EVT/HDR/GIRF',
  },
  {
    id: 'm9_v14_base_ref_t_2006',
    name: 'v14_BASE_REF_T (2006)',
    mode: 'Precio + SEC',
    sharpe: 1.0313,
    cagrPct: 23.27,
    maxDdPct: 48.63,
    notes: 'Nasdaq 100 · 2006-01-01 · Solo Ridge · Máx. Sharpe 42d · REF t-Student · vol 22.57% · rotación 2.86% · 170.4d · 30.5m',
    isBaseline: true,
    sig: 'stocks_nasdaq100|2006-01-01|1|ridge|max_sharpe_mv|3.0:1.5|42|35|8|25|0.5|v14:REF t-Student',
  },
  {
    id: 'm9_v14_base_m5_feats_2006',
    name: 'v14_BASE_M5_FEATS (2006)',
    mode: 'Precio + SEC',
    sharpe: 1.0307,
    cagrPct: 23.21,
    maxDdPct: 45.47,
    notes: 'Nasdaq 100 · 2006-01-01 · Solo Ridge · Máx. Sharpe 42d · Runs+asAR · vol 22.52% · rotación 2.88% · 163.4d · 38.6m',
    isBaseline: true,
    sig: 'stocks_nasdaq100|2006-01-01|1|ridge|max_sharpe_mv|3.0:1.5|42|35|8|25|0.5|v14:Runs+asAR',
  },
  {
    id: 'm9_v14_base_gvb_f_2006',
    name: 'v14_BASE_GVB_F (2006)',
    mode: 'Precio + SEC',
    sharpe: 0.9376,
    cagrPct: 20.0,
    maxDdPct: 48.87,
    notes: 'Nasdaq 100 · 2006-01-01 · Solo Ridge · Máx. Sharpe 42d · Prueba F (Q) · vol 21.33% · rotación 2.67% · 180.5d · 23.5m',
    isBaseline: true,
    sig: 'stocks_nasdaq100|2006-01-01|1|ridge|max_sharpe_mv|3.0:1.5|42|35|8|25|0.5|v14:Prueba F (Q)',
  },
];

interface CsvPreview {
  filename: string;
  headers: string[];
  rows: string[][];
  numericCols: string[];
}

function parseSimpleCsv(text: string): { headers: string[]; rows: string[][] } {
  const lines = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0);
  if (lines.length === 0) return { headers: [], rows: [] };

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

  const headers = splitLine(lines[0]);
  const rows = lines.slice(1).map(splitLine);
  return { headers, rows };
}

export const MlControlView: React.FC = () => {
  // Visual configurator for strategy_quantiacs_ml.py (v1.4)
  const [competitionType, setCompetitionType] = useState<'stocks_nasdaq100' | 'stocks_s&p500'>('stocks_nasdaq100');
  const [startDate, setStartDate] = useState<'2018-01-01' | '2006-01-01'>('2006-01-01');
  const [modelMode, setModelMode] = useState<'ensemble' | 'ridge'>('ridge');
  const [allocMode, setAllocMode] = useState<
    'max_sharpe_mv' | 'blend_gmvp' | 'top_k_eq' | 'hrp' | 'erc' | 'cvar' | 'cdar' | 'black_litterman'
  >('max_sharpe_mv');
  const [covEstimator, setCovEstimator] = useState<'ledoit_wolf' | 'rmt' | 'tyler'>('ledoit_wolf');
  const [riskAversion, setRiskAversion] = useState(3.0);
  const [turnoverPenalty, setTurnoverPenalty] = useState(1.5);
  const [useFundamentals, setUseFundamentals] = useState(true);
  const [horizonDays, setHorizonDays] = useState(21);
  const [trainWindowDays, setTrainWindowDays] = useState(504);
  const [rebalanceStepDays, setRebalanceStepDays] = useState(42);
  const [uMaxPct, setUMaxPct] = useState(8);
  const [topKCap, setTopKCap] = useState(25);
  const [kappaCost, setKappaCost] = useState(0.5);
  const [blendMlPct, setBlendMlPct] = useState(35);
  const [turnoverSmoothPct, setTurnoverSmoothPct] = useState(35);

  // v1.4 independent M6 & M5 toggles (all false by default to preserve v1.3 = 1.0540)
  const [useGvbFtest, setUseGvbFtest] = useState(false);
  const [useMichaudRef, setUseMichaudRef] = useState(false);
  const [refFamily, setRefFamily] = useState<'t' | 'skew_t'>('t');
  const [useMichaudD2, setUseMichaudD2] = useState(false);
  const [useM5Features, setUseM5Features] = useState(false);
  const [useM5RegimeGate, setUseM5RegimeGate] = useState(false);
  const [minEquityExpPct, setMinEquityExpPct] = useState(65);
  const [useM5TailPenalty, setUseM5TailPenalty] = useState(false);

  const [expQueue, setExpQueue] = useState<Array<{
    id: string;
    nombre: string;
    MODEL_MODE: 'ridge' | 'ensemble';
    ALLOC_MODE: 'max_sharpe_mv' | 'blend_gmvp' | 'top_k_eq' | 'hrp' | 'erc' | 'cvar' | 'cdar' | 'black_litterman';
    COV_ESTIMATOR?: 'ledoit_wolf' | 'rmt' | 'tyler';
    RISK_AVERSION: number;
    TURNOVER_PENALTY: number;
    SIGNAL_BLEND_GMVP: number;
    REBALANCE_STEP_DAYS: number;
    TURNOVER_SMOOTH: number;
    U_MAX: number;
    TOP_K_CAP: number;
    KAPPA_COST: number;
    USE_FUNDAMENTALS: boolean;
    USE_GVB_FTEST: boolean;
    USE_MICHAUD_REF: boolean;
    REF_FAMILY: 't' | 'skew_t';
    USE_MICHAUD_D2: boolean;
    USE_M5_FEATURES: boolean;
    USE_M5_REGIME_GATE: boolean;
    MIN_EQUITY_EXPOSURE: number;
    USE_M5_TAIL_PENALTY: boolean;
  }>>([
    {
      id: 'q_gvb',
      nombre: 'v14_BASE_GVB_F',
      MODEL_MODE: 'ridge',
      ALLOC_MODE: 'max_sharpe_mv',
      RISK_AVERSION: 3.0,
      TURNOVER_PENALTY: 1.5,
      SIGNAL_BLEND_GMVP: 0.35,
      REBALANCE_STEP_DAYS: 42,
      TURNOVER_SMOOTH: 0.35,
      U_MAX: 0.08,
      TOP_K_CAP: 25,
      KAPPA_COST: 0.5,
      USE_FUNDAMENTALS: true,
      USE_GVB_FTEST: true,
      USE_MICHAUD_REF: false,
      REF_FAMILY: 't',
      USE_MICHAUD_D2: false,
      USE_M5_FEATURES: false,
      USE_M5_REGIME_GATE: false,
      MIN_EQUITY_EXPOSURE: 0.65,
      USE_M5_TAIL_PENALTY: false,
    },
    {
      id: 'q_ref_t',
      nombre: 'v14_BASE_REF_T',
      MODEL_MODE: 'ridge',
      ALLOC_MODE: 'max_sharpe_mv',
      RISK_AVERSION: 3.0,
      TURNOVER_PENALTY: 1.5,
      SIGNAL_BLEND_GMVP: 0.35,
      REBALANCE_STEP_DAYS: 42,
      TURNOVER_SMOOTH: 0.35,
      U_MAX: 0.08,
      TOP_K_CAP: 25,
      KAPPA_COST: 0.5,
      USE_FUNDAMENTALS: true,
      USE_GVB_FTEST: false,
      USE_MICHAUD_REF: true,
      REF_FAMILY: 't',
      USE_MICHAUD_D2: false,
      USE_M5_FEATURES: false,
      USE_M5_REGIME_GATE: false,
      MIN_EQUITY_EXPOSURE: 0.65,
      USE_M5_TAIL_PENALTY: false,
    },
    {
      id: 'q_m5_feat',
      nombre: 'v14_BASE_M5_FEATS',
      MODEL_MODE: 'ridge',
      ALLOC_MODE: 'max_sharpe_mv',
      RISK_AVERSION: 3.0,
      TURNOVER_PENALTY: 1.5,
      SIGNAL_BLEND_GMVP: 0.35,
      REBALANCE_STEP_DAYS: 42,
      TURNOVER_SMOOTH: 0.35,
      U_MAX: 0.08,
      TOP_K_CAP: 25,
      KAPPA_COST: 0.5,
      USE_FUNDAMENTALS: true,
      USE_GVB_FTEST: false,
      USE_MICHAUD_REF: false,
      REF_FAMILY: 't',
      USE_MICHAUD_D2: false,
      USE_M5_FEATURES: true,
      USE_M5_REGIME_GATE: false,
      MIN_EQUITY_EXPOSURE: 0.65,
      USE_M5_TAIL_PENALTY: false,
    },
    {
      id: 'q_ham',
      nombre: 'v14_BASE_HAMILTON',
      MODEL_MODE: 'ridge',
      ALLOC_MODE: 'max_sharpe_mv',
      RISK_AVERSION: 3.0,
      TURNOVER_PENALTY: 1.5,
      SIGNAL_BLEND_GMVP: 0.35,
      REBALANCE_STEP_DAYS: 42,
      TURNOVER_SMOOTH: 0.35,
      U_MAX: 0.08,
      TOP_K_CAP: 25,
      KAPPA_COST: 0.5,
      USE_FUNDAMENTALS: true,
      USE_GVB_FTEST: false,
      USE_MICHAUD_REF: false,
      REF_FAMILY: 't',
      USE_MICHAUD_D2: false,
      USE_M5_FEATURES: false,
      USE_M5_REGIME_GATE: true,
      MIN_EQUITY_EXPOSURE: 0.65,
      USE_M5_TAIL_PENALTY: false,
    },
    {
      id: 'q_tail',
      nombre: 'v14_BASE_TAIL_EVT',
      MODEL_MODE: 'ridge',
      ALLOC_MODE: 'max_sharpe_mv',
      RISK_AVERSION: 3.0,
      TURNOVER_PENALTY: 1.5,
      SIGNAL_BLEND_GMVP: 0.35,
      REBALANCE_STEP_DAYS: 42,
      TURNOVER_SMOOTH: 0.35,
      U_MAX: 0.08,
      TOP_K_CAP: 25,
      KAPPA_COST: 0.5,
      USE_FUNDAMENTALS: true,
      USE_GVB_FTEST: false,
      USE_MICHAUD_REF: false,
      REF_FAMILY: 't',
      USE_MICHAUD_D2: false,
      USE_M5_FEATURES: false,
      USE_M5_REGIME_GATE: false,
      MIN_EQUITY_EXPOSURE: 0.65,
      USE_M5_TAIL_PENALTY: true,
    },
  ]);

  const [downloading, setDownloading] = useState(false);
  const [downloadMsg, setDownloadMsg] = useState('');
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  // CSV visual inspector state
  const [csvData, setCsvData] = useState<CsvPreview | null>(null);
  const [selectedMetric, setSelectedMetric] = useState('');
  const [csvError, setCsvError] = useState('');

  // Persistent A/B experiment tracker (localStorage)
  const [customRuns, setCustomRuns] = useState<ExperimentEntry[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore invalid storage
    }
    return [];
  });
  const [expName, setExpName] = useState('');
  const [expMode, setExpMode] = useState('Solo precio');
  const [expSharpe, setExpSharpe] = useState('');
  const [expCagr, setExpCagr] = useState('');
  const [expMaxDd, setExpMaxDd] = useState('');
  const [expNotes, setExpNotes] = useState('');
  const [expErr, setExpErr] = useState('');

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(customRuns));
    } catch {
      // ignore storage quota error
    }
  }, [customRuns]);

  const allExperiments = useMemo(
    () => [...M8_BASELINES, ...M9_HISTORIAL_REAL, ...customRuns],
    [customRuns],
  );

  const activeV14Tags = useMemo(() => {
    const tags: string[] = [];
    if (useGvbFtest) tags.push('Prueba F (Q)');
    if (useMichaudRef) tags.push(`REF ${refFamily === 'skew_t' ? 'Skew-t' : 't-Student'}`);
    if (useMichaudD2) tags.push('Rebalanceo d2');
    if (useM5Features) tags.push('Runs+asAR');
    if (useM5RegimeGate) tags.push(`Hamilton (mín. ${minEquityExpPct}%)`);
    if (useM5TailPenalty) tags.push('Colas EVT/HDR/GIRF');
    return tags;
  }, [useGvbFtest, useMichaudRef, refFamily, useMichaudD2, useM5Features, useM5RegimeGate, minEquityExpPct, useM5TailPenalty]);

  const currentConfigSig = useMemo(() => {
    const baseSig = [
      competitionType,
      startDate,
      useFundamentals ? 1 : 0,
      modelMode,
      allocMode,
      allocMode === 'blend_gmvp'
        ? blendMlPct
        : allocMode === 'max_sharpe_mv'
          ? `${riskAversion.toFixed(1)}:${turnoverPenalty.toFixed(1)}`
          : 'eq',
      rebalanceStepDays,
      turnoverSmoothPct,
      uMaxPct,
      topKCap,
      kappaCost.toFixed(1),
    ].join('|');
    if (activeV14Tags.length === 0) return baseSig;
    return `${baseSig}|v14:${activeV14Tags.join(',')}`;
  }, [
    competitionType,
    startDate,
    useFundamentals,
    modelMode,
    allocMode,
    blendMlPct,
    riskAversion,
    turnoverPenalty,
    rebalanceStepDays,
    turnoverSmoothPct,
    uMaxPct,
    topKCap,
    kappaCost,
    activeV14Tags,
  ]);

  const matchingPastRun = useMemo(
    () => M9_HISTORIAL_REAL.find((r) => r.sig === currentConfigSig) ?? null,
    [currentConfigSig],
  );

  const getQueueItemPastMatch = (item: (typeof expQueue)[number]): PastM9Run | null => {
    const baseSig = [
      competitionType,
      startDate,
      item.USE_FUNDAMENTALS ? 1 : 0,
      item.MODEL_MODE,
      item.ALLOC_MODE,
      item.ALLOC_MODE === 'blend_gmvp'
        ? Math.round(item.SIGNAL_BLEND_GMVP * 100)
        : item.ALLOC_MODE === 'max_sharpe_mv'
          ? `${item.RISK_AVERSION.toFixed(1)}:${item.TURNOVER_PENALTY.toFixed(1)}`
          : 'eq',
      item.REBALANCE_STEP_DAYS,
      Math.round(item.TURNOVER_SMOOTH * 100),
      Math.round(item.U_MAX * 100),
      item.TOP_K_CAP,
      item.KAPPA_COST.toFixed(1),
    ].join('|');
    const tags: string[] = [];
    if (item.USE_GVB_FTEST) tags.push('Prueba F (Q)');
    if (item.USE_MICHAUD_REF) tags.push(`REF ${item.REF_FAMILY === 'skew_t' ? 'Skew-t' : 't-Student'}`);
    if (item.USE_MICHAUD_D2) tags.push('Rebalanceo d2');
    if (item.USE_M5_FEATURES) tags.push('Runs+asAR');
    if (item.USE_M5_REGIME_GATE) tags.push(`Hamilton (mín. ${Math.round(item.MIN_EQUITY_EXPOSURE * 100)}%)`);
    if (item.USE_M5_TAIL_PENALTY) tags.push('Colas EVT/HDR/GIRF');
    const sig = tags.length === 0 ? baseSig : `${baseSig}|v14:${tags.join(',')}`;
    return M9_HISTORIAL_REAL.find((r) => r.sig === sig) ?? null;
  };

  const handleAddExperiment = (e: React.FormEvent) => {
    e.preventDefault();
    setExpErr('');
    const s = Number(expSharpe);
    const c = Number(expCagr || 0);
    const d = Math.abs(Number(expMaxDd || 0));
    if (!expName.trim() || !Number.isFinite(s) || expSharpe.trim() === '') {
      setExpErr('Escribe un nombre y un Sharpe válido.');
      return;
    }
    const entry: ExperimentEntry = {
      id: `run_${Date.now()}`,
      name: expName.trim(),
      mode: expMode,
      sharpe: Number(s.toFixed(4)),
      cagrPct: Number(c.toFixed(2)),
      maxDdPct: Number(d.toFixed(2)),
      notes: expNotes.trim() || 'Corrida registrada manualmente',
      isBaseline: false,
    };
    setCustomRuns((prev) => [...prev, entry]);
    setExpName('');
    setExpSharpe('');
    setExpCagr('');
    setExpMaxDd('');
    setExpNotes('');
  };

  const handleRemoveRun = (id: string) => {
    setCustomRuns((prev) => prev.filter((r) => r.id !== id));
  };

  const handleExportExperiments = () => {
    downloadCsv(
      'quantic_experimentos_ab.csv',
      ['nombre', 'modo', 'sharpe', 'cagr_pct', 'max_dd_pct', 'notas'],
      allExperiments.map((r) => [r.name, r.mode, r.sharpe, r.cagrPct, r.maxDdPct, r.notes]),
    );
  };

  const handleCopy = async (key: string, text: string) => {
    let copied = false;
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        copied = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        copied = false;
      }
    }
    if (copied) {
      setCopiedCmd(key);
      setTimeout(() => setCopiedCmd(null), 1600);
    } else {
      setCopiedCmd(null);
    }
  };

  const generatedExperimentsCode = useMemo(() => {
    const univ = competitionType === 'stocks_nasdaq100' ? 'nasdaq100' : 's&p500';
    const lines = expQueue.map((e) => {
      const parts = [
        `'nombre': '${e.nombre}'`,
        `'MODEL_MODE': '${e.MODEL_MODE}'`,
        `'ALLOC_MODE': '${e.ALLOC_MODE}'`,
        ...(e.COV_ESTIMATOR && e.COV_ESTIMATOR !== 'ledoit_wolf' ? [`'COV_ESTIMATOR': '${e.COV_ESTIMATOR}'`] : []),
        e.ALLOC_MODE === 'max_sharpe_mv' || e.ALLOC_MODE === 'cvar' || e.ALLOC_MODE === 'cdar' || e.ALLOC_MODE === 'black_litterman'
          ? `'RISK_AVERSION': ${e.RISK_AVERSION.toFixed(1)}, 'TURNOVER_PENALTY': ${e.TURNOVER_PENALTY.toFixed(1)}`
          : `'SIGNAL_BLEND_GMVP': ${e.SIGNAL_BLEND_GMVP.toFixed(2)}`,
        `'REBALANCE_STEP_DAYS': ${e.REBALANCE_STEP_DAYS}`,
        `'TURNOVER_SMOOTH': ${e.TURNOVER_SMOOTH.toFixed(2)}`,
        `'U_MAX': ${e.U_MAX.toFixed(2)}`,
        `'TOP_K_CAP': ${e.TOP_K_CAP}`,
        `'KAPPA_COST': ${e.KAPPA_COST.toFixed(1)}`,
        `'USE_FUNDAMENTALS': ${e.USE_FUNDAMENTALS ? 'True' : 'False'}`,
      ];
      if (e.USE_GVB_FTEST) parts.push(`'USE_GVB_FTEST': True`);
      if (e.USE_MICHAUD_REF) parts.push(`'USE_MICHAUD_REF': True, 'REF_FAMILY': '${e.REF_FAMILY}'`);
      if (e.USE_MICHAUD_D2) parts.push(`'USE_MICHAUD_D2': True`);
      if (e.USE_M5_FEATURES) parts.push(`'USE_M5_FEATURES': True`);
      if (e.USE_M5_REGIME_GATE) parts.push(`'USE_M5_REGIME_GATE': True, 'MIN_EQUITY_EXPOSURE': ${e.MIN_EQUITY_EXPOSURE.toFixed(2)}`);
      if (e.USE_M5_TAIL_PENALTY) parts.push(`'USE_M5_TAIL_PENALTY': True`);
      return `    {${parts.join(', ')}},`;
    });
    return [
      `UNIVERSO = '${univ}'`,
      `START_DATE = '${startDate}'`,
      '',
      'EXPERIMENTOS = [',
      ...lines,
      ']',
      '',
      `print(f'Experimentos v1.4 listos ({len(EXPERIMENTOS)}) en {UNIVERSO} desde {START_DATE}:')`,
      'for e in EXPERIMENTOS:',
      "    print('  -', e['nombre'])",
    ].join('\n');
  }, [competitionType, expQueue, startDate]);

  const handleAddCurrentToQueue = () => {
    const anyV14 =
      useGvbFtest || useMichaudRef || useMichaudD2 || useM5Features || useM5RegimeGate || useM5TailPenalty;
    const tagParts: string[] = [];
    if (useGvbFtest) tagParts.push('GVB');
    if (useMichaudRef) tagParts.push(refFamily === 'skew_t' ? 'SKEWT' : 'REFT');
    if (useMichaudD2) tagParts.push('D2');
    if (useM5Features) tagParts.push('M5F');
    if (useM5RegimeGate) tagParts.push(`HAM${minEquityExpPct}`);
    if (useM5TailPenalty) tagParts.push('TAIL');
    const prefix = anyV14 ? 'v14' : 'v13';
    const allocTag =
      allocMode === 'max_sharpe_mv'
        ? `MV_G${riskAversion.toFixed(1).replace('.', '')}`
        : allocMode === 'blend_gmvp'
          ? `BL${blendMlPct}`
          : `EQ${topKCap}`;
    const v14Suffix = tagParts.length > 0 ? `_${tagParts.join('_')}` : '';
    const name = `${prefix}_${modelMode === 'ridge' ? 'RIDGE' : 'ENS'}_${allocTag}_${rebalanceStepDays}D${v14Suffix}`;
    setExpQueue((prev) => [
      ...prev,
      {
        id: `${Date.now()}`,
        nombre: prev.some((x) => x.nombre === name) ? `${name}_${prev.length + 1}` : name,
        MODEL_MODE: modelMode,
        ALLOC_MODE: allocMode,
        COV_ESTIMATOR: covEstimator,
        RISK_AVERSION: riskAversion,
        TURNOVER_PENALTY: turnoverPenalty,
        SIGNAL_BLEND_GMVP: blendMlPct / 100,
        REBALANCE_STEP_DAYS: rebalanceStepDays,
        TURNOVER_SMOOTH: turnoverSmoothPct / 100,
        U_MAX: uMaxPct / 100,
        TOP_K_CAP: topKCap,
        KAPPA_COST: kappaCost,
        USE_FUNDAMENTALS: useFundamentals,
        USE_GVB_FTEST: useGvbFtest,
        USE_MICHAUD_REF: useMichaudRef,
        REF_FAMILY: refFamily,
        USE_MICHAUD_D2: useMichaudD2,
        USE_M5_FEATURES: useM5Features,
        USE_M5_REGIME_GATE: useM5RegimeGate,
        MIN_EQUITY_EXPOSURE: minEquityExpPct / 100,
        USE_M5_TAIL_PENALTY: useM5TailPenalty,
      },
    ]);
  };

  const handleDownloadCustomNotebook = () => {
    setDownloadMsg('');
    try {
      const nb = JSON.parse(ASSET_CONTENTS['Modulo_9_v1_4_Experimentos.ipynb']) as {
        cells: Array<{ cell_type: string; source: string[] }>;
      };
      const targetIdx = nb.cells.findIndex(
        (c) => c.cell_type === 'code' && c.source.join('').includes('EXPERIMENTOS = ['),
      );
      if (targetIdx >= 0) {
        const header = '# CELDA 2 — Define tus experimentos aquí (generado desde Centro ML)\n';
        const lines = (header + generatedExperimentsCode).split('\n');
        nb.cells[targetIdx].source = lines.map((line, i) => (i < lines.length - 1 ? `${line}\n` : line));
      }
      triggerTextDownload(
        'Modulo_9_v1_4_Experimentos.ipynb',
        JSON.stringify(nb, null, 1),
        'application/x-ipynb+json;charset=utf-8',
      );
      setDownloadMsg(`Notebook v1.4 descargado con ${expQueue.length} experimento(s): Modulo_9_v1_4_Experimentos.ipynb`);
    } catch {
      setDownloadMsg('No se pudo generar el notebook v1.4 personalizado.');
    }
  };

  const handleDownloadConfiguredScript = () => {
    setDownloading(true);
    setDownloadMsg('');
    try {
      let src: string = ASSET_CONTENTS['strategy_quantiacs_ml.py'];

      const replacements: Array<[RegExp, string]> = [
        [/^COMPETITION_TYPE\s*=\s*.+$/m, `COMPETITION_TYPE = "${competitionType}"  # Configurado desde Centro ML`],
        [/^MODEL_MODE\s*=\s*.+$/m, `MODEL_MODE = "${modelMode}"     # Configurado desde Centro ML`],
        [/^USE_FUNDAMENTALS\s*=\s*.+$/m, `USE_FUNDAMENTALS = ${useFundamentals ? 'True' : 'False'}     # Configurado desde Centro ML`],
        [/^HORIZON_DAYS\s*=\s*.+$/m, `HORIZON_DAYS = ${horizonDays}           # Horizonte de predicción (sesiones)`],
        [/^TRAIN_WINDOW_DAYS\s*=\s*.+$/m, `TRAIN_WINDOW_DAYS = ${trainWindowDays}     # Ventana móvil de entrenamiento`],
        [/^REBALANCE_STEP_DAYS\s*=\s*.+$/m, `REBALANCE_STEP_DAYS = ${rebalanceStepDays}    # Frecuencia de rebalanceo (días hábiles)`],
        [/^U_MAX\s*=\s*.+$/m, `U_MAX = ${(uMaxPct / 100).toFixed(3)}               # Tope máximo por activo`],
        [/^TOP_K_CAP\s*=\s*.+$/m, `TOP_K_CAP = ${topKCap}              # Máximo de posiciones activas`],
        [/^KAPPA_COST\s*=\s*.+$/m, `KAPPA_COST = ${kappaCost.toFixed(1)}            # Multiplicador de fricción 4% * ATR(14) / P`],
        [/^ALLOC_MODE\s*=\s*.+$/m, `ALLOC_MODE = "${allocMode}"  # Configurado desde Centro ML v1.5`],
        [/^COV_ESTIMATOR\s*=\s*.+$/m, `COV_ESTIMATOR = "${covEstimator}"  # Configurado desde Centro ML v1.5`],
        [/^RISK_AVERSION\s*=\s*.+$/m, `RISK_AVERSION = ${riskAversion.toFixed(1)}         # Nivel de defensa ante caídas`],
        [/^TURNOVER_PENALTY\s*=\s*.+$/m, `TURNOVER_PENALTY = ${turnoverPenalty.toFixed(1)}      # Freno a cambios caros por comisiones`],
        [/^SIGNAL_BLEND_GMVP\s*=\s*.+$/m, `SIGNAL_BLEND_GMVP = ${(blendMlPct / 100).toFixed(2)}    # Peso de señal ML vs GMVP`],
        [/^TURNOVER_SMOOTH\s*=\s*.+$/m, `TURNOVER_SMOOTH = ${(turnoverSmoothPct / 100).toFixed(2)}      # Velocidad de ajuste al cambiar cartera`],
        [/^USE_GVB_FTEST\s*=\s*.+$/m, `USE_GVB_FTEST = ${useGvbFtest ? 'True' : 'False'}         # Prueba F + matriz Q (M6)`],
        [/^USE_MICHAUD_REF\s*=\s*.+$/m, `USE_MICHAUD_REF = ${useMichaudRef ? 'True' : 'False'}       # Frontera elíptica Michaud REF (M6)`],
        [/^REF_FAMILY\s*=\s*.+$/m, `REF_FAMILY = "${refFamily}"              # "t" o "skew_t"`],
        [/^USE_MICHAUD_D2\s*=\s*.+$/m, `USE_MICHAUD_D2 = ${useMichaudD2 ? 'True' : 'False'}        # Rebalanceo estadístico d2 (M6)`],
        [/^USE_M5_FEATURES\s*=\s*.+$/m, `USE_M5_FEATURES = ${useM5Features ? 'True' : 'False'}       # Señales Runs + asAR/SETAR (M5)`],
        [/^USE_M5_REGIME_GATE\s*=\s*.+$/m, `USE_M5_REGIME_GATE = ${useM5RegimeGate ? 'True' : 'False'}    # Freno de régimen Hamilton (M5)`],
        [/^MIN_EQUITY_EXPOSURE\s*=\s*.+$/m, `MIN_EQUITY_EXPOSURE = ${(minEquityExpPct / 100).toFixed(2)}    # Exposición mínima en crisis`],
        [/^USE_M5_TAIL_PENALTY\s*=\s*.+$/m, `USE_M5_TAIL_PENALTY = ${useM5TailPenalty ? 'True' : 'False'}   # Control de colas EVT/GPD + HDR + GIRF (M5)`],
        [/start_date\s*=\s*"[^"]+"/, `start_date="${startDate}"`],
      ];

      for (const [pattern, replacement] of replacements) {
        src = src.replace(pattern, replacement);
      }

      triggerTextDownload('strategy_quantiacs_ml.py', src, 'text/x-python;charset=utf-8');
      setDownloadMsg(`Archivo descargado: strategy_quantiacs_ml.py v1.4 (${allocMode}${activeV14Tags.length > 0 ? ` · ${activeV14Tags.length} módulo(s) M5/M6` : ' · base v1.3'})`);
    } catch {
      setDownloadMsg('No se pudo generar strategy_quantiacs_ml.py.');
    } finally {
      setDownloading(false);
    }
  };

  const handleDownloadAsset = (filename: DownloadAssetKey, mimeType: string) => {
    setDownloadMsg('');
    try {
      downloadProjectAsset(filename, mimeType);
      setDownloadMsg(`Archivo descargado: ${filename}`);
    } catch {
      setDownloadMsg(`No se pudo descargar ${filename} desde esta vista.`);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCsvError('');
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = String(reader.result ?? '');
        const parsed = parseSimpleCsv(text);
        if (parsed.headers.length === 0 || parsed.rows.length === 0) {
          setCsvError('El archivo no contiene filas válidas.');
          return;
        }
        const numericCols = parsed.headers.filter((_, colIdx) => {
          const sample = parsed.rows.slice(0, 30);
          const numCount = sample.filter((r) => {
            const v = Number(r[colIdx]);
            return r[colIdx] !== '' && Number.isFinite(v);
          }).length;
          return numCount >= Math.max(1, sample.length * 0.6);
        });
        setCsvData({
          filename: file.name,
          headers: parsed.headers,
          rows: parsed.rows,
          numericCols,
        });
        setSelectedMetric(numericCols[0] ?? '');
      } catch {
        setCsvError('No se pudo leer este CSV. Verifica que esté separado por comas.');
      }
    };
    reader.readAsText(file);
  };

  const chartData = useMemo(() => {
    if (!csvData || !selectedMetric) return [];
    const colIdx = csvData.headers.indexOf(selectedMetric);
    const labelIdx = csvData.headers.findIndex((h) =>
      ['ticker', 'asset', 'estrategia', 'strategy', 'date'].includes(h.toLowerCase()),
    );
    const useLabelIdx = labelIdx >= 0 ? labelIdx : 0;
    if (colIdx < 0) return [];
    return csvData.rows
      .slice(0, 20)
      .map((r, i) => ({
        label: (r[useLabelIdx] || `F${i + 1}`).slice(0, 14),
        value: Number(r[colIdx]),
      }))
      .filter((d) => Number.isFinite(d.value));
  }, [csvData, selectedMetric]);

  const commands = [
    {
      key: 'pit',
      title: 'Paso 1 — Crear historial contable desde tu M1 (en una celda de Jupyter)',
      cmd: '!python build_panel_pit_m1.py',
      note: 'Usa los informes companyfacts.json que ya descargaste; no vuelve a bajar nada de internet.',
    },
    {
      key: 'ablation',
      title: 'Paso 2 — Comparar los modelos ML en tu PC (en una celda de Jupyter)',
      cmd: '!python entrenar_ml_causal_real.py',
      note: 'Muestra en pantalla el Sharpe, CAGR y caída máxima de Ridge, GBR, MLP y el ensamble.',
    },
    {
      key: 'qnt',
      title: 'Paso 3 — Correr en Quantiacs Cloud (en el notebook de tu competencia)',
      cmd: '!python strategy_quantiacs_ml.py',
      note: 'También puedes copiar y pegar el contenido del archivo dentro de una celda del notebook de Quantiacs.',
    },
  ];

  return (
    <div className="space-y-8">
      <div className="border-b border-slate-200 pb-5">
        <p className="text-xs font-medium text-teal-700 mb-1">Módulo 9 · Configurador visual sin código</p>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Centro de Control de Machine Learning
        </h1>
        <p className="text-sm text-slate-600 mt-1 max-w-3xl">
          Ajusta las reglas de tu modelo de ML de forma visual, descarga el archivo listo para ejecutar en Jupyter o Quantiacs,
          y sube tus archivos CSV de resultados para ver gráficos sin escribir código.
        </p>
      </div>

      {/* Visual Configurator */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-lg p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-base font-semibold text-slate-900">1. Configura tu modelo ML</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Cada ajuste modifica automáticamente el archivo <span className="font-mono">strategy_quantiacs_ml.py</span> que descargas.
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                onClick={() => setUseFundamentals(false)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                  !useFundamentals ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Solo precio
              </button>
              <button
                onClick={() => setUseFundamentals(true)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                  useFundamentals ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Precio + SEC
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pb-2 border-b border-slate-100">
            <div>
              <span className="text-[11px] font-medium text-slate-600 block mb-1">Universo Quantiacs</span>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setCompetitionType('stocks_nasdaq100')}
                  className={`flex-1 px-2 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                    competitionType === 'stocks_nasdaq100' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Nasdaq 100
                </button>
                <button
                  type="button"
                  onClick={() => setCompetitionType('stocks_s&p500')}
                  className={`flex-1 px-2 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                    competitionType === 'stocks_s&p500' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  S&amp;P 500
                </button>
              </div>
            </div>
            <div>
              <span className="text-[11px] font-medium text-slate-600 block mb-1">Familia de modelo</span>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setModelMode('ensemble')}
                  className={`flex-1 px-2 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                    modelMode === 'ensemble' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Ensamble (3)
                </button>
                <button
                  type="button"
                  onClick={() => setModelMode('ridge')}
                  className={`flex-1 px-2 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                    modelMode === 'ridge' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Solo Ridge
                </button>
              </div>
            </div>
            <div>
              <span className="text-[11px] font-medium text-slate-600 block mb-1">Fecha de inicio del backtest</span>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setStartDate('2018-01-01')}
                  className={`flex-1 px-2 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                    startDate === '2018-01-01' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  2018 (rápido)
                </button>
                <button
                  type="button"
                  onClick={() => setStartDate('2006-01-01')}
                  className={`flex-1 px-2 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                    startDate === '2006-01-01' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  2006 (oficial)
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <label className="block">
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-700 font-medium">Horizonte de predicción (días)</span>
                <span className="font-mono tabular-nums text-slate-900">{horizonDays}d</span>
              </div>
              <input
                type="range"
                min={5}
                max={42}
                step={1}
                value={horizonDays}
                onChange={(e) => setHorizonDays(Number(e.target.value))}
                className="w-full accent-teal-700 cursor-pointer"
              />
              <span className="text-[11px] text-slate-500">21 días equivale a 1 mes bursátil.</span>
            </label>

            <label className="block">
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-700 font-medium">Memoria de entrenamiento (días)</span>
                <span className="font-mono tabular-nums text-slate-900">{trainWindowDays}d</span>
              </div>
              <input
                type="range"
                min={252}
                max={756}
                step={21}
                value={trainWindowDays}
                onChange={(e) => setTrainWindowDays(Number(e.target.value))}
                className="w-full accent-teal-700 cursor-pointer"
              />
              <span className="text-[11px] text-slate-500">504 días son ~2 años recientes de mercado.</span>
            </label>

            <label className="block">
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-700 font-medium">Peso máximo por empresa</span>
                <span className="font-mono tabular-nums text-slate-900">{uMaxPct}%</span>
              </div>
              <input
                type="range"
                min={4}
                max={15}
                step={1}
                value={uMaxPct}
                onChange={(e) => setUMaxPct(Number(e.target.value))}
                className="w-full accent-teal-700 cursor-pointer"
              />
              <span className="text-[11px] text-slate-500">Evita concentrar demasiado en una sola acción.</span>
            </label>

            <label className="block">
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-700 font-medium">Máximo de empresas en cartera</span>
                <span className="font-mono tabular-nums text-slate-900">{topKCap}</span>
              </div>
              <input
                type="range"
                min={8}
                max={40}
                step={2}
                value={topKCap}
                onChange={(e) => setTopKCap(Number(e.target.value))}
                className="w-full accent-teal-700 cursor-pointer"
              />
              <span className="text-[11px] text-slate-500">Más empresas = mayor diversificación.</span>
            </label>

            <label className="block">
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-700 font-medium">Exigencia frente a comisiones</span>
                <span className="font-mono tabular-nums text-slate-900">{kappaCost.toFixed(1)}×</span>
              </div>
              <input
                type="range"
                min={0.5}
                max={3.0}
                step={0.1}
                value={kappaCost}
                onChange={(e) => setKappaCost(Number(e.target.value))}
                className="w-full accent-teal-700 cursor-pointer"
              />
              <span className="text-[11px] text-slate-500">Solo entra si la señal supera ese múltiplo del costo real (4% ATR).</span>
            </label>

            <div className="block sm:col-span-2 space-y-3">
              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="text-slate-700 font-medium">Forma de repartir la cartera</span>
                  <span className="text-slate-500">v1.3–v1.5</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {([
                    { id: 'max_sharpe_mv', label: 'Máx. Sharpe' },
                    { id: 'hrp', label: 'HRP' },
                    { id: 'erc', label: 'ERC / Risk Parity' },
                    { id: 'cvar', label: 'Mean–CVaR' },
                    { id: 'cdar', label: 'Mean–CDaR' },
                    { id: 'black_litterman', label: 'Black–Litterman' },
                    { id: 'blend_gmvp', label: 'Mezcla GMVP' },
                    { id: 'top_k_eq', label: 'Pesos iguales' },
                  ] as const).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setAllocMode(opt.id)}
                      className={`px-2.5 py-2 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                        allocMode === opt.id
                          ? 'bg-teal-700 text-white border-teal-700'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="text-slate-700 font-medium">Estimador de covarianza (Σ)</span>
                  <span className="text-slate-500">M6 multi-plataforma</span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {([
                    { id: 'ledoit_wolf', label: 'Ledoit–Wolf' },
                    { id: 'rmt', label: 'RMT (Marčenko–Pastur)' },
                    { id: 'tyler', label: 'Tyler M-Estimador' },
                  ] as const).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setCovEstimator(opt.id)}
                      className={`px-2.5 py-2 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                        covEstimator === opt.id
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {allocMode === 'max_sharpe_mv' ? (
              <>
                <label className="block">
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-slate-700 font-medium">Nivel de defensa ante caídas</span>
                    <span className="font-mono tabular-nums text-slate-900">{riskAversion.toFixed(1)}</span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={8.0}
                    step={0.5}
                    value={riskAversion}
                    onChange={(e) => setRiskAversion(Number(e.target.value))}
                    className="w-full accent-teal-700 cursor-pointer"
                  />
                  <span className="text-[11px] text-slate-500">Más bajo = busca más retorno · 3.0 equilibrado · más alto = más defensivo.</span>
                </label>

                <label className="block">
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-slate-700 font-medium">Freno a cambios caros por comisiones</span>
                    <span className="font-mono tabular-nums text-slate-900">{turnoverPenalty.toFixed(1)}×</span>
                  </div>
                  <input
                    type="range"
                    min={0.0}
                    max={4.0}
                    step={0.5}
                    value={turnoverPenalty}
                    onChange={(e) => setTurnoverPenalty(Number(e.target.value))}
                    className="w-full accent-teal-700 cursor-pointer"
                  />
                  <span className="text-[11px] text-slate-500">Más alto = evita comprar o vender si el costo supera la ganancia esperada.</span>
                </label>
              </>
            ) : allocMode === 'blend_gmvp' ? (
              <label className="block sm:col-span-2">
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-700 font-medium">Peso del ML vs mínima volatilidad</span>
                  <span className="font-mono tabular-nums text-slate-900">{blendMlPct}% ML</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={blendMlPct}
                  onChange={(e) => setBlendMlPct(Number(e.target.value))}
                  className="w-full accent-teal-700 cursor-pointer"
                />
                <span className="text-[11px] text-slate-500">El resto ({100 - blendMlPct}%) protege con mínima volatilidad (Ledoit-Wolf).</span>
              </label>
            ) : (
              <div className="sm:col-span-2 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-md px-3 py-2">
                Reparte el dinero en partes iguales entre las mejores <span className="font-mono">{topKCap}</span> empresas con señal positiva, sin pasar de <span className="font-mono">{uMaxPct}%</span> por empresa.
              </div>
            )}

            <label className="block">
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-700 font-medium">Frecuencia de rebalanceo (días)</span>
                <span className="font-mono tabular-nums text-slate-900">cada {rebalanceStepDays}d</span>
              </div>
              <input
                type="range"
                min={5}
                max={63}
                step={1}
                value={rebalanceStepDays}
                onChange={(e) => setRebalanceStepDays(Number(e.target.value))}
                className="w-full accent-teal-700 cursor-pointer"
              />
              <span className="text-[11px] text-slate-500">21d = mensual · 42d = cada 2 meses · 63d = cada 3 meses.</span>
            </label>

            <label className="block">
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-700 font-medium">Velocidad de ajuste al cambiar cartera</span>
                <span className="font-mono tabular-nums text-slate-900">{turnoverSmoothPct}% nuevo / {100 - turnoverSmoothPct}% previo</span>
              </div>
              <input
                type="range"
                min={15}
                max={100}
                step={5}
                value={turnoverSmoothPct}
                onChange={(e) => setTurnoverSmoothPct(Number(e.target.value))}
                className="w-full accent-teal-700 cursor-pointer"
              />
              <span className="text-[11px] text-slate-500">Valores más bajos reducen rotación y costos en Quantiacs.</span>
            </label>
          </div>

          {/* v1.4 Modular M6 & M5 switches */}
          <div className="pt-4 border-t border-slate-100 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold text-slate-900">Módulos avanzados v1.4 (interruptores independientes)</h3>
                <p className="text-[11px] text-slate-500">
                  Apagados por defecto para conservar tu base v1.3 (<span className="font-mono">Sharpe 1.0540</span>). Activa uno a la vez para medir su aporte real.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <label className="flex items-start gap-2.5 p-2.5 rounded-md border border-slate-200 bg-slate-50/70 hover:bg-slate-50 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useGvbFtest}
                  onChange={(e) => setUseGvbFtest(e.target.checked)}
                  className="mt-0.5 accent-teal-700"
                />
                <span>
                  <span className="block font-medium text-slate-900">Prueba F + matriz Q (M6)</span>
                  <span className="block text-[11px] text-slate-500">Si la ventaja no es significativa, protege en mínima volatilidad.</span>
                </span>
              </label>

              <div className="p-2.5 rounded-md border border-slate-200 bg-slate-50/70 space-y-2">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useMichaudRef}
                    onChange={(e) => setUseMichaudRef(e.target.checked)}
                    className="mt-0.5 accent-teal-700"
                  />
                  <span>
                    <span className="block font-medium text-slate-900">Frontera elíptica Michaud REF (M6)</span>
                    <span className="block text-[11px] text-slate-500">Promedia 60 carteras remuestreadas con colas pesadas.</span>
                  </span>
                </label>
                {useMichaudRef && (
                  <div className="flex items-center gap-1 pl-6">
                    <button
                      type="button"
                      onClick={() => setRefFamily('t')}
                      className={`px-2 py-0.5 text-[11px] rounded border ${
                        refFamily === 't' ? 'bg-teal-700 text-white border-teal-700' : 'bg-white text-slate-700 border-slate-200'
                      }`}
                    >
                      t-Student
                    </button>
                    <button
                      type="button"
                      onClick={() => setRefFamily('skew_t')}
                      className={`px-2 py-0.5 text-[11px] rounded border ${
                        refFamily === 'skew_t' ? 'bg-teal-700 text-white border-teal-700' : 'bg-white text-slate-700 border-slate-200'
                      }`}
                    >
                      Skew-t
                    </button>
                  </div>
                )}
              </div>

              <label className="flex items-start gap-2.5 p-2.5 rounded-md border border-slate-200 bg-slate-50/70 hover:bg-slate-50 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useMichaudD2}
                  onChange={(e) => setUseMichaudD2(e.target.checked)}
                  className="mt-0.5 accent-teal-700"
                />
                <span>
                  <span className="block font-medium text-slate-900">Rebalanceo estadístico d2 (M6)</span>
                  <span className="block text-[11px] text-slate-500">Solo cambia la cartera cuando el cambio supera el ruido.</span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 p-2.5 rounded-md border border-slate-200 bg-slate-50/70 hover:bg-slate-50 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useM5Features}
                  onChange={(e) => setUseM5Features(e.target.checked)}
                  className="mt-0.5 accent-teal-700"
                />
                <span>
                  <span className="block font-medium text-slate-900">Señales Runs + asAR/SETAR (M5)</span>
                  <span className="block text-[11px] text-slate-500">Suma rachas y asimetría al entrenamiento del modelo ML.</span>
                </span>
              </label>

              <div className="p-2.5 rounded-md border border-slate-200 bg-slate-50/70 space-y-2">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useM5RegimeGate}
                    onChange={(e) => setUseM5RegimeGate(e.target.checked)}
                    className="mt-0.5 accent-teal-700"
                  />
                  <span>
                    <span className="block font-medium text-slate-900">Freno de régimen Hamilton (M5)</span>
                    <span className="block text-[11px] text-slate-500">Detecta alta volatilidad y reduce riesgo/exposición.</span>
                  </span>
                </label>
                {useM5RegimeGate && (
                  <div className="pl-6">
                    <div className="flex justify-between text-[11px] text-slate-600 mb-0.5">
                      <span>Exposición mínima en crisis</span>
                      <span className="font-mono text-slate-900">{minEquityExpPct}%</span>
                    </div>
                    <input
                      type="range"
                      min={35}
                      max={100}
                      step={5}
                      value={minEquityExpPct}
                      onChange={(e) => setMinEquityExpPct(Number(e.target.value))}
                      className="w-full accent-teal-700 cursor-pointer"
                    />
                  </div>
                )}
              </div>

              <label className="flex items-start gap-2.5 p-2.5 rounded-md border border-slate-200 bg-slate-50/70 hover:bg-slate-50 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useM5TailPenalty}
                  onChange={(e) => setUseM5TailPenalty(e.target.checked)}
                  className="mt-0.5 accent-teal-700"
                />
                <span>
                  <span className="block font-medium text-slate-900">Control de colas EVT/GPD + GIRF + HDR (M5)</span>
                  <span className="block text-[11px] text-slate-500">Recorta peso máximo en acciones bimodales o de cola extrema.</span>
                </span>
              </label>
            </div>
          </div>
        </div>

        {/* Download Summary Panel */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between space-y-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Tu archivo listo (v1.4)</h2>
            <p className="text-xs text-slate-500 mt-1">
              Genera una copia exacta con tu configuración actual o agrégala a tu cola de ablación.
            </p>
            <div className="mt-4 divide-y divide-slate-100 text-xs">
              <div className="py-2 flex justify-between"><span className="text-slate-600">Universo Quantiacs</span><span className="font-mono text-slate-900">{competitionType === 'stocks_nasdaq100' ? 'Nasdaq 100' : 'S&P 500'}</span></div>
              <div className="py-2 flex justify-between"><span className="text-slate-600">Fecha de inicio</span><span className="font-mono text-slate-900">{startDate}</span></div>
              <div className="py-2 flex justify-between"><span className="text-slate-600">Datos de entrada</span><span className="font-medium text-slate-900">{useFundamentals ? 'Precio + SEC' : 'Solo precio'}</span></div>
              <div className="py-2 flex justify-between"><span className="text-slate-600">Familia de modelo</span><span className="font-mono text-slate-900">{modelMode === 'ridge' ? 'Solo Ridge' : 'Ensamble (3)'}</span></div>
              <div className="py-2 flex justify-between"><span className="text-slate-600">Forma de repartir</span><span className="font-medium text-slate-900">{allocMode === 'max_sharpe_mv' ? 'Máx. Sharpe' : allocMode === 'blend_gmvp' ? 'Mezcla GMVP (v1.2)' : 'Pesos iguales'}</span></div>
              <div className="py-2 flex justify-between"><span className="text-slate-600">Frecuencia de rebalanceo</span><span className="font-mono text-slate-900">cada {rebalanceStepDays}d</span></div>
              <div className="py-2 flex justify-between"><span className="text-slate-600">Horizonte de predicción</span><span className="font-mono text-slate-900">{horizonDays}d</span></div>
              <div className="py-2 flex justify-between"><span className="text-slate-600">Máximo empresas / peso</span><span className="font-mono text-slate-900">≤{topKCap} · {uMaxPct}%</span></div>
              <div className="py-2 flex justify-between gap-2">
                <span className="text-slate-600 shrink-0">Módulos v1.4</span>
                <span className="font-medium text-right text-slate-900">
                  {activeV14Tags.length === 0 ? 'Base v1.3 (ninguno)' : activeV14Tags.join(' · ')}
                </span>
              </div>
            </div>
          </div>

          <div className="space-y-2.5">
            {matchingPastRun && (
              <div className="text-[11px] leading-snug text-amber-900 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
                Ya ejecutaste esta configuración exacta: <strong className="font-mono">{matchingPastRun.name}</strong> (Sharpe Quantiacs <strong>{matchingPastRun.sharpe.toFixed(4)}</strong>). Activa un módulo v1.4 o cambia un parámetro para probar algo nuevo.
              </div>
            )}
            <button
              type="button"
              onClick={handleAddCurrentToQueue}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-teal-900 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-md transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Agregar esta configuración a la cola
            </button>
            <button
              onClick={handleDownloadConfiguredScript}
              disabled={downloading}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-md transition-colors disabled:opacity-60"
            >
              <Download className="w-4 h-4" />
              {downloading ? 'Generando...' : 'Descargar strategy_quantiacs_ml.py (v1.4)'}
            </button>
            {downloadMsg && (
              <p className="text-xs text-teal-800 font-medium">{downloadMsg}</p>
            )}
            <div className="pt-2 border-t border-slate-100 flex flex-col items-start gap-1.5 text-xs">
              <button
                type="button"
                onClick={handleDownloadCustomNotebook}
                className="inline-flex items-center gap-1.5 font-medium text-teal-800 hover:text-teal-900"
              >
                <FileCode2 className="w-3.5 h-3.5" />
                Descargar Notebook v1.4 con tu cola ({expQueue.length}) (.ipynb)
              </button>
              <button
                type="button"
                onClick={() => handleDownloadAsset('Modulo_9_v1_3_Experimentos.ipynb', 'application/x-ipynb+json;charset=utf-8')}
                className="inline-flex items-center gap-1.5 text-slate-600 hover:text-teal-800"
              >
                <FileCode2 className="w-3.5 h-3.5" />
                Descargar Notebook M9 v1.3 (.ipynb)
              </button>
              <button
                type="button"
                onClick={() => handleDownloadAsset('Modulo_9_v1_2_Limpio.ipynb', 'application/x-ipynb+json;charset=utf-8')}
                className="inline-flex items-center gap-1.5 text-slate-600 hover:text-teal-800"
              >
                <FileCode2 className="w-3.5 h-3.5" />
                Descargar Notebook M9 v1.2 (.ipynb)
              </button>
              <button
                type="button"
                onClick={() => handleDownloadAsset('README_GUIA_QUANTIC.md', 'text/markdown;charset=utf-8')}
                className="inline-flex items-center gap-1.5 text-slate-600 hover:text-teal-800"
              >
                <BookOpen className="w-3.5 h-3.5" />
                Descargar Guía Completa (.md)
              </button>
              <button
                type="button"
                onClick={() => handleDownloadAsset('build_panel_pit_m1.py', 'text/x-python;charset=utf-8')}
                className="text-slate-600 hover:text-teal-800 underline underline-offset-2"
              >
                Descargar build_panel_pit_m1.py (local)
              </button>
              <button
                type="button"
                onClick={() => handleDownloadAsset('entrenar_ml_causal_real.py', 'text/x-python;charset=utf-8')}
                className="text-slate-600 hover:text-teal-800 underline underline-offset-2"
              >
                Descargar entrenar_ml_causal_real.py (local)
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Self-service Experiment Batch Code Generator */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Constructor de experimentos (genera tu propio código)</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Arma tu cola arriba, copia el bloque generado en la Celda 2 de Jupyter o descarga el notebook ya listo. No necesitas reescribir el motor.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleCopy('exp_block', generatedExperimentsCode)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-md transition-colors"
            >
              {copiedCmd === 'exp_block' ? <Check className="w-3.5 h-3.5 text-teal-700" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedCmd === 'exp_block' ? 'Copiado' : 'Copiar código Python'}
            </button>
          </div>
        </div>

        <div className="divide-y divide-slate-100 border border-slate-200 rounded-md">
          {expQueue.length === 0 ? (
            <div className="px-3 py-4 text-xs text-slate-500">Cola vacía. Usa los controles arriba y pulsa &ldquo;Agregar esta configuración a la cola&rdquo;.</div>
          ) : (
            expQueue.map((item) => {
              const past = getQueueItemPastMatch(item);
              return (
                <div key={item.id} className={`px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs ${past ? 'bg-amber-50/70' : ''}`}>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-mono font-medium text-slate-900">{item.nombre}</span>
                    <span className="text-slate-500">
                      {item.MODEL_MODE === 'ridge' ? 'Solo Ridge' : 'Ensamble (3)'} ·{' '}
                      {item.ALLOC_MODE === 'max_sharpe_mv'
                        ? 'Máx. Sharpe'
                        : item.ALLOC_MODE === 'blend_gmvp'
                          ? 'Mezcla GMVP (v1.2)'
                          : 'Pesos iguales'}{' '}
                      · rebalanceo {item.REBALANCE_STEP_DAYS}d · ajuste {Math.round(item.TURNOVER_SMOOTH * 100)}%
                      {item.ALLOC_MODE === 'max_sharpe_mv'
                        ? ` · defensa ${item.RISK_AVERSION.toFixed(1)} · freno ${item.TURNOVER_PENALTY.toFixed(1)}×`
                        : ''}
                      {item.USE_GVB_FTEST ? ' · Prueba F (Q)' : ''}
                      {item.USE_MICHAUD_REF ? ` · REF ${item.REF_FAMILY === 'skew_t' ? 'Skew-t' : 't-Student'}` : ''}
                      {item.USE_MICHAUD_D2 ? ' · Rebalanceo d2' : ''}
                      {item.USE_M5_FEATURES ? ' · Runs+asAR' : ''}
                      {item.USE_M5_REGIME_GATE ? ` · Hamilton (${Math.round(item.MIN_EQUITY_EXPOSURE * 100)}%)` : ''}
                      {item.USE_M5_TAIL_PENALTY ? ' · Colas EVT/HDR/GIRF' : ''}
                    </span>
                    {past && (
                      <span className="text-[11px] font-medium text-amber-900 bg-amber-100 border border-amber-200 rounded px-1.5 py-0.5">
                        Ya corrida · Sharpe {past.sharpe.toFixed(4)}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setExpQueue((prev) => prev.filter((x) => x.id !== item.id))}
                    className="text-slate-400 hover:text-rose-600 p-1"
                    aria-label="Quitar experimento"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>

        <pre className="bg-slate-900 text-slate-100 rounded-md p-3.5 text-[11px] font-mono overflow-x-auto leading-relaxed">
          {generatedExperimentsCode}
        </pre>
      </div>

      {/* How to run (zero jargon) */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">2. Cómo ejecutarlo sin saber programar</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Coloca el archivo descargado en la misma carpeta que tus notebooks (`.ipynb`). Abre un notebook nuevo en Jupyter, pega una sola línea y pulsa <strong className="text-slate-700">Shift + Enter</strong>.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {commands.map((item) => (
            <div key={item.key} className="border border-slate-200 rounded-md p-4 flex flex-col justify-between bg-slate-50">
              <div>
                <div className="text-xs font-semibold text-slate-800">{item.title}</div>
                <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">{item.note}</p>
              </div>
              <div className="mt-3 flex items-center justify-between gap-2 bg-slate-900 text-slate-100 rounded px-3 py-2">
                <code className="text-[11px] font-mono truncate">{item.cmd}</code>
                <button
                  onClick={() => handleCopy(item.key, item.cmd)}
                  className="text-slate-300 hover:text-white shrink-0"
                  aria-label="Copiar comando"
                >
                  {copiedCmd === item.key ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* A/B Experiment Comparator */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">3. Comparador de experimentos A/B</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Parte de tus 4 referencias reales de <strong className="font-medium text-slate-700">M8</strong> y guarda localmente tus corridas reales de Quantiacs (solo precio vs precio + SEC).
            </p>
          </div>
          <button
            onClick={handleExportExperiments}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-md whitespace-nowrap self-start sm:self-auto"
          >
            <Download className="w-3.5 h-3.5" />
            Exportar CSV
          </button>
        </div>

        <form onSubmit={handleAddExperiment} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end bg-slate-50 border border-slate-200 rounded-md p-3.5">
          <label className="block lg:col-span-2">
            <span className="text-[11px] font-medium text-slate-600 block mb-1">Nombre corrida</span>
            <input
              type="text"
              placeholder="Ej. M9 Precio+SEC"
              value={expName}
              onChange={(e) => setExpName(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded focus:border-teal-600 focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="text-[11px] font-medium text-slate-600 block mb-1">Modo</span>
            <select
              value={expMode}
              onChange={(e) => setExpMode(e.target.value)}
              className="w-full px-2 py-1.5 text-xs bg-white border border-slate-200 rounded focus:border-teal-600 focus:outline-none"
            >
              <option>Solo precio</option>
              <option>Precio + SEC</option>
              <option>Local M1–M5</option>
            </select>
          </label>
          <label className="block">
            <span className="text-[11px] font-medium text-slate-600 block mb-1">Sharpe neto</span>
            <input
              type="number"
              step="0.001"
              placeholder="0.95"
              value={expSharpe}
              onChange={(e) => setExpSharpe(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded font-mono focus:border-teal-600 focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="text-[11px] font-medium text-slate-600 block mb-1">|Max DD| %</span>
            <input
              type="number"
              step="0.01"
              placeholder="15.2"
              value={expMaxDd}
              onChange={(e) => setExpMaxDd(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded font-mono focus:border-teal-600 focus:outline-none"
            />
          </label>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded transition-colors whitespace-nowrap h-[30px]"
          >
            <Plus className="w-3.5 h-3.5" />
            Añadir
          </button>
          <label className="block sm:col-span-2 lg:col-span-2">
            <span className="text-[11px] font-medium text-slate-600 block mb-1">CAGR % (opcional)</span>
            <input
              type="number"
              step="0.01"
              placeholder="18.4"
              value={expCagr}
              onChange={(e) => setExpCagr(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded font-mono focus:border-teal-600 focus:outline-none"
            />
          </label>
          <label className="block sm:col-span-2 lg:col-span-4">
            <span className="text-[11px] font-medium text-slate-600 block mb-1">Notas (opcional)</span>
            <input
              type="text"
              placeholder="Ej. κ=1.5, U_MAX=8%, blend 55% ML / 45% GMVP"
              value={expNotes}
              onChange={(e) => setExpNotes(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded focus:border-teal-600 focus:outline-none"
            />
          </label>
        </form>
        {expErr && <p className="text-xs text-rose-700 font-medium">{expErr}</p>}

        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={allExperiments} margin={{ top: 8, right: 12, left: -10, bottom: 16 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#475569' }} />
              <YAxis yAxisId="left" tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
              <YAxis yAxisId="right" orientation="right" unit="%" tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
              <Tooltip contentStyle={{ fontSize: '12px', fontFamily: 'JetBrains Mono, monospace' }} />
              <Legend wrapperStyle={{ fontSize: '11px' }} />
              <Bar yAxisId="left" dataKey="sharpe" name="Sharpe Neto" fill="#0f766e" radius={[3, 3, 0, 0]} maxBarSize={36} />
              <Bar yAxisId="right" dataKey="maxDdPct" name="|Max DD| %" fill="#dc2626" radius={[3, 3, 0, 0]} maxBarSize={36} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="overflow-x-auto border border-slate-200 rounded-md">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="text-left font-medium px-3 py-2">Corrida</th>
                <th className="text-left font-medium px-3 py-2">Modo</th>
                <th className="text-right font-medium px-3 py-2">Sharpe</th>
                <th className="text-right font-medium px-3 py-2">CAGR</th>
                <th className="text-right font-medium px-3 py-2">|Max DD|</th>
                <th className="text-left font-medium px-3 py-2">Configuración usada / notas</th>
                <th className="text-right font-medium px-3 py-2 w-10"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {allExperiments.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="px-3 py-2 font-medium text-slate-900 whitespace-nowrap">{r.name}</td>
                  <td className="px-3 py-2 text-slate-600 whitespace-nowrap">{r.mode}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold text-teal-700">{r.sharpe.toFixed(4)}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700">{r.cagrPct.toFixed(2)}%</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-rose-700">{r.maxDdPct.toFixed(2)}%</td>
                  <td className="px-3 py-2 text-slate-500">{r.notes}</td>
                  <td className="px-3 py-2 text-right">
                    {!r.isBaseline && (
                      <button
                        onClick={() => handleRemoveRun(r.id)}
                        className="text-slate-400 hover:text-rose-600 p-1"
                        aria-label={`Eliminar ${r.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* CSV Visual Results Inspector */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">4. Visualiza tus resultados CSV aquí mismo</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Cuando tus scripts generen un archivo CSV en tu PC (ej. <span className="font-mono">m1_panel_fundamental_pit.csv</span> o <span className="font-mono">m8_ablaciones_resumen.csv</span>), súbelo aquí para explorarlo con tabla y gráfico.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto">
            <Upload className="w-3.5 h-3.5" />
            Subir archivo CSV
            <input type="file" accept=".csv,text/csv" onChange={handleFileUpload} className="hidden" />
          </label>
        </div>

        {csvError && <p className="text-xs text-rose-700 font-medium">{csvError}</p>}

        {!csvData ? (
          <div className="border border-dashed border-slate-300 rounded-md py-10 px-4 text-center text-xs text-slate-500">
            Tus archivos nunca salen de tu navegador (se procesan localmente en tu pantalla).
          </div>
        ) : (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
              <span className="text-slate-600">
                Archivo: <strong className="font-mono text-slate-900">{csvData.filename}</strong> · {csvData.rows.length} filas · {csvData.headers.length} columnas
              </span>
              {csvData.numericCols.length > 0 && (
                <div className="flex items-center gap-2">
                  <span className="text-slate-500">Graficar columna:</span>
                  <select
                    value={selectedMetric}
                    onChange={(e) => setSelectedMetric(e.target.value)}
                    className="px-2.5 py-1 border border-slate-200 rounded text-xs font-mono text-slate-900 bg-white"
                  >
                    {csvData.numericCols.map((col) => (
                      <option key={col} value={col}>
                        {col}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {chartData.length > 0 && (
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 8, right: 12, left: -8, bottom: 24 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#475569' }} angle={-25} textAnchor="end" interval={0} />
                    <YAxis tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={{ fontSize: '12px', fontFamily: 'JetBrains Mono, monospace' }} />
                    <Bar dataKey="value" name={selectedMetric} fill="#0f766e" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}

            <div className="overflow-x-auto border border-slate-200 rounded-md">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    {csvData.headers.slice(0, 10).map((h) => (
                      <th key={h} className="text-left font-medium px-3 py-2 whitespace-nowrap">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {csvData.rows.slice(0, 12).map((row, ri) => (
                    <tr key={ri} className="hover:bg-slate-50">
                      {csvData.headers.slice(0, 10).map((_, ci) => (
                        <td key={ci} className="px-3 py-2 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {row[ci] ?? ''}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
