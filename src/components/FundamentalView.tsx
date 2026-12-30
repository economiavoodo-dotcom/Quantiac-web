import React, { useMemo, useRef, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
  ReferenceLine,
} from 'recharts';
import { ArrowRight, Upload, RotateCcw, Download } from 'lucide-react';
import {
  M1_ROIC_REPAIRS,
  M1_SUMMARY,
  M1_WATCHLIST_AUDIT,
  M2_ARCHETYPES,
  M2_CLASSIFICATION,
  M2_MODEL_COUNTS,
  M2_SUMMARY,
  M3_TOP_COMPANIES,
  type ActiveCompanyPayload,
  type M2CompanyCsvRow,
} from '../data/quanticData';
import {
  computeDcfScenarios,
  computeDcfSensitivityMatrix,
  computeThreeStageDcf,
  downloadCsv,
  parseCsvObjects,
  pickNum,
  pickStr,
} from '../lib/quantMath';

interface FundamentalViewProps {
  activeCompany: ActiveCompanyPayload | null;
  onSendToStochastic: (payload: ActiveCompanyPayload) => void;
  onSendToEconometric: (payload: ActiveCompanyPayload) => void;
}

const DEFAULT_INPUTS = {
  ticker: 'EMPRESA_PROPIA',
  revenue0: 12500,
  operatingMargin: 18.5,
  roic: 21.0,
  growthStage1: 9.0,
  terminalGrowth: 2.5,
  wacc: 9.0,
  netDebt: 3200,
  sharesM: 140,
  marketPrice: 125,
  archetypeKey: 'ESTANDAR_INDUSTRIAL_CONSUMO',
};

function upsideCellTone(upsidePct: number): string {
  if (upsidePct >= 25) return 'bg-emerald-100 text-emerald-900 font-semibold';
  if (upsidePct >= 10) return 'bg-emerald-50 text-emerald-800';
  if (upsidePct <= -20) return 'bg-rose-100 text-rose-900 font-semibold';
  if (upsidePct <= -8) return 'bg-rose-50 text-rose-800';
  return 'bg-slate-50 text-slate-800';
}

