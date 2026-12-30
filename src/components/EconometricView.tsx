import React, { useMemo, useRef, useState } from 'react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
} from 'recharts';
import { ArrowRight, Upload } from 'lucide-react';
import {
  M5_BRKB_DIAGNOSTIC,
  M5_TOP_COMPANIES,
  M6_CANDIDATES,
  M6_M7_POSITIONS,
  type ActiveCompanyPayload,
  type M5CompanyRow,
} from '../data/quanticData';
import {
  analyzePriceSeries,
  computeGirfCurve,
  parseCsvObjects,
  pickNum,
  pickStr,
  type PriceSeriesAnalysis,
} from '../lib/quantMath';

interface EconometricViewProps {
  activeCompany: ActiveCompanyPayload | null;
  onSelectCompany: (payload: ActiveCompanyPayload) => void;
  onSendToStochastic: (payload: ActiveCompanyPayload) => void;
  onSendToTechnical: (payload: ActiveCompanyPayload) => void;
}

export const EconometricView: React.FC<EconometricViewProps> = ({
  activeCompany,
  onSelectCompany,
  onSendToStochastic,
  onSendToTechnical,
}) => {
  const m5FileRef = useRef<HTMLInputElement | null>(null);
  const priceFileRef = useRef<HTMLInputElement | null>(null);

  const [m5Rows, setM5Rows] = useState<M5CompanyRow[]>(M5_TOP_COMPANIES);
  const [m5Search, setM5Search] = useState('');
  const [m5CsvMsg, setM5CsvMsg] = useState('');

  const [selectedTicker, setSelectedTicker] = useState<string>(
    activeCompany?.ticker && M5_TOP_COMPANIES.some((r) => r.ticker === activeCompany.ticker)
      ? activeCompany.ticker
      : M5_BRKB_DIAGNOSTIC.ticker,
  );

  // GIRF interactive parameters
  const [p11, setP11] = useState(M5_BRKB_DIAGNOSTIC.p11Reg);
  const [phi1Pos, setPhi1Pos] = useState(M5_BRKB_DIAGNOSTIC.phi1Pos);
  const [phi1Neg, setPhi1Neg] = useState(M5_BRKB_DIAGNOSTIC.phi1Neg);
  const [kappaSigma, setKappaSigma] = useState(1.65);
  const [shockAtr, setShockAtr] = useState(1.5);
  const [filterMode, setFilterMode] = useState<'all' | 'active' | 'rejected'>('all');

  // Client-side OHLC/Close CSV analyzer state
  const [seriesAnalysis, setSeriesAnalysis] = useState<PriceSeriesAnalysis | null>(null);
  const [priceCsvMsg, setPriceCsvMsg] = useState('');

  const activeSet = useMemo(() => new Set(M6_M7_POSITIONS.map((p) => p.ticker)), []);
  const m6Map = useMemo(() => new Map(M6_M7_POSITIONS.map((p) => [p.ticker, p])), []);
  const m5Map = useMemo(() => new Map(m5Rows.map((r) => [r.ticker, r])), [m5Rows]);

  const selectedM5 = useMemo(() => m5Map.get(selectedTicker) ?? null, [m5Map, selectedTicker]);
  const selectedM6 = useMemo(() => m6Map.get(selectedTicker) ?? null, [m6Map, selectedTicker]);

  const principalSet = useMemo(
    () =>
      new Set(
        M6_M7_POSITIONS.filter((p) => p.reason.includes('CANDIDATA_PRINCIPAL_M5')).map((p) => p.ticker),
      ),
    [],
  );

  const filteredM5 = useMemo(() => {
    const q = m5Search.trim().toLowerCase();
    return m5Rows.filter(
      (r) =>
        !q ||
        r.ticker.toLowerCase().includes(q) ||
        r.estadoActivo.toLowerCase().includes(q) ||
        r.veredicto.toLowerCase().includes(q),
    );
  }, [m5Rows, m5Search]);

  const filteredCandidates = useMemo(() => {
    return M6_CANDIDATES.filter((ticker) => {
      if (filterMode === 'active') return activeSet.has(ticker);
      if (filterMode === 'rejected') return !activeSet.has(ticker);
      return true;
    });
  }, [filterMode, activeSet]);

  const girf = useMemo(
    () => computeGirfCurve(p11, phi1Pos, phi1Neg, kappaSigma, shockAtr),
    [p11, phi1Pos, phi1Neg, kappaSigma, shockAtr],
  );

  const applyM5Row = (row: M5CompanyRow) => {
    setSelectedTicker(row.ticker);
    setP11(Number(Math.max(0.7, Math.min(0.99, row.p11Reg)).toFixed(3)));
    if (row.ticker === 'BRK.B') {
      setPhi1Pos(M5_BRKB_DIAGNOSTIC.phi1Pos);
      setPhi1Neg(M5_BRKB_DIAGNOSTIC.phi1Neg);
      setKappaSigma(1.65);
    } else {
      setPhi1Pos(Number(Math.max(-0.2, Math.min(0.3, row.gamma1 * 1.1)).toFixed(3)));
      setPhi1Neg(Number(Math.max(-0.2, Math.min(0.2, -row.gamma1 * 0.25)).toFixed(3)));
      setKappaSigma(Number(Math.max(1.15, Math.min(2.6, 1.15 + row.evtEsGpdAtr * 0.12)).toFixed(2)));
    }
    const knownPrice = m6Map.get(row.ticker)?.prdUsd;
    if (knownPrice !== undefined) {
      onSelectCompany({
        ticker: row.ticker,
        source: 'M5 Econométrico',
        marketPrice: Number(knownPrice.toFixed(2)),
      });
    }
  };

  const handleUploadM5Csv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const raw = parseCsvObjects(text);
      const parsed: M5CompanyRow[] = [];
      for (const r of raw) {
        const ticker = pickStr(r, ['ticker', 'symbol']);
        const p11Val = pickNum(r, ['p11_reg', 'p11']);
        if (!ticker || p11Val === undefined) continue;
        const robustRaw = (pickStr(r, ['tendencia_robusta']) ?? '').toLowerCase();
        parsed.push({
          ticker: ticker.toUpperCase(),
          estadoActivo: pickStr(r, ['estado_activo', 'estado']) ?? 'N/D',
          xi1: pickNum(r, ['xi_1_t', 'xi1']) ?? 0.5,
          p11Reg: p11Val,
          gamma1: pickNum(r, ['gamma_1', 'gamma']) ?? 0,
          girfMtDays: pickNum(r, ['girf_m_t_eval', 'girf_m_t']) ?? 5,
          hdrModes: pickNum(r, ['hdr_n_modos', 'hdr_modes']) ?? 1,
          rhoRecupMt: pickNum(r, ['rho_recup_mt', 'rho_recup']) ?? 0,
          evtEsGpdAtr: pickNum(r, ['evt_es_gpd_atr', 'es_gpd_atr']) ?? 3.5,
          tendenciaRobusta: robustRaw === 'true' || robustRaw === '1' || robustRaw === 'si',
          pesoMaxFinalPct: pickNum(r, ['peso_max_final_pct', 'peso_max']) ?? 0.15,
          veredicto: pickStr(r, ['veredicto_m1_m5', 'veredicto']) ?? 'N/D',
        });
      }
      if (parsed.length === 0) {
        setM5CsvMsg('CSV sin columnas M5 reconocibles (ticker, p11_reg).');
      } else {
        setM5Rows(parsed);
        setM5CsvMsg(`${parsed.length} empresas reales cargadas desde ${file.name}.`);
      }
    } catch {
      setM5CsvMsg('Error leyendo CSV de M5.');
    }
    e.target.value = '';
  };

  const handleUploadPriceCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const raw = parseCsvObjects(text);
      const cleanName = file.name.replace(/\.csv$/i, '').toUpperCase();
      const result = analyzePriceSeries(raw, cleanName);
      if (!result) {
        setPriceCsvMsg('Se requieren al menos 35 filas con columna close (y opcionalmente date, high, low).');
        setSeriesAnalysis(null);
      } else {
        setSeriesAnalysis(result);
        setPriceCsvMsg(
          `Serie ${cleanName} analizada (${result.nObs} sesiones, ${result.hasOhlc ? 'ATR Wilder real OHLC' : 'proxy close-to-close'}).`,
        );
      }
    } catch {
      setPriceCsvMsg('No se pudo analizar el CSV de precios.');
    }
    e.target.value = '';
  };

  const loadAnalysisIntoGirf = () => {
    if (!seriesAnalysis) return;
    setSelectedTicker(seriesAnalysis.label);
    setP11(Number(seriesAnalysis.p11Approx.toFixed(3)));
    setPhi1Pos(Number(Math.max(-0.25, Math.min(0.35, seriesAnalysis.phi1Pos)).toFixed(3)));
    setPhi1Neg(Number(Math.max(-0.35, Math.min(0.25, seriesAnalysis.phi1Neg)).toFixed(3)));
    setKappaSigma(Number(seriesAnalysis.kappaSigma.toFixed(2)));
    onSelectCompany({
      ticker: seriesAnalysis.label,
      source: 'M5 CSV precios',
      marketPrice: Number(seriesAnalysis.lastClose.toFixed(2)),
      sigmaAnnualPct: Number(seriesAnalysis.annualVolPct.toFixed(1)),
    });
  };

  const durationD1 = 1 / Math.max(1 - (selectedM5?.p11Reg ?? p11), 0.005);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <p className="text-xs font-medium text-teal-700 mb-1">Módulo 5 v1.0.0 · {M5_BRKB_DIAGNOSTIC.dateRange}</p>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Filtro econométrico no lineal y laboratorio CSV
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Inspecciona cualquier empresa real de M5 o sube un CSV de precios (<span className="font-mono text-xs">date, high, low, close</span>) para calcular Runs Test, asAR(1) y cola ES95 en vivo.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            onClick={() =>
              onSendToTechnical({
                ticker: selectedTicker,
                source: 'M5 Econométrico',
                marketPrice: selectedM6 ? Number(selectedM6.prdUsd.toFixed(2)) : seriesAnalysis?.lastClose ?? 100,
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-md whitespace-nowrap"
          >
            Ver compuerta M7
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() =>
              onSendToStochastic({
                ticker: selectedTicker,
                source: 'M5 Econométrico',
                marketPrice: seriesAnalysis?.lastClose ?? activeCompany?.marketPrice ?? 100,
                sigmaAnnualPct: seriesAnalysis?.annualVolPct,
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap"
          >
            Ir a Markov M3
          </button>
        </div>
      </div>

      {/* Dynamic Active Asset Diagnostic Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <span className="text-xs text-slate-500">Activo seleccionado</span>
          <div className="mt-1 text-xl font-semibold font-mono text-slate-900">{selectedTicker}</div>
          <span className="text-xs text-teal-700 font-medium">
            {selectedM5 ? selectedM5.estadoActivo : seriesAnalysis?.label === selectedTicker ? seriesAnalysis.asArVerdict : 'Personalizado'}
          </span>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <span className="text-xs text-slate-500">Persistencia Hamilton p11</span>
          <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900">
            {(selectedM5?.p11Reg ?? p11).toFixed(3)}
          </div>
          <span className="text-xs text-slate-500">
            D1 = {durationD1.toFixed(1)}d
            {selectedM5 ? ` · xi1 = ${(selectedM5.xi1 * 100).toFixed(1)}%` : ''}
          </span>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <span className="text-xs text-slate-500">
            {seriesAnalysis?.label === selectedTicker ? 'Runs Test (CSV vivo)' : 'γ1 / Veredicto M5'}
          </span>
          <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900">
            {seriesAnalysis?.label === selectedTicker
              ? `Z=${seriesAnalysis.runsZ.toFixed(2)}`
              : selectedM5
                ? `γ1=${selectedM5.gamma1.toFixed(3)}`
                : `Z=${M5_BRKB_DIAGNOSTIC.runsZ}`}
          </div>
          <span className="text-xs text-slate-500">
            {seriesAnalysis?.label === selectedTicker
              ? `p=${seriesAnalysis.runsPVal.toFixed(3)} · obs ${seriesAnalysis.runsObserved}/${seriesAnalysis.runsExpected.toFixed(0)}`
              : selectedM5
                ? selectedM5.veredicto
                : `p=${M5_BRKB_DIAGNOSTIC.runsP}`}
          </span>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <span className="text-xs text-slate-500">Cola ES / Peso máximo</span>
          <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900">
            {seriesAnalysis?.label === selectedTicker
              ? `${seriesAnalysis.es95Atr.toFixed(2)} ATR`
              : selectedM5
                ? `${selectedM5.evtEsGpdAtr.toFixed(2)} ATR`
                : `${M5_BRKB_DIAGNOSTIC.esGpdAtr} ATR`}
          </div>
          <span className="text-xs text-slate-500">
            {seriesAnalysis?.label === selectedTicker
              ? `ES95: ${seriesAnalysis.es95Pct.toFixed(2)}% · MaxDD ${seriesAnalysis.maxDdPct.toFixed(1)}%`
              : selectedM5
                ? `Tope sugerido: ${(selectedM5.pesoMaxFinalPct * 100).toFixed(1)}%`
                : `peso máx ${M5_BRKB_DIAGNOSTIC.maxWeightPct}%`}
          </span>
        </div>
      </div>

      {/* Real Client-Side Price Series Analyzer */}
      <div className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Laboratorio en vivo para cualquier acción o índice (CSV)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Procesa localmente en tu navegador series diarias <span className="font-mono">date, close</span> (o <span className="font-mono">high, low, close</span> para ATR Wilder real). Cero datos enviados al servidor.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <input
              ref={priceFileRef}
              type="file"
              accept=".csv,text/csv"
              onChange={handleUploadPriceCsv}
              className="hidden"
            />
            <button
              onClick={() => priceFileRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              Subir OHLC / Close CSV
            </button>
            {seriesAnalysis && (
              <button
                onClick={loadAnalysisIntoGirf}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-md whitespace-nowrap"
              >
                Aplicar al simulador GIRF
              </button>
            )}
          </div>
        </div>

        {priceCsvMsg && <div className="mt-3 text-xs text-teal-800">{priceCsvMsg}</div>}

        {seriesAnalysis && (
          <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-4 text-xs">
            <div>
              <span className="text-slate-500 block">Rango</span>
              <span className="font-mono text-slate-900">{seriesAnalysis.nObs} sesiones</span>
            </div>
            <div>
              <span className="text-slate-500 block">Vol anual / ATR14</span>
              <span className="font-mono tabular-nums text-slate-900">
                {seriesAnalysis.annualVolPct.toFixed(1)}% · {seriesAnalysis.atr14Pct.toFixed(2)}%
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Runs Test (Z / p)</span>
              <span className={`font-mono tabular-nums font-medium ${seriesAnalysis.runsPVal < 0.05 ? 'text-teal-700' : 'text-slate-900'}`}>
                {seriesAnalysis.runsZ.toFixed(2)} ({seriesAnalysis.runsPVal.toFixed(3)})
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">asAR(1) φ1+ / φ1−</span>
              <span className="font-mono tabular-nums text-slate-900">
                {seriesAnalysis.phi1Pos.toFixed(3)} / {seriesAnalysis.phi1Neg.toFixed(3)}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">κ vol estrés / calma</span>
              <span className="font-mono tabular-nums text-slate-900">{seriesAnalysis.kappaSigma.toFixed(2)}×</span>
            </div>
            <div>
              <span className="text-slate-500 block">ES95 / MaxDD</span>
              <span className="font-mono tabular-nums text-rose-700">
                {seriesAnalysis.es95Pct.toFixed(2)}% / {seriesAnalysis.maxDdPct.toFixed(1)}%
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Real M5 Top-10 Table + CSV Loader */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Empresas evaluadas en M5 ({filteredM5.length} mostradas)
            </h2>
            <p className="text-xs text-slate-500">
              Top 10 real de <span className="font-mono">Modulo_5_Filtro_Econometrico_NoLineal_v1_0.ipynb</span>. Haz clic en una fila para cargarla en las tarjetas y el GIRF.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              placeholder="Buscar ticker / estado..."
              value={m5Search}
              onChange={(e) => setM5Search(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-md focus:border-teal-600 focus:outline-none w-44"
            />
            <input
              ref={m5FileRef}
              type="file"
              accept=".csv,text/csv"
              onChange={handleUploadM5Csv}
              className="hidden"
            />
            <button
              onClick={() => m5FileRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              m5_filtro_econometrico.csv
            </button>
          </div>
        </div>
        {m5CsvMsg && <div className="px-5 py-2 text-xs text-teal-800 bg-teal-50 border-b border-teal-100">{m5CsvMsg}</div>}
        <div className="overflow-x-auto max-h-60 overflow-y-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200 sticky top-0">
              <tr>
                <th className="text-left font-medium px-4 py-2">Ticker</th>
                <th className="text-left font-medium px-3 py-2">Estado</th>
                <th className="text-right font-medium px-3 py-2">xi1</th>
                <th className="text-right font-medium px-3 py-2">p11</th>
                <th className="text-right font-medium px-3 py-2">γ1</th>
                <th className="text-right font-medium px-3 py-2">ρ recup</th>
                <th className="text-right font-medium px-3 py-2">ES_GPD</th>
                <th className="text-right font-medium px-3 py-2">Peso máx</th>
                <th className="text-left font-medium px-4 py-2">Veredicto</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredM5.slice(0, 60).map((row) => (
                <tr
                  key={row.ticker}
                  onClick={() => applyM5Row(row)}
                  className={`cursor-pointer hover:bg-teal-50/40 transition-colors ${
                    selectedTicker === row.ticker ? 'bg-teal-50/70' : ''
                  }`}
                >
                  <td className="px-4 py-2 font-mono font-semibold text-slate-900">{row.ticker}</td>
                  <td className="px-3 py-2 font-mono text-[11px] text-slate-600">{row.estadoActivo}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700">{(row.xi1 * 100).toFixed(1)}%</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-900">{row.p11Reg.toFixed(3)}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700">{row.gamma1.toFixed(3)}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700">{(row.rhoRecupMt * 100).toFixed(1)}%</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-rose-700">{row.evtEsGpdAtr.toFixed(2)} ATR</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums font-medium text-teal-700">{(row.pesoMaxFinalPct * 100).toFixed(1)}%</td>
                  <td className="px-4 py-2 font-mono text-[11px] text-slate-600">{row.veredicto}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Interactive GIRF Curve */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Simulador GIRF — {selectedTicker}</h2>
              <p className="text-xs text-slate-500 mt-0.5">Respuesta generalizada al impulso (+ATR vs −ATR).</p>
            </div>
            <button
              onClick={() => applyM5Row(M5_TOP_COMPANIES[0])}
              className="text-xs font-medium text-teal-700 hover:text-teal-900 whitespace-nowrap"
            >
              Reset BRK.B
            </button>
          </div>
          {[
            { label: 'p11 régimen tendencia', val: p11, set: setP11, min: 0.7, max: 0.99, step: 0.005 },
            { label: 'Coef. asAR positivo (phi1+)', val: phi1Pos, set: setPhi1Pos, min: -0.25, max: 0.35, step: 0.01 },
            { label: 'Coef. asAR negativo (phi1-)', val: phi1Neg, set: setPhi1Neg, min: -0.35, max: 0.25, step: 0.01 },
            { label: 'Ratio vol estrés/calma (kappa)', val: kappaSigma, set: setKappaSigma, min: 1.0, max: 3.0, step: 0.05 },
            { label: 'Choque inicial (ATR)', val: shockAtr, set: setShockAtr, min: 0.5, max: 3.5, step: 0.1 },
          ].map((ctrl) => (
            <label key={ctrl.label} className="block">
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-600">{ctrl.label}</span>
                <span className="font-mono tabular-nums font-medium text-slate-900">{ctrl.val}</span>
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
            </label>
          ))}
          <div className="pt-3 border-t border-slate-100 grid grid-cols-2 gap-2 text-xs">
            <div>
              <span className="text-slate-500 block">Duración esperada</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                {girf.expectedDuration.toFixed(1)} días
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Vida media impulso</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                {girf.halfLifeDays.toFixed(1)} días
              </span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-lg p-5">
          <h3 className="text-base font-semibold text-slate-900 mb-1">
            Curva GIRF (horizonte 0 → 20 sesiones) — {selectedTicker}
          </h3>
          <p className="text-xs text-slate-500 mb-4">
            Impacto proyectado en unidades ATR diferenciando choques positivos y negativos bajo asimetría asAR.
          </p>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={girf.curve} margin={{ top: 8, right: 16, left: -8, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="horizon" tickFormatter={(h) => `h+${h}`} tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ fontSize: '12px', fontFamily: 'JetBrains Mono, monospace' }} />
                <ReferenceLine y={0} stroke="#64748b" />
                <Line type="monotone" dataKey="positiveShockAtr" name="Choque +ATR" stroke="#16a34a" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="negativeShockAtr" name="Choque −ATR" stroke="#dc2626" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Clickable 28 candidate universe */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Universo filtrado M5 → M6 (28 candidatas)</h2>
            <p className="text-xs text-slate-500">Haz clic en cualquier candidata para inspeccionarla en M5 / M6 / M7.</p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {([
              ['all', 'Todas (28)'],
              ['active', 'Activas M6 (15)'],
              ['rejected', 'Bloqueadas (13)'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setFilterMode(key)}
                className={`px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                  filterMode === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="p-5 grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-3">
          {filteredCandidates.map((ticker) => {
            const isActive = activeSet.has(ticker);
            const isPrincipal = principalSet.has(ticker);
            const inM5 = m5Map.has(ticker);
            const isSelected = selectedTicker === ticker;
            return (
              <button
                key={ticker}
                onClick={() => {
                  const row = m5Map.get(ticker);
                  if (row) {
                    applyM5Row(row);
                  } else {
                    setSelectedTicker(ticker);
                  }
                }}
                className={`text-left border rounded-md px-3 py-2.5 text-xs transition-colors ${
                  isSelected
                    ? 'border-teal-600 bg-teal-50 ring-1 ring-teal-600/20'
                    : isActive
                      ? 'border-teal-200 bg-teal-50/40 hover:bg-teal-50'
                      : 'border-slate-200 bg-slate-50 hover:bg-slate-100'
                }`}
              >
                <div className="font-mono font-semibold text-slate-900">{ticker}</div>
                <div className="mt-0.5 text-[11px] text-slate-600">
                  {isPrincipal ? 'Principal M5' : isActive ? 'Activa M6' : 'Bloqueada (w=0)'}
                </div>
                {inM5 && (
                  <div className="mt-0.5 font-mono text-[10px] text-teal-700">
                    p11 {m5Map.get(ticker)?.p11Reg.toFixed(2)}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
