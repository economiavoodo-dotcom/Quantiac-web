import React, { useMemo, useRef, useState } from 'react';
import {
  ComposedChart,
  Line,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
} from 'recharts';
import { ArrowRight, Upload } from 'lucide-react';
import {
  M3_CVS_DIAGNOSTIC,
  M3_TOP_COMPANIES,
  M4_DVA_DIAGNOSTIC,
  M4_TOP_COMPANIES,
  type ActiveCompanyPayload,
  type M3CompanyRow,
  type M4CompanyRow,
} from '../data/quanticData';
import {
  computeReverseDcfMatrix,
  parseCsvObjects,
  pickNum,
  pickStr,
  simulateMarkovBridge,
  solveImpliedGrowth,
} from '../lib/quantMath';

interface StochasticViewProps {
  activeCompany: ActiveCompanyPayload | null;
  onSelectCompany: (payload: ActiveCompanyPayload) => void;
  onSendToEconometric: (payload: ActiveCompanyPayload) => void;
  onSendToTechnical: (payload: ActiveCompanyPayload) => void;
}

export const StochasticView: React.FC<StochasticViewProps> = ({
  activeCompany,
  onSelectCompany,
  onSendToEconometric,
  onSendToTechnical,
}) => {
  const m3FileRef = useRef<HTMLInputElement | null>(null);
  const m4FileRef = useRef<HTMLInputElement | null>(null);

  const [m3Rows, setM3Rows] = useState<M3CompanyRow[]>(M3_TOP_COMPANIES);
  const [m4Rows, setM4Rows] = useState<M4CompanyRow[]>(M4_TOP_COMPANIES);
  const [m3CsvMsg, setM3CsvMsg] = useState('');
  const [m4CsvMsg, setM4CsvMsg] = useState('');
  const [m3Search, setM3Search] = useState('');
  const [m4Search, setM4Search] = useState('');

  // Selected real company snapshots
  const [selectedM3Ticker, setSelectedM3Ticker] = useState<string>(
    activeCompany?.ticker ?? M3_CVS_DIAGNOSTIC.ticker,
  );
  const [selectedM4Ticker, setSelectedM4Ticker] = useState<string>(
    activeCompany?.ticker ?? M4_DVA_DIAGNOSTIC.ticker,
  );

  // M3 Interactive Markov Bridge parameters
  const [p0, setP0] = useState(activeCompany?.marketPrice ?? M3_CVS_DIAGNOSTIC.price0);
  const [targetVm, setTargetVm] = useState(
    activeCompany?.intrinsicPrice ?? M3_CVS_DIAGNOSTIC.vm,
  );
  const [sigmaAnnualPct, setSigmaAnnualPct] = useState(
    activeCompany?.sigmaAnnualPct ?? M3_CVS_DIAGNOSTIC.sigmaEffPct,
  );
  const [barrierPct, setBarrierPct] = useState(-20);
  const [stressProbPct, setStressProbPct] = useState(M3_CVS_DIAGNOSTIC.stressProbPct);
  const [horizonDays, setHorizonDays] = useState(252);

  // M4 Reverse DCF solver parameters
  const [revDcf, setRevDcf] = useState(activeCompany?.revenue0 ?? 12800);
  const [marginDcf, setMarginDcf] = useState(activeCompany?.operatingMargin ?? 15.0);
  const [roicDcf, setRoicDcf] = useState(activeCompany?.roic ?? 16.0);
  const [waccDcf, setWaccDcf] = useState(activeCompany?.wacc ?? 8.8);
  const [netDebtDcf, setNetDebtDcf] = useState(activeCompany?.netDebt ?? 9400);
  const [sharesDcf, setSharesDcf] = useState(activeCompany?.sharesM ?? 75.6);
  const [mktPriceDcf, setMktPriceDcf] = useState(
    activeCompany?.marketPrice ?? M4_DVA_DIAGNOSTIC.price0,
  );
  const [gBaseComp, setGBaseComp] = useState(activeCompany?.growthStage1 ?? 8.0);

  const selectedM3 = useMemo(
    () => m3Rows.find((r) => r.ticker === selectedM3Ticker) ?? null,
    [m3Rows, selectedM3Ticker],
  );
  const selectedM4 = useMemo(
    () => m4Rows.find((r) => r.ticker === selectedM4Ticker) ?? null,
    [m4Rows, selectedM4Ticker],
  );

  const bridge = useMemo(
    () =>
      simulateMarkovBridge({
        p0,
        targetVm,
        sigmaAnnual: sigmaAnnualPct / 100,
        barrierPct: barrierPct / 100,
        horizonDays,
        stressProb: stressProbPct / 100,
        paths: 180,
      }),
    [p0, targetVm, sigmaAnnualPct, barrierPct, horizonDays, stressProbPct],
  );

  const reverseDcf = useMemo(
    () =>
      solveImpliedGrowth({
        revenue0: revDcf,
        operatingMargin: marginDcf / 100,
        taxRate: 0.21,
        roic: roicDcf / 100,
        terminalGrowth: 0.02,
        wacc: waccDcf / 100,
        netDebt: netDebtDcf,
        sharesM: sharesDcf,
        marketPrice: mktPriceDcf,
      }),
    [revDcf, marginDcf, roicDcf, waccDcf, netDebtDcf, sharesDcf, mktPriceDcf],
  );

  const reverseMatrix = useMemo(
    () =>
      computeReverseDcfMatrix(
        {
          revenue0: revDcf,
          operatingMargin: marginDcf / 100,
          taxRate: 0.21,
          roic: roicDcf / 100,
          terminalGrowth: 0.02,
          netDebt: netDebtDcf,
          sharesM: sharesDcf,
        },
        waccDcf / 100,
        mktPriceDcf,
      ),
    [revDcf, marginDcf, roicDcf, waccDcf, netDebtDcf, sharesDcf, mktPriceDcf],
  );

  const upsideTargetPct = ((targetVm - p0) / Math.max(p0, 0.01)) * 100;
  const stopPrice = p0 * (1 + barrierPct / 100);
  const rewardRiskRatio =
    Math.abs(barrierPct) > 0.1 ? upsideTargetPct / Math.abs(barrierPct) : 0;
  // Prudent capped Kelly approximation using hit vs stop probability
  const kellyRaw =
    rewardRiskRatio > 0
      ? bridge.pHitTarget - (1 - bridge.pHitTarget) / rewardRiskRatio
      : 0;
  const kellyQuarterPct = Math.max(0, Math.min(25, kellyRaw * 25));

  const expectationGapPct = gBaseComp - reverseDcf.impliedGrowth * 100;

  const filteredM3 = useMemo(() => {
    const q = m3Search.trim().toLowerCase();
    return m3Rows.filter(
      (r) =>
        !q ||
        r.ticker.toLowerCase().includes(q) ||
        r.diagnosis.toLowerCase().includes(q) ||
        r.regime.toLowerCase().includes(q),
    );
  }, [m3Rows, m3Search]);

  const filteredM4 = useMemo(() => {
    const q = m4Search.trim().toLowerCase();
    return m4Rows.filter(
      (r) =>
        !q || r.ticker.toLowerCase().includes(q) || r.verdict.toLowerCase().includes(q),
    );
  }, [m4Rows, m4Search]);

  const applyM3Row = (row: M3CompanyRow) => {
    setSelectedM3Ticker(row.ticker);
    setP0(Number(row.price0.toFixed(2)));
    setTargetVm(Number(row.intrinsicPrice.toFixed(2)));
    setSigmaAnnualPct(Number((row.sigmaEffAnnual * 100).toFixed(1)));
    setStressProbPct(row.regime === 'ESTRES' ? 12 : row.regime === 'BAJA_VOL' ? 1 : 3);
    setMktPriceDcf(Number(row.price0.toFixed(2)));
    onSelectCompany({
      ticker: row.ticker,
      source: 'M3 Puentes de Markov',
      marketPrice: row.price0,
      intrinsicPrice: row.intrinsicPrice,
      sigmaAnnualPct: row.sigmaEffAnnual * 100,
    });
  };

  const applyM4Row = (row: M4CompanyRow) => {
    setSelectedM4Ticker(row.ticker);
    setMarginDcf(Number(Math.max(3, Math.min(60, row.ebitMImpP50 * 100)).toFixed(1)));
    if (row.roicImpP50 !== null) {
      setRoicDcf(Number(Math.max(4, Math.min(60, row.roicImpP50 * 100)).toFixed(1)));
    }
    setWaccDcf(Number(Math.max(5, Math.min(15, row.waccImpP50 * 100)).toFixed(2)));
    onSelectCompany({
      ticker: row.ticker,
      source: 'M4 Reverse DCF',
      marketPrice: mktPriceDcf,
      operatingMargin: row.ebitMImpP50 * 100,
      wacc: row.waccImpP50 * 100,
      roic: row.roicImpP50 !== null ? row.roicImpP50 * 100 : undefined,
    });
  };

  const handleUploadM3Csv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const raw = parseCsvObjects(text);
      const parsed: M3CompanyRow[] = [];
      for (const r of raw) {
        const ticker = pickStr(r, ['ticker', 'symbol']);
        const price0 = pickNum(r, ['precio_mercado', 'price0', 'price', 'close']);
        const intrinsicPrice = pickNum(r, ['valor_intrinseco_accion', 'vm', 'v0', 'intrinsic_price']);
        if (!ticker || price0 === undefined || intrinsicPrice === undefined) continue;
        parsed.push({
          ticker: ticker.toUpperCase(),
          price0,
          intrinsicPrice,
          upsidePct: pickNum(r, ['upside_pct']) ?? (intrinsicPrice - price0) / Math.max(price0, 1e-6),
          regime: pickStr(r, ['regimen_vigente', 'regime']) ?? 'NORMAL',
          sigmaEffAnnual: pickNum(r, ['sigma_eff_anual', 'sigma_eff']) ?? 0.3,
          mcPConvTerminal: pickNum(r, ['mc_p_conv_terminal', 'p_conv']) ?? 0,
          brEstMaeP50: pickNum(r, ['br_est_mae_p50']) ?? -0.1,
          brEstMaeP10: pickNum(r, ['br_est_mae_p10']) ?? -0.2,
          brEstPStop: pickNum(r, ['br_est_p_stop']) ?? 0.1,
          brDinPStop: pickNum(r, ['br_din_p_stop']) ?? 0.15,
          diagnosis: pickStr(r, ['diagnostico_m3', 'diagnosis']) ?? 'N/D',
        });
      }
      if (parsed.length === 0) {
        setM3CsvMsg('CSV sin columnas M3 reconocibles (ticker, precio_mercado, valor_intrinseco_accion).');
      } else {
        setM3Rows(parsed);
        setM3CsvMsg(`${parsed.length} empresas cargadas desde ${file.name}.`);
      }
    } catch {
      setM3CsvMsg('Error leyendo CSV de M3.');
    }
    e.target.value = '';
  };

  const handleUploadM4Csv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const raw = parseCsvObjects(text);
      const parsed: M4CompanyRow[] = [];
      for (const r of raw) {
        const ticker = pickStr(r, ['ticker', 'symbol']);
        const gImp = pickNum(r, ['g_rev_imp_p50', 'g_imp_brent', 'g_imp']);
        if (!ticker || gImp === undefined) continue;
        parsed.push({
          ticker: ticker.toUpperCase(),
          upsidePct: pickNum(r, ['upside_pct']) ?? 0,
          gRevImpP50: Math.abs(gImp) > 1 ? gImp / 100 : gImp,
          ebitMImpP50: pickNum(r, ['ebit_m_imp_p50', 'ebit_margin']) ?? 0.18,
          roicImpP50: pickNum(r, ['roic_imp_p50', 'roic']) ?? null,
          waccImpP50: pickNum(r, ['wacc_imp_p50', 'wacc']) ?? 0.09,
          plausibility: pickNum(r, ['ratio_plausibilidad', 'plausibility']) ?? 0.08,
          zBrecha: pickNum(r, ['z_brecha_expectativas', 'z_brecha']) ?? 0,
          mcPConvTerminal: pickNum(r, ['mc_p_conv_terminal']) ?? 0,
          brDinPStop: pickNum(r, ['br_din_p_stop']) ?? 0,
          verdict: pickStr(r, ['veredicto_integrado', 'verdict']) ?? 'N/D',
          score: pickNum(r, ['score_conviccion_final', 'score']) ?? 0,
        });
      }
      if (parsed.length === 0) {
        setM4CsvMsg('CSV sin columnas M4 reconocibles (ticker, g_rev_imp_p50).');
      } else {
        setM4Rows(parsed);
        setM4CsvMsg(`${parsed.length} empresas cargadas desde ${file.name}.`);
      }
    } catch {
      setM4CsvMsg('Error leyendo CSV de M4.');
    }
    e.target.value = '';
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <p className="text-xs font-medium text-teal-700 mb-1">Módulo 3 v1.0.0 · Módulo 4 v1.0.0</p>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Puentes de Markov y Reverse DCF aplicados por empresa
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Selecciona cualquier empresa real de M3/M4 (o carga tus CSV completos de 214 compañías) para medir riesgo de barrera, Kelly prudente y brecha de expectativas.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            onClick={() =>
              onSendToEconometric({
                ticker: selectedM3Ticker,
                source: 'M3/M4',
                marketPrice: p0,
                intrinsicPrice: targetVm,
                sigmaAnnualPct,
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-md whitespace-nowrap"
          >
            Analizar en M5
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() =>
              onSendToTechnical({
                ticker: selectedM3Ticker,
                source: 'M3/M4',
                marketPrice: p0,
                intrinsicPrice: targetVm,
                sigmaAnnualPct,
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap"
          >
            Revisar costos M7
          </button>
        </div>
      </div>

      {/* M3 Real Companies Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Empresas M3 — Puentes de Markov ({filteredM3.length} mostradas)
            </h2>
            <p className="text-xs text-slate-500">
              Top real de <span className="font-mono">Modulo_3_Puentes_Markov_v1_0.ipynb</span> + CVS. Haz clic en una fila para cargarla en el simulador.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              placeholder="Buscar ticker / régimen..."
              value={m3Search}
              onChange={(e) => setM3Search(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-md focus:border-teal-600 focus:outline-none w-44"
            />
            <input
              ref={m3FileRef}
              type="file"
              accept=".csv,text/csv"
              onChange={handleUploadM3Csv}
              className="hidden"
            />
            <button
              onClick={() => m3FileRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              m3_resultados_trayectorias.csv
            </button>
          </div>
        </div>
        {m3CsvMsg && <div className="px-5 py-2 text-xs text-teal-800 bg-teal-50 border-b border-teal-100">{m3CsvMsg}</div>}
        <div className="overflow-x-auto max-h-60 overflow-y-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200 sticky top-0">
              <tr>
                <th className="text-left font-medium px-4 py-2">Ticker</th>
                <th className="text-right font-medium px-3 py-2">P0</th>
                <th className="text-right font-medium px-3 py-2">V(m)</th>
                <th className="text-right font-medium px-3 py-2">Upside</th>
                <th className="text-left font-medium px-3 py-2">Régimen</th>
                <th className="text-right font-medium px-3 py-2">σ eff</th>
                <th className="text-right font-medium px-3 py-2">P_conv</th>
                <th className="text-right font-medium px-3 py-2">P_stop din</th>
                <th className="text-left font-medium px-4 py-2">Diagnóstico</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredM3.slice(0, 60).map((row) => (
                <tr
                  key={row.ticker}
                  onClick={() => applyM3Row(row)}
                  className={`cursor-pointer hover:bg-teal-50/40 transition-colors ${
                    selectedM3Ticker === row.ticker ? 'bg-teal-50/70' : ''
                  }`}
                >
                  <td className="px-4 py-2 font-mono font-semibold text-slate-900">{row.ticker}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700">${row.price0.toFixed(2)}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-900">${row.intrinsicPrice.toFixed(2)}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-emerald-700">+{(row.upsidePct * 100).toFixed(1)}%</td>
                  <td className="px-3 py-2 font-mono text-[11px] text-slate-600">{row.regime}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700">{(row.sigmaEffAnnual * 100).toFixed(1)}%</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-800">{(row.mcPConvTerminal * 100).toFixed(1)}%</td>
                  <td className={`px-3 py-2 text-right font-mono tabular-nums font-medium ${row.brDinPStop > 0.5 ? 'text-rose-700' : 'text-amber-700'}`}>
                    {(row.brDinPStop * 100).toFixed(1)}%
                  </td>
                  <td className="px-4 py-2 font-mono text-[11px] text-slate-600">{row.diagnosis}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* M3 Interactive Simulator */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Simulador Puente de Markov — {selectedM3Ticker}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {activeCompany?.source === 'M2 DCF 3 etapas' && activeCompany.ticker === selectedM3Ticker
                  ? 'Cargado desde tu DCF de M2'
                  : selectedM3
                    ? `Ref notebook: ${selectedM3.diagnosis}`
                    : 'Parámetros personalizados'}
              </p>
            </div>
            <button
              onClick={() => applyM3Row(M3_TOP_COMPANIES[M3_TOP_COMPANIES.length - 1])}
              className="text-xs font-medium text-teal-700 hover:text-teal-900 whitespace-nowrap"
            >
              Reset CVS
            </button>
          </div>

          <div className="space-y-3 pt-1">
            {[
              { label: 'Precio actual P0 ($)', val: p0, set: setP0, min: 10, max: 1400, step: 1 },
              { label: 'Valor objetivo V(m) ($)', val: targetVm, set: setTargetVm, min: 15, max: 1800, step: 1 },
              { label: 'Volatilidad efectiva (%)', val: sigmaAnnualPct, set: setSigmaAnnualPct, min: 10, max: 85, step: 0.5 },
              { label: 'Barrera stop-loss (%)', val: barrierPct, set: setBarrierPct, min: -45, max: -5, step: 1 },
              { label: 'Prob. régimen estrés (%)', val: stressProbPct, set: setStressProbPct, min: 0, max: 25, step: 0.5 },
              { label: 'Horizonte (sesiones)', val: horizonDays, set: setHorizonDays, min: 63, max: 252, step: 21 },
            ].map((c) => (
              <label key={c.label} className="block">
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-600">{c.label}</span>
                  <span className="font-mono tabular-nums font-medium text-slate-900">{c.val}</span>
                </div>
                <input
                  type="range"
                  min={c.min}
                  max={c.max}
                  step={c.step}
                  value={Math.max(c.min, Math.min(c.max, c.val))}
                  onChange={(e) => c.set(Number(e.target.value))}
                  className="w-full accent-teal-700 cursor-pointer"
                />
              </label>
            ))}
          </div>

          <div className="pt-3 border-t border-slate-100 grid grid-cols-2 gap-3 text-xs">
            <div>
              <span className="text-slate-500 block">Stop sugerido ($)</span>
              <span className="font-mono tabular-nums text-base font-semibold text-rose-700">
                ${stopPrice.toFixed(2)}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">P_stop (Sim / Analít.)</span>
              <span className="font-mono tabular-nums text-sm font-semibold text-slate-900">
                {(bridge.pStopSimulated * 100).toFixed(1)}% / {(bridge.pStopAnalytical * 100).toFixed(1)}%
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Upside / Riesgo barrera</span>
              <span className="font-mono tabular-nums text-base font-semibold text-teal-700">
                {rewardRiskRatio.toFixed(2)}×
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Kelly ¼ prudente</span>
              <span className="font-mono tabular-nums text-base font-semibold text-slate-900">
                {kellyQuarterPct.toFixed(1)}%
              </span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-lg p-5 flex flex-col">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Bandas p10 / p50 / p90 y riesgo de trayectoria ({selectedM3Ticker})
              </h3>
              <p className="text-xs text-slate-500">
                180 trayectorias dinámicas condicionadas con salto de volatilidad en estrés (1.55×).
              </p>
            </div>
            <span className="font-mono text-xs text-slate-500">
              P_toque V(m): {(bridge.pHitTarget * 100).toFixed(1)}%
            </span>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={bridge.series} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="day" tickFormatter={(d) => `d${d}`} tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis tickFormatter={(v) => `$${v}`} tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(val: number) => [`$${val.toFixed(2)}`, '']}
                  contentStyle={{ fontSize: '12px', fontFamily: 'JetBrains Mono, monospace' }}
                />
                <ReferenceLine
                  y={stopPrice}
                  stroke="#dc2626"
                  strokeDasharray="4 4"
                  label={{ value: 'Stop', position: 'insideBottomRight', fontSize: 11, fill: '#dc2626' }}
                />
                <Area type="monotone" dataKey="p90" stroke="none" fill="#0f766e" fillOpacity={0.12} name="Percentil 90" />
                <Area type="monotone" dataKey="p10" stroke="none" fill="#ffffff" fillOpacity={1} name="Percentil 10" />
                <Line type="monotone" dataKey="p50" stroke="#0f766e" strokeWidth={2.5} dot={false} name="Mediana p50" />
                <Line type="monotone" dataKey="sampleA" stroke="#64748b" strokeWidth={1} strokeOpacity={0.7} dot={false} name="Trayectoria A" />
                <Line type="monotone" dataKey="sampleB" stroke="#d97706" strokeWidth={1} strokeOpacity={0.7} dot={false} name="Trayectoria B" />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div>
              <span className="text-slate-500 block">Upside a V(m)</span>
              <span className={`font-mono font-medium ${upsideTargetPct >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                {upsideTargetPct >= 0 ? '+' : ''}{upsideTargetPct.toFixed(1)}%
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Notebook MAE p10</span>
              <span className="font-mono font-medium text-rose-700">
                {selectedM3 ? `${(selectedM3.brEstMaeP10 * 100).toFixed(1)}%` : 'N/D'}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Notebook P_stop din</span>
              <span className="font-mono font-medium text-slate-900">
                {selectedM3 ? `${(selectedM3.brDinPStop * 100).toFixed(1)}%` : 'N/D'}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Diagnóstico</span>
              <span className="font-mono font-medium text-amber-700">
                {selectedM3 ? selectedM3.diagnosis : bridge.pStopSimulated > 0.35 ? 'ALTO_RIESGO_RUTA' : 'ASIMETRIA_OK'}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* M4 Real Companies Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Empresas M4 — Reverse DCF ({filteredM4.length} mostradas)
            </h2>
            <p className="text-xs text-slate-500">
              Top 10 real de <span className="font-mono">Modulo_4_Reverse_DCF_v1_0.ipynb</span>. Haz clic en una fila para cruzar sus drivers implícitos.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              placeholder="Buscar ticker / veredicto..."
              value={m4Search}
              onChange={(e) => setM4Search(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-md focus:border-teal-600 focus:outline-none w-44"
            />
            <input
              ref={m4FileRef}
              type="file"
              accept=".csv,text/csv"
              onChange={handleUploadM4Csv}
              className="hidden"
            />
            <button
              onClick={() => m4FileRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              m4_reverse_dcf.csv
            </button>
          </div>
        </div>
        {m4CsvMsg && <div className="px-5 py-2 text-xs text-teal-800 bg-teal-50 border-b border-teal-100">{m4CsvMsg}</div>}
        <div className="overflow-x-auto max-h-60 overflow-y-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200 sticky top-0">
              <tr>
                <th className="text-left font-medium px-4 py-2">Ticker</th>
                <th className="text-right font-medium px-3 py-2">Upside M2</th>
                <th className="text-right font-medium px-3 py-2">g_imp p50</th>
                <th className="text-right font-medium px-3 py-2">EBIT imp</th>
                <th className="text-right font-medium px-3 py-2">ROIC imp</th>
                <th className="text-right font-medium px-3 py-2">WACC imp</th>
                <th className="text-right font-medium px-3 py-2">z_brecha</th>
                <th className="text-right font-medium px-3 py-2">Score</th>
                <th className="text-left font-medium px-4 py-2">Veredicto</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredM4.slice(0, 60).map((row) => (
                <tr
                  key={row.ticker}
                  onClick={() => applyM4Row(row)}
                  className={`cursor-pointer hover:bg-teal-50/40 transition-colors ${
                    selectedM4Ticker === row.ticker ? 'bg-teal-50/70' : ''
                  }`}
                >
                  <td className="px-4 py-2 font-mono font-semibold text-slate-900">{row.ticker}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-emerald-700">
                    +{(row.upsidePct * 100).toFixed(1)}%
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums font-medium text-slate-900">
                    {(row.gRevImpP50 * 100).toFixed(2)}%
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700">
                    {(row.ebitMImpP50 * 100).toFixed(1)}%
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700">
                    {row.roicImpP50 !== null ? `${(row.roicImpP50 * 100).toFixed(1)}%` : 'N/A'}
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700">
                    {(row.waccImpP50 * 100).toFixed(2)}%
                  </td>
                  <td className={`px-3 py-2 text-right font-mono tabular-nums ${row.zBrecha < 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                    {row.zBrecha.toFixed(2)}
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-900">{row.score.toFixed(1)}</td>
                  <td className="px-4 py-2 font-mono text-[11px] text-slate-600">{row.verdict}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* M4 Interactive Reverse DCF + Expectation Gap Matrix */}
      <section className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Inversor Reverse DCF — {selectedM4Ticker}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Calcula g_imp que justifica el precio y compáralo con tu supuesto fundamental g_base.
            </p>
          </div>
          <div className="space-y-2.5">
            {[
              { label: 'Precio mercado ($)', val: mktPriceDcf, set: setMktPriceDcf, min: 15, max: 1200, step: 1 },
              { label: 'Ingresos actuales ($M)', val: revDcf, set: setRevDcf, min: 500, max: 120000, step: 250 },
              { label: 'Margen operativo EBIT (%)', val: marginDcf, set: setMarginDcf, min: 5, max: 55, step: 0.5 },
              { label: 'ROIC marginal (%)', val: roicDcf, set: setRoicDcf, min: 6, max: 50, step: 0.5 },
              { label: 'WACC (%)', val: waccDcf, set: setWaccDcf, min: 6, max: 14, step: 0.2 },
              { label: 'Deuda neta ($M)', val: netDebtDcf, set: setNetDebtDcf, min: -10000, max: 40000, step: 200 },
              { label: 'Acciones diluidas (M)', val: sharesDcf, set: setSharesDcf, min: 20, max: 1000, step: 1 },
              { label: 'Tu g_base esperado (%)', val: gBaseComp, set: setGBaseComp, min: -5, max: 25, step: 0.5 },
            ].map((ctrl) => (
              <label key={ctrl.label} className="block">
                <div className="flex justify-between text-xs mb-0.5">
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
          </div>
          {selectedM4 && (
            <div className="pt-3 border-t border-slate-100 text-xs text-slate-600 space-y-1">
              <div>ABC notebook ({selectedM4.ticker}): g_imp p50 = <strong className="font-mono text-slate-900">{(selectedM4.gRevImpP50 * 100).toFixed(2)}%</strong> · plausibilidad <strong className="font-mono text-slate-900">{(selectedM4.plausibility * 100).toFixed(1)}%</strong></div>
              <div>Cruce M3: P_conv = <strong className="font-mono text-slate-900">{(selectedM4.mcPConvTerminal * 100).toFixed(1)}%</strong> · P_stop = <strong className="font-mono text-slate-900">{(selectedM4.brDinPStop * 100).toFixed(1)}%</strong></div>
            </div>
          )}
        </div>

        <div className="lg:col-span-3 space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <span className="text-xs text-slate-500">g_imp descontado</span>
              <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-900">
                {reverseDcf.impliedGrowth >= 0 ? '+' : ''}
                {(reverseDcf.impliedGrowth * 100).toFixed(2)}%
              </div>
              <span className="text-[11px] font-mono text-slate-500">
                {reverseDcf.converged ? 'CONVERGIDO' : 'ACOTADO'} (err {reverseDcf.errorPct.toFixed(2)}%)
              </span>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <span className="text-xs text-slate-500">Brecha (g_base − g_imp)</span>
              <div
                className={`mt-1 text-2xl font-semibold font-mono tabular-nums ${
                  expectationGapPct >= 2
                    ? 'text-emerald-700'
                    : expectationGapPct <= -2
                      ? 'text-rose-700'
                      : 'text-amber-700'
                }`}
              >
                {expectationGapPct >= 0 ? '+' : ''}
                {expectationGapPct.toFixed(2)} pp
              </div>
              <span className="text-[11px] text-slate-500">
                {expectationGapPct >= 2
                  ? 'Margen de seguridad favorable'
                  : expectationGapPct <= -2
                    ? 'Precio exige más que tu tesis'
                    : 'Expectativas alineadas'}
              </span>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <span className="text-xs text-slate-500">Tu tesis g_base</span>
              <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-900">
                {gBaseComp >= 0 ? '+' : ''}
                {gBaseComp.toFixed(1)}%
              </div>
              <span className="text-[11px] text-slate-500">Ajustable según M2</span>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <h3 className="text-sm font-semibold text-slate-900 mb-1">
              Mapa de expectativas implícitas: g_imp (%) por WACC × Precio
            </h3>
            <p className="text-xs text-slate-500 mb-3">
              Muestra qué crecimiento anual de ingresos etapa 1 exige el mercado en distintos niveles de precio (±20%) y tasa de descuento.
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr>
                    <th className="text-left font-medium text-slate-500 px-2 py-1.5 border-b border-slate-200">
                      WACC \ Precio
                    </th>
                    {reverseMatrix.priceAxis.map((pr) => (
                      <th key={pr} className="text-right font-mono font-medium text-slate-600 px-2 py-1.5 border-b border-slate-200">
                        ${pr.toFixed(0)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {reverseMatrix.waccAxis.map((w, rIdx) => (
                    <tr key={w}>
                      <td className="font-mono font-medium text-slate-700 px-2 py-1.5 border-b border-slate-100">
                        {(w * 100).toFixed(2)}%
                      </td>
                      {reverseMatrix.cells[rIdx].map((gPct, cIdx) => {
                        const gap = gBaseComp - gPct;
                        const tone =
                          gap >= 4
                            ? 'bg-emerald-100 text-emerald-900 font-semibold'
                            : gap >= 1
                              ? 'bg-emerald-50 text-emerald-800'
                              : gap <= -4
                                ? 'bg-rose-100 text-rose-900 font-semibold'
                                : gap <= -1
                                  ? 'bg-rose-50 text-rose-800'
                                  : 'bg-slate-50 text-slate-800';
                        return (
                          <td
                            key={cIdx}
                            className={`text-right font-mono tabular-nums px-2 py-1.5 border border-white ${tone}`}
                          >
                            {gPct >= 0 ? '+' : ''}
                            {gPct.toFixed(1)}%
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