export const FundamentalView: React.FC<FundamentalViewProps> = ({
  activeCompany,
  onSendToStochastic,
  onSendToEconometric,
}) => {
  const [sortBy, setSortBy] = useState<'count' | 'medianUpside' | 'vGreaterThanP'>('count');
  const [activeTab, setActiveTab] = useState<'calc' | 'm2' | 'm1'>('calc');
  const [csvCompanies, setCsvCompanies] = useState<M2CompanyCsvRow[]>([]);
  const [csvStatus, setCsvStatus] = useState<string>('');
  const [companySearch, setCompanySearch] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  // Company-applicable DCF state (initialized from activeCompany when present)
  const [ticker, setTicker] = useState<string>(activeCompany?.ticker ?? DEFAULT_INPUTS.ticker);
  const [archetypeKey, setArchetypeKey] = useState<string>(DEFAULT_INPUTS.archetypeKey);
  const [revenue0, setRevenue0] = useState<number>(activeCompany?.revenue0 ?? DEFAULT_INPUTS.revenue0);
  const [operatingMargin, setOperatingMargin] = useState<number>(
    activeCompany?.operatingMargin ?? DEFAULT_INPUTS.operatingMargin,
  );
  const [roic, setRoic] = useState<number>(activeCompany?.roic ?? DEFAULT_INPUTS.roic);
  const [growthStage1, setGrowthStage1] = useState<number>(
    activeCompany?.growthStage1 ?? DEFAULT_INPUTS.growthStage1,
  );
  const [terminalGrowth, setTerminalGrowth] = useState<number>(
    activeCompany?.terminalGrowth ?? DEFAULT_INPUTS.terminalGrowth,
  );
  const [wacc, setWacc] = useState<number>(activeCompany?.wacc ?? DEFAULT_INPUTS.wacc);
  const [netDebt, setNetDebt] = useState<number>(activeCompany?.netDebt ?? DEFAULT_INPUTS.netDebt);
  const [sharesM, setSharesM] = useState<number>(activeCompany?.sharesM ?? DEFAULT_INPUTS.sharesM);
  const [marketPrice, setMarketPrice] = useState<number>(
    activeCompany?.marketPrice ?? DEFAULT_INPUTS.marketPrice,
  );
  const [refNotebookV0, setRefNotebookV0] = useState<number | null>(
    activeCompany?.intrinsicPrice ?? null,
  );

  const dcfInputs = useMemo(
    () => ({
      revenue0,
      operatingMargin: operatingMargin / 100,
      taxRate: 0.21,
      roic: roic / 100,
      growthStage1: growthStage1 / 100,
      terminalGrowth: terminalGrowth / 100,
      wacc: wacc / 100,
      netDebt,
      sharesM,
      marketPrice,
    }),
    [revenue0, operatingMargin, roic, growthStage1, terminalGrowth, wacc, netDebt, sharesM, marketPrice],
  );

  const dcf = useMemo(() => computeThreeStageDcf(dcfInputs), [dcfInputs]);
  const scenarios = useMemo(() => computeDcfScenarios(dcfInputs), [dcfInputs]);
  const sensitivity = useMemo(() => computeDcfSensitivityMatrix(dcfInputs), [dcfInputs]);

  const selectedArchetype = useMemo(
    () => M2_ARCHETYPES.find((a) => a.archetype === archetypeKey) ?? M2_ARCHETYPES[0],
    [archetypeKey],
  );

  // Cross-check valuation using archetype median EV/EBITDA and global LOO EV/Sales
  const multiplesCrossCheck = useMemo(() => {
    const ebit = revenue0 * (operatingMargin / 100);
    // Conservative D&A proxy (22% of EBIT) solely for comparative multiple check
    const estEbitda = ebit * 1.22;
    const evByEvEbitda = estEbitda * selectedArchetype.medianEvEbitda;
    const priceByEvEbitda = Math.max(0, (evByEvEbitda - netDebt) / Math.max(sharesM, 0.01));
    const evBySales = revenue0 * M2_SUMMARY.looEvSales;
    const priceBySales = Math.max(0, (evBySales - netDebt) / Math.max(sharesM, 0.01));
    return {
      estEbitda,
      priceByEvEbitda,
      upsideEvEbitda: ((priceByEvEbitda - marketPrice) / Math.max(marketPrice, 0.01)) * 100,
      priceBySales,
      upsideSales: ((priceBySales - marketPrice) / Math.max(marketPrice, 0.01)) * 100,
    };
  }, [revenue0, operatingMargin, netDebt, sharesM, marketPrice, selectedArchetype]);

  const sortedArchetypes = useMemo(() => {
    return [...M2_ARCHETYPES].sort((a, b) => {
      if (sortBy === 'medianUpside') return b.medianUpside - a.medianUpside;
      if (sortBy === 'vGreaterThanP') return b.vGreaterThanP - a.vGreaterThanP;
      return b.count - a.count;
    });
  }, [sortBy]);

  const archetypeChart = sortedArchetypes.map((a) => ({
    name: a.label.split(' ')[0],
    fullLabel: a.label,
    upsidePct: Number((a.medianUpside * 100).toFixed(1)),
  }));

  const filteredCsvCompanies = useMemo(() => {
    const q = companySearch.trim().toLowerCase();
    return csvCompanies
      .filter((r) => !q || r.ticker.toLowerCase().includes(q) || (r.archetype ?? '').toLowerCase().includes(q))
      .sort((a, b) => b.upsidePct - a.upsidePct);
  }, [csvCompanies, companySearch]);

  const loadSnapshotPrice = (row: (typeof M3_TOP_COMPANIES)[number]) => {
    setTicker(row.ticker);
    setMarketPrice(Number(row.price0.toFixed(2)));
    setRefNotebookV0(Number(row.intrinsicPrice.toFixed(2)));
    setActiveTab('calc');
  };

  const loadCsvCompany = (row: M2CompanyCsvRow) => {
    setTicker(row.ticker);
    setMarketPrice(Number(row.price0.toFixed(2)));
    setRefNotebookV0(Number(row.intrinsicPrice.toFixed(2)));
    if (row.archetype && M2_ARCHETYPES.some((a) => a.archetype === row.archetype)) {
      setArchetypeKey(row.archetype);
    }
    if (row.revenue0 && row.revenue0 > 0) {
      setRevenue0(row.revenue0 > 1e6 ? Number((row.revenue0 / 1e6).toFixed(0)) : Math.round(row.revenue0));
    }
    if (row.operatingMargin !== undefined) {
      const pct = Math.abs(row.operatingMargin) <= 1 ? row.operatingMargin * 100 : row.operatingMargin;
      setOperatingMargin(Number(Math.max(1, Math.min(60, pct)).toFixed(1)));
    }
    if (row.roic !== undefined) {
      const pct = Math.abs(row.roic) <= 1.5 ? row.roic * 100 : row.roic;
      setRoic(Number(Math.max(3, Math.min(60, pct)).toFixed(1)));
    }
    if (row.wacc !== undefined) {
      const pct = Math.abs(row.wacc) <= 0.4 ? row.wacc * 100 : row.wacc;
      setWacc(Number(Math.max(4.5, Math.min(18, pct)).toFixed(2)));
    }
    if (row.netDebt !== undefined) {
      setNetDebt(Math.abs(row.netDebt) > 1e6 ? Number((row.netDebt / 1e6).toFixed(0)) : Math.round(row.netDebt));
    }
    if (row.sharesM !== undefined && row.sharesM > 0) {
      setSharesM(row.sharesM > 1e5 ? Number((row.sharesM / 1e6).toFixed(1)) : Number(row.sharesM.toFixed(1)));
    }
    setActiveTab('calc');
  };

  const handleUploadM2Csv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const rawRows = parseCsvObjects(text);
      const parsed: M2CompanyCsvRow[] = [];
      for (const r of rawRows) {
        const tk = pickStr(r, ['ticker', 'symbol', 'activo']);
        const p0 = pickNum(r, ['precio_mercado', 'price', 'close', 'p0', 'market_price']);
        const v0 = pickNum(r, ['valor_intrinseco_accion', 'v0', 'intrinsic_price', 'fair_value', 'valor_intrinseco']);
        if (!tk || p0 === undefined || v0 === undefined) continue;
        const upsideRaw = pickNum(r, ['upside_pct', 'upside']);
        const upsidePct =
          upsideRaw !== undefined
            ? Math.abs(upsideRaw) <= 5
              ? upsideRaw * 100
              : upsideRaw
            : ((v0 - p0) / Math.max(p0, 1e-6)) * 100;
        parsed.push({
          ticker: tk.toUpperCase(),
          archetype: pickStr(r, ['arquetipo', 'archetype']),
          model: pickStr(r, ['modelo_usado', 'modelo', 'model']),
          price0: p0,
          intrinsicPrice: v0,
          upsidePct,
          revenue0: pickNum(r, ['revenue', 'ingresos', 'revenue_0', 'sales', 'total_revenue']),
          operatingMargin: pickNum(r, ['operating_margin', 'margen_operativo', 'ebit_margin']),
          roic: pickNum(r, ['roic_ajustado', 'roic_organico', 'roic']),
          wacc: pickNum(r, ['wacc', 'ke_wacc']),
          netDebt: pickNum(r, ['net_debt', 'deuda_neta']),
          sharesM: pickNum(r, ['shares_diluted', 'acciones_diluidas', 'shares']),
          classification: pickStr(r, ['clasificacion_m2', 'clasificacion', 'classification']),
        });
      }
      if (parsed.length === 0) {
        setCsvStatus('No se detectaron columnas válidas (ticker, precio_mercado, valor_intrinseco_accion).');
      } else {
        setCsvCompanies(parsed);
        setCsvStatus(`${parsed.length} empresas reales cargadas desde ${file.name}. Haz clic en una fila para valorarla.`);
      }
    } catch {
      setCsvStatus('No se pudo leer el archivo CSV.');
    }
    e.target.value = '';
  };

  const buildPayload = (): ActiveCompanyPayload => ({
    ticker: ticker.trim().toUpperCase() || 'EMPRESA',
    source: 'M2 DCF 3 etapas',
    marketPrice,
    intrinsicPrice: Number(dcf.intrinsicPrice.toFixed(2)),
    revenue0,
    operatingMargin,
    roic,
    growthStage1,
    terminalGrowth,
    wacc,
    netDebt,
    sharesM,
  });

  const handleExportDcf = () => {
    downloadCsv(
      `quantic_m2_dcf_${(ticker || 'empresa').toLowerCase()}.csv`,
      ['year', 'growth_pct', 'revenue_M', 'ebit_M', 'nopat_M', 'reinvestment_M', 'fcff_M', 'pv_fcff_M'],
      dcf.projections.map((p) => [
        p.year,
        (p.growth * 100).toFixed(2),
        p.revenue.toFixed(1),
        p.ebit.toFixed(1),
        p.nopat.toFixed(1),
        p.reinvestment.toFixed(1),
        p.fcff.toFixed(1),
        p.pvFcff.toFixed(1),
      ]),
    );
  };

  const resetInputs = () => {
    setTicker(DEFAULT_INPUTS.ticker);
    setArchetypeKey(DEFAULT_INPUTS.archetypeKey);
    setRevenue0(DEFAULT_INPUTS.revenue0);
    setOperatingMargin(DEFAULT_INPUTS.operatingMargin);
    setRoic(DEFAULT_INPUTS.roic);
    setGrowthStage1(DEFAULT_INPUTS.growthStage1);
    setTerminalGrowth(DEFAULT_INPUTS.terminalGrowth);
    setWacc(DEFAULT_INPUTS.wacc);
    setNetDebt(DEFAULT_INPUTS.netDebt);
    setSharesM(DEFAULT_INPUTS.sharesM);
    setMarketPrice(DEFAULT_INPUTS.marketPrice);
    setRefNotebookV0(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <p className="text-xs font-medium text-teal-700 mb-1">Módulo 1 v1.3.0 · Módulo 2 v6.1.0</p>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Selección, saneamiento y valoración por empresa
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Valora cualquier compañía con escenarios Bear/Base/Bull, sensibilidad WACC×g∞ y múltiplos de arquetipo, o importa tu archivo <span className="font-mono text-xs">m2_valoraciones.csv</span>.
          </p>
        </div>
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start sm:self-auto shrink-0">
          {(
            [
              ['calc', 'Estación DCF'],
              ['m2', 'Arquetipos M2'],
              ['m1', 'Auditoría M1'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setActiveTab(key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                activeTab === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Summary metric row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <span className="text-xs text-slate-500">Empresas M1 → M2</span>
          <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900">
            {M1_SUMMARY.totalCompanies}
          </div>
          <span className="text-xs text-slate-500">{M1_SUMMARY.annualRecords} registros anuales</span>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <span className="text-xs text-slate-500">ROIC ex-Goodwill ajustado</span>
          <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900">
            {M2_SUMMARY.roicExGoodwillAdjusted}
          </div>
          <span className="text-xs text-slate-500">{M2_SUMMARY.turnarounds} turnarounds en 3 esc.</span>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <span className="text-xs text-slate-500">Valor intrínseco V0 &gt; P</span>
          <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900">
            {M2_SUMMARY.vGreaterThanP} / {M2_SUMMARY.totalCompanies}
          </div>
          <span className="text-xs text-slate-500">0 valoraciones negativas</span>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <span className="text-xs text-slate-500">Múltiplos LOO globales</span>
          <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900">
            {M2_SUMMARY.looEvEbitda}x
          </div>
          <span className="text-xs text-slate-500">EV/EBITDA · P/E {M2_SUMMARY.looPE}x</span>
        </div>
      </div>

      {activeTab === 'calc' && (
        <div className="space-y-6">
          {/* Active company bar + CSV importer */}
          <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <label className="text-xs text-slate-500 flex items-center gap-2">
                <span>Ticker</span>
                <input
                  type="text"
                  value={ticker}
                  onChange={(e) => setTicker(e.target.value.toUpperCase())}
                  className="w-28 px-2.5 py-1.5 font-mono text-xs font-semibold text-slate-900 border border-slate-200 rounded-md focus:border-teal-600 focus:outline-none"
                />
              </label>
              <label className="text-xs text-slate-500 flex items-center gap-2">
                <span>Arquetipo</span>
                <select
                  value={archetypeKey}
                  onChange={(e) => setArchetypeKey(e.target.value)}
                  className="px-2.5 py-1.5 text-xs text-slate-800 border border-slate-200 rounded-md focus:border-teal-600 focus:outline-none max-w-[230px]"
                >
                  {M2_ARCHETYPES.map((a) => (
                    <option key={a.archetype} value={a.archetype}>
                      {a.label} ({a.medianEvEbitda.toFixed(1)}x)
                    </option>
                  ))}
                </select>
              </label>
              <div className="flex items-center gap-1.5 text-xs">
                <span className="text-slate-400">Refs reales:</span>
                {['CVS', 'CAH', 'HBAN', 'UNH', 'AVGO'].map((tk) => {
                  const found = M3_TOP_COMPANIES.find((r) => r.ticker === tk);
                  if (!found) return null;
                  return (
                    <button
                      key={tk}
                      onClick={() => loadSnapshotPrice(found)}
                      className={`px-2 py-1 font-mono text-[11px] rounded border transition-colors whitespace-nowrap ${
                        ticker === tk
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {tk}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileRef}
                type="file"
                accept=".csv,text/csv"
                onChange={handleUploadM2Csv}
                className="hidden"
              />
              <button
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                Cargar m2_valoraciones.csv
              </button>
              <button
                onClick={() => onSendToStochastic(buildPayload())}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-md transition-colors whitespace-nowrap"
              >
                Enviar a Markov y Reverse DCF
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => onSendToEconometric(buildPayload())}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
              >
                Ir a M5
              </button>
            </div>
          </div>

          {csvStatus && (
            <div className="text-xs text-slate-600 px-1">{csvStatus}</div>
          )}

          {/* Optional uploaded M2 table */}
          {csvCompanies.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-semibold text-slate-900">
                  Universo cargado desde CSV ({filteredCsvCompanies.length} / {csvCompanies.length})
                </div>
                <input
                  type="text"
                  placeholder="Filtrar ticker o arquetipo..."
                  value={companySearch}
                  onChange={(e) => setCompanySearch(e.target.value)}
                  className="px-3 py-1.5 text-xs border border-slate-200 rounded-md focus:border-teal-600 focus:outline-none w-52"
                />
              </div>
              <div className="max-h-60 overflow-y-auto overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-500 border-b border-slate-200 sticky top-0">
                    <tr>
                      <th className="text-left font-medium px-4 py-2">Ticker</th>
                      <th className="text-left font-medium px-3 py-2">Arquetipo / Modelo</th>
                      <th className="text-right font-medium px-3 py-2">Precio</th>
                      <th className="text-right font-medium px-3 py-2">V0</th>
                      <th className="text-right font-medium px-4 py-2">Upside</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredCsvCompanies.slice(0, 60).map((row) => (
                      <tr
                        key={row.ticker}
                        onClick={() => loadCsvCompany(row)}
                        className={`cursor-pointer hover:bg-teal-50/50 transition-colors ${
                          ticker === row.ticker ? 'bg-teal-50/70' : ''
                        }`}
                      >
                        <td className="px-4 py-2 font-mono font-semibold text-slate-900">{row.ticker}</td>
                        <td className="px-3 py-2 text-slate-600 truncate max-w-[240px]">
                          {row.archetype ?? row.model ?? 'N/D'}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700">
                          ${row.price0.toFixed(2)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-900">
                          ${row.intrinsicPrice.toFixed(2)}
                        </td>
                        <td
                          className={`px-4 py-2 text-right font-mono tabular-nums font-medium ${
                            row.upsidePct >= 0 ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {row.upsidePct >= 0 ? '+' : ''}
                          {row.upsidePct.toFixed(1)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Main DCF Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-lg p-5 space-y-3.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Inputs fundamentales — {ticker || 'Empresa'}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    DCF FCFF 3 etapas con tasa de reinversión g / ROIC y convergencia años 4–10.
                  </p>
                </div>
                <button
                  onClick={resetInputs}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 whitespace-nowrap"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset
                </button>
              </div>

              {(
                [
                  { label: 'Ingresos año 0 ($M)', val: revenue0, set: setRevenue0, min: 100, max: 150000, step: 100, suffix: '' },
                  { label: 'Margen operativo EBIT (%)', val: operatingMargin, set: setOperatingMargin, min: 2, max: 55, step: 0.5, suffix: '%' },
                  { label: 'ROIC orgánico (%)', val: roic, set: setRoic, min: 4, max: 55, step: 0.5, suffix: '%' },
                  { label: 'Crecimiento etapa 1 (%)', val: growthStage1, set: setGrowthStage1, min: -8, max: 28, step: 0.5, suffix: '%' },
                  { label: 'Crecimiento terminal g∞ (%)', val: terminalGrowth, set: setTerminalGrowth, min: 0.5, max: 4.5, step: 0.1, suffix: '%' },
                  { label: 'WACC (%)', val: wacc, set: setWacc, min: 5.0, max: 16, step: 0.25, suffix: '%' },
                  { label: 'Deuda neta ($M)', val: netDebt, set: setNetDebt, min: -20000, max: 60000, step: 250, suffix: '' },
                  { label: 'Acciones diluidas (M)', val: sharesM, set: setSharesM, min: 10, max: 3000, step: 5, suffix: '' },
                  { label: 'Precio mercado ($)', val: marketPrice, set: setMarketPrice, min: 5, max: 1500, step: 1, suffix: '' },
                ] as const
              ).map((ctrl) => (
                <div key={ctrl.label} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-slate-600">{ctrl.label}</span>
                    <input
                      type="number"
                      value={ctrl.val}
                      step={ctrl.step}
                      onChange={(e) => {
                        const n = Number(e.target.value);
                        if (Number.isFinite(n)) ctrl.set(n);
                      }}
                      className="w-24 text-right px-2 py-0.5 font-mono tabular-nums font-medium text-slate-900 border border-slate-200 rounded focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                  <input
                    type="range"
                    min={ctrl.min}
                    max={ctrl.max}
                    step={ctrl.step}
                    value={Math.max(ctrl.min, Math.min(ctrl.max, ctrl.val))}
                    onChange={(e) => ctrl.set(Number(e.target.value))}
                    className="w-full accent-teal-700 cursor-pointer"
                  />
                </div>
              ))}
            </div>

            <div className="lg:col-span-3 space-y-6">
              {/* Top valuation KPIs */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-lg p-4">
                  <span className="text-xs text-slate-500">Valor intrínseco V0</span>
                  <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900">
                    ${dcf.intrinsicPrice.toFixed(2)}
                  </div>
                  {refNotebookV0 !== null && (
                    <span className="text-[11px] font-mono text-slate-500">
                      Ref M2: ${refNotebookV0.toFixed(2)}
                    </span>
                  )}
                </div>
                <div className="bg-white border border-slate-200 rounded-lg p-4">
                  <span className="text-xs text-slate-500">Upside vs mercado</span>
                  <div
                    className={`mt-1 text-xl font-semibold font-mono tabular-nums ${
                      dcf.upsidePct >= 15
                        ? 'text-emerald-700'
                        : dcf.upsidePct <= -15
                          ? 'text-rose-700'
                          : 'text-amber-700'
                    }`}
                  >
                    {dcf.upsidePct >= 0 ? '+' : ''}
                    {dcf.upsidePct.toFixed(1)}%
                  </div>
                  <span className="text-[11px] text-slate-500">{dcf.classification}</span>
                </div>
                <div className="bg-white border border-slate-200 rounded-lg p-4">
                  <span className="text-xs text-slate-500">Cruce EV/EBITDA ({selectedArchetype.medianEvEbitda.toFixed(1)}x)</span>
                  <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900">
                    ${multiplesCrossCheck.priceByEvEbitda.toFixed(2)}
                  </div>
                  <span className={`text-[11px] font-mono ${multiplesCrossCheck.upsideEvEbitda >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                    {multiplesCrossCheck.upsideEvEbitda >= 0 ? '+' : ''}
                    {multiplesCrossCheck.upsideEvEbitda.toFixed(1)}% vs P0
                  </span>
                </div>
                <div className="bg-white border border-slate-200 rounded-lg p-4">
                  <span className="text-xs text-slate-500">Peso Valor Terminal</span>
                  <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900">
                    {dcf.tvSharePct.toFixed(1)}%
                  </div>
                  <span className="text-[11px] font-mono text-slate-500">
                    EV/S impl.: {dcf.impliedEvSales.toFixed(2)}x
                  </span>
                </div>
              </div>

              {/* Bear / Base / Bull Scenarios */}
              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Escenarios Bear / Base / Bull ({ticker || 'Empresa'})
                  </h3>
                  <button
                    onClick={handleExportDcf}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 hover:text-teal-900 whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Exportar flujo CSV
                  </button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="text-left font-medium px-5 py-2">Escenario</th>
                        <th className="text-right font-medium px-3 py-2">g1 (%)</th>
                        <th className="text-right font-medium px-3 py-2">EBIT (%)</th>
                        <th className="text-right font-medium px-3 py-2">WACC (%)</th>
                        <th className="text-right font-medium px-3 py-2">V0 ($)</th>
                        <th className="text-right font-medium px-3 py-2">Upside</th>
                        <th className="text-left font-medium px-5 py-2">Diagnóstico</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {scenarios.map((sc) => (
                        <tr key={sc.name} className={sc.name === 'Base' ? 'bg-slate-50/70' : ''}>
                          <td className="px-5 py-2 font-semibold text-slate-900">{sc.name}</td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700">{sc.growthStage1Pct.toFixed(1)}%</td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700">{sc.operatingMarginPct.toFixed(1)}%</td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700">{sc.waccPct.toFixed(2)}%</td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold text-slate-900">
                            ${sc.intrinsicPrice.toFixed(2)}
                          </td>
                          <td
                            className={`px-3 py-2 text-right font-mono tabular-nums font-medium ${
                              sc.upsidePct >= 0 ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            {sc.upsidePct >= 0 ? '+' : ''}
                            {sc.upsidePct.toFixed(1)}%
                          </td>
                          <td className="px-5 py-2 font-mono text-[11px] text-slate-600">{sc.classification}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* 5x5 Sensitivity Grid WACC x g_inf */}
              <div className="bg-white border border-slate-200 rounded-lg p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Matriz de sensibilidad — Upside (%) por WACC × g∞
                  </h3>
                  <span className="text-xs text-slate-500">
                    Cruce EV/Ventas global ({M2_SUMMARY.looEvSales}x): ${multiplesCrossCheck.priceBySales.toFixed(2)}
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr>
                        <th className="text-left font-medium text-slate-500 px-2 py-1.5 border-b border-slate-200">
                          WACC \ g∞
                        </th>
                        {sensitivity.gInfAxis.map((g) => (
                          <th
                            key={g}
                            className="text-right font-mono font-medium text-slate-600 px-2 py-1.5 border-b border-slate-200"
                          >
                            {(g * 100).toFixed(1)}%
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {sensitivity.waccAxis.map((w, rIdx) => (
                        <tr key={w}>
                          <td className="font-mono font-medium text-slate-700 px-2 py-1.5 border-b border-slate-100">
                            {(w * 100).toFixed(2)}%
                          </td>
                          {sensitivity.cells[rIdx].map((up, cIdx) => (
                            <td
                              key={cIdx}
                              className={`text-right font-mono tabular-nums px-2 py-1.5 border border-white ${upsideCellTone(up)}`}
                            >
                              {up >= 0 ? '+' : ''}
                              {up.toFixed(1)}%
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* FCFF Chart */}
              <div className="bg-white border border-slate-200 rounded-lg p-5">
                <h3 className="text-sm font-semibold text-slate-900 mb-3">
                  Proyección FCFF y valor presente ($M) — EV: ${(dcf.enterpriseValue / 1000).toFixed(2)}B
                </h3>
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={dcf.projections}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                      <XAxis dataKey="year" tickFormatter={(v) => `A${v}`} tick={{ fontSize: 11, fill: '#475569' }} />
                      <YAxis tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                      <Tooltip
                        formatter={(val: number) => [`$${val.toFixed(1)}M`, '']}
                        contentStyle={{ fontSize: '12px', fontFamily: 'JetBrains Mono, monospace' }}
                      />
                      <Bar dataKey="fcff" name="FCFF Nominal" fill="#94a3b8" radius={[3, 3, 0, 0]} />
                      <Bar dataKey="pvFcff" name="VP FCFF" fill="#0f766e" radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'm2' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-lg p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">Mediana de upside por arquetipo</h2>
                  <p className="text-xs text-slate-500">Distribución real de las 214 compañías valoradas en M2 v6.1.0.</p>
                </div>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={archetypeChart} margin={{ top: 8, right: 12, left: -6, bottom: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis
                      dataKey="name"
                      tick={{ fontSize: 10, fill: '#475569' }}
                      interval={0}
                      angle={-25}
                      textAnchor="end"
                    />
                    <YAxis tick={{ fontSize: 11, fill: '#475569' }} unit="%" axisLine={false} tickLine={false} />
                    <Tooltip
                      formatter={(val: number) => [`${val}%`, 'Mediana Upside']}
                      labelFormatter={(_, payload) => payload?.[0]?.payload?.fullLabel ?? ''}
                      contentStyle={{ fontSize: '12px', fontFamily: 'JetBrains Mono, monospace' }}
                    />
                    <ReferenceLine y={0} stroke="#64748b" />
                    <Bar dataKey="upsidePct" radius={[3, 3, 0, 0]} maxBarSize={36}>
                      {archetypeChart.map((entry) => (
                        <Cell
                          key={entry.fullLabel}
                          fill={entry.upsidePct >= 0 ? '#16a34a' : '#dc2626'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Clasificación final M2</h2>
                <p className="text-xs text-slate-500 mt-0.5">214 empresas distribuidas en 16 modelos.</p>
                <div className="mt-4 space-y-3">
                  {M2_CLASSIFICATION.map((cls) => (
                    <div key={cls.label}>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="font-medium text-slate-700">{cls.label}</span>
                        <span className="font-mono tabular-nums text-slate-900">
                          {cls.count} ({((cls.count / 214) * 100).toFixed(1)}%)
                        </span>
                      </div>
                      <div className="h-2 bg-slate-100 rounded overflow-hidden">
                        <div
                          className="h-full rounded"
                          style={{
                            width: `${(cls.count / 214) * 100}%`,
                            backgroundColor: cls.color,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="mt-5 pt-4 border-t border-slate-100">
                <p className="text-xs font-medium text-slate-700 mb-2">Modelos principales enrutados</p>
                <div className="space-y-1.5 text-xs">
                  {M2_MODEL_COUNTS.slice(0, 6).map((m) => (
                    <div key={m.model} className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-slate-600 truncate">{m.model}</span>
                      <span className="font-mono tabular-nums font-medium text-slate-900">{m.count}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Resumen por arquetipo de industria (12)</h2>
                <p className="text-xs text-slate-500">Haz clic en cualquier arquetipo para aplicar sus múltiplos en la Estación DCF.</p>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <span className="text-slate-500">Ordenar:</span>
                {(
                  [
                    ['count', 'Empresas'],
                    ['medianUpside', 'Upside'],
                    ['vGreaterThanP', 'V0 > P'],
                  ] as const
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    onClick={() => setSortBy(k)}
                    className={`px-2 py-1 rounded ${sortBy === k ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="text-left font-medium px-5 py-2.5">Arquetipo</th>
                    <th className="text-right font-medium px-4 py-2.5">N</th>
                    <th className="text-right font-medium px-4 py-2.5">Mediana Upside</th>
                    <th className="text-right font-medium px-4 py-2.5">EV/EBITDA</th>
                    <th className="text-right font-medium px-4 py-2.5">TV/EBITDA</th>
                    <th className="text-right font-medium px-5 py-2.5">V0 &gt; P</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sortedArchetypes.map((row) => (
                    <tr
                      key={row.archetype}
                      onClick={() => {
                        setArchetypeKey(row.archetype);
                        setActiveTab('calc');
                      }}
                      className="cursor-pointer hover:bg-teal-50/40 transition-colors"
                    >
                      <td className="px-5 py-2.5">
                        <div className="font-medium text-slate-900">{row.label}</div>
                        <div className="font-mono text-[11px] text-slate-500">{row.archetype}</div>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-800">{row.count}</td>
                      <td
                        className={`px-4 py-2.5 text-right font-mono tabular-nums font-medium ${
                          row.medianUpside >= 0 ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {row.medianUpside >= 0 ? '+' : ''}
                        {(row.medianUpside * 100).toFixed(1)}%
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                        {row.medianEvEbitda.toFixed(1)}x
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                        {row.medianTvEbitda !== null ? `${row.medianTvEbitda.toFixed(2)}x` : 'N/A'}
                      </td>
                      <td className="px-5 py-2.5 text-right font-mono tabular-nums text-slate-800">
                        {row.vGreaterThanP}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'm1' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="text-base font-semibold text-slate-900">Saneamiento trazable de ROIC (11 casos)</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Haz clic en una fila para precargar su ROIC ajustado en la Estación DCF.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="text-left font-medium px-5 py-2.5">Ticker</th>
                    <th className="text-right font-medium px-4 py-2.5">ROIC Raw</th>
                    <th className="text-right font-medium px-4 py-2.5">Ajustado</th>
                    <th className="text-left font-medium px-5 py-2.5">Fuente</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {M1_ROIC_REPAIRS.map((r) => (
                    <tr
                      key={r.ticker}
                      onClick={() => {
                        setTicker(r.ticker);
                        setRoic(Number((r.roicAdjusted * 100).toFixed(1)));
                        setActiveTab('calc');
                      }}
                      className="cursor-pointer hover:bg-teal-50/40"
                    >
                      <td className="px-5 py-2.5 font-mono font-semibold text-slate-900">{r.ticker}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600">
                        {(r.roicRaw * 100).toFixed(2)}%
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-medium text-teal-700">
                        {(r.roicAdjusted * 100).toFixed(2)}%
                      </td>
                      <td className="px-5 py-2.5 font-mono text-[11px] text-slate-600">{r.source}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="space-y-6">
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200">
                <h2 className="text-base font-semibold text-slate-900">Auditoría de watchlist incorporada (9)</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Empresas agregadas vía rescate SEC EDGAR (41 / 42 incluidas en Quantiacs).
                </p>
              </div>
              <div className="divide-y divide-slate-100">
                {M1_WATCHLIST_AUDIT.map((w) => (
                  <div key={w.ticker} className="px-5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-slate-900 w-14">{w.ticker}</span>
                      <span className="font-mono text-slate-500">{w.model}</span>
                    </div>
                    <span className="text-slate-600 sm:text-right">{w.issue}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <h2 className="text-base font-semibold text-slate-900 mb-3">Reparaciones de acciones diluidas</h2>
              <div className="divide-y divide-slate-100 text-xs">
                {M1_SUMMARY.shareRepairs.map((sr) => (
                  <button
                    key={sr.ticker}
                    onClick={() => {
                      setTicker(sr.ticker);
                      setSharesM(Number((sr.shares / 1e6).toFixed(1)));
                      setActiveTab('calc');
                    }}
                    className="w-full py-2 flex items-center justify-between gap-3 hover:bg-teal-50/40 px-2 rounded transition-colors"
                  >
                    <span className="font-mono font-semibold text-slate-900">{sr.ticker}</span>
                    <span className="font-mono tabular-nums text-slate-700">
                      {(sr.shares / 1e6).toFixed(1)}M acciones
                    </span>
                    <span className="font-mono text-[11px] text-slate-500">{sr.source}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
