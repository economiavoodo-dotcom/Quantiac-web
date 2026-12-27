import React, { useMemo, useState } from 'react';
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
import { M3_CVS_DIAGNOSTIC, M4_DVA_DIAGNOSTIC } from '../data/quanticData';
import { simulateMarkovBridge, solveImpliedGrowth } from '../lib/quantMath';

export const StochasticView: React.FC = () => {
  // M3 Interactive Markov Bridge parameters (initialized from real CVS snapshot)
  const [p0, setP0] = useState(M3_CVS_DIAGNOSTIC.price0);
  const [targetVm, setTargetVm] = useState(M3_CVS_DIAGNOSTIC.vm);
  const [sigmaAnnualPct, setSigmaAnnualPct] = useState(M3_CVS_DIAGNOSTIC.sigmaEffPct);
  const [barrierPct, setBarrierPct] = useState(-20);
  const [stressProbPct, setStressProbPct] = useState(M3_CVS_DIAGNOSTIC.stressProbPct);
  const [horizonDays, setHorizonDays] = useState(252);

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

  // M4 Reverse DCF solver parameters (defaults scaled to DVA-like EV/FCFF structure)
  const [revDcf, setRevDcf] = useState(12800);
  const [marginDcf, setMarginDcf] = useState(15.0);
  const [roicDcf, setRoicDcf] = useState(16.0);
  const [waccDcf, setWaccDcf] = useState(8.8);
  const [netDebtDcf, setNetDebtDcf] = useState(9400);
  const [sharesDcf, setSharesDcf] = useState(75.6);
  const [mktPriceDcf, setMktPriceDcf] = useState(M4_DVA_DIAGNOSTIC.price0);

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

  const resetCvs = () => {
    setP0(M3_CVS_DIAGNOSTIC.price0);
    setTargetVm(M3_CVS_DIAGNOSTIC.vm);
    setSigmaAnnualPct(M3_CVS_DIAGNOSTIC.sigmaEffPct);
    setBarrierPct(-20);
    setStressProbPct(M3_CVS_DIAGNOSTIC.stressProbPct);
    setHorizonDays(252);
  };

  return (
    <div className="space-y-8">
      <div className="border-b border-slate-200 pb-5">
        <p className="text-xs font-medium text-teal-700 mb-1">Módulo 3 v1.0.0 · Módulo 4 v1.0.0</p>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Puentes de Markov y motor de Reverse DCF
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Evaluación prospectiva de riesgo de trayectoria hacia V(m) (M3) frente a las expectativas implícitas en el precio actual (M4).
        </p>
      </div>

      {/* M3 Section */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Simulador Puente de Markov (M3)</h2>
              <p className="text-xs text-slate-500 mt-0.5">Referencia inicial: {M3_CVS_DIAGNOSTIC.ticker} ({M3_CVS_DIAGNOSTIC.exchange})</p>
            </div>
            <button
              onClick={resetCvs}
              className="text-xs font-medium text-teal-700 hover:text-teal-900 whitespace-nowrap"
            >
              Reset CVS
            </button>
          </div>

          <div className="space-y-3 pt-1">
            {[
              { label: 'Precio actual P0 ($)', val: p0, set: setP0, min: 20, max: 350, step: 1 },
              { label: 'Valor objetivo V(m) ($)', val: targetVm, set: setTargetVm, min: 40, max: 450, step: 1 },
              { label: 'Volatilidad efectiva (%)', val: sigmaAnnualPct, set: setSigmaAnnualPct, min: 10, max: 70, step: 0.5 },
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
                  value={c.val}
                  onChange={(e) => c.set(Number(e.target.value))}
                  className="w-full accent-teal-700 cursor-pointer"
                />
              </label>
            ))}
          </div>

          <div className="pt-3 border-t border-slate-100 grid grid-cols-2 gap-3 text-xs">
            <div>
              <span className="text-slate-500 block">P_stop simulado</span>
              <span className="font-mono tabular-nums text-base font-semibold text-rose-700">
                {(bridge.pStopSimulated * 100).toFixed(2)}%
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">P_stop analítico (Ec. 1.5c)</span>
              <span className="font-mono tabular-nums text-base font-semibold text-slate-900">
                {(bridge.pStopAnalytical * 100).toFixed(2)}%
              </span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-lg p-5 flex flex-col">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Bandas p10 / p50 / p90 y trayectorias puente</h3>
              <p className="text-xs text-slate-500">
                180 trayectorias dinámicas condicionadas con cambio de volatilidad por estrés (1.55×).
              </p>
            </div>
            <span className="font-mono text-xs text-slate-500">
              Validación notebook err={M3_CVS_DIAGNOSTIC.validationAbsErr}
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
                  y={p0 * (1 + barrierPct / 100)}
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
              <span className="text-slate-500 block">CVS Régimen M3</span>
              <span className="font-mono font-medium text-slate-900">
                {M3_CVS_DIAGNOSTIC.regime} ({M3_CVS_DIAGNOSTIC.regimeProbPct}%)
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">CVS Upside M2</span>
              <span className="font-mono font-medium text-emerald-700">+{M3_CVS_DIAGNOSTIC.upsidePct}%</span>
            </div>
            <div>
              <span className="text-slate-500 block">CVS VaR95 (libre)</span>
              <span className="font-mono font-medium text-rose-700">{M3_CVS_DIAGNOSTIC.mcFreeVar95Pct}%</span>
            </div>
            <div>
              <span className="text-slate-500 block">Diagnóstico M3</span>
              <span className="font-mono font-medium text-amber-700">{M3_CVS_DIAGNOSTIC.diagnosis}</span>
            </div>
          </div>
        </div>
      </section>

      {/* M4 Section */}
      <section className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Snapshot M4 — {M4_DVA_DIAGNOSTIC.ticker} ({M4_DVA_DIAGNOSTIC.company})</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Ramas enrutadas: {M4_DVA_DIAGNOSTIC.routingEvFcff} EV/FCFF · {M4_DVA_DIAGNOSTIC.routingEquityRi} Equity/RI
            </p>
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            <div className="py-2 flex justify-between"><span className="text-slate-600">Precio / EV mercado</span><span className="font-mono text-slate-900">${M4_DVA_DIAGNOSTIC.price0} · ${M4_DVA_DIAGNOSTIC.evMarketB}B</span></div>
            <div className="py-2 flex justify-between"><span className="text-slate-600">g implícito Brent (Ec. 1.5)</span><span className="font-mono font-medium text-rose-700">{M4_DVA_DIAGNOSTIC.gImpliedBrentPct}% ({M4_DVA_DIAGNOSTIC.brentStatus})</span></div>
            <div className="py-2 flex justify-between"><span className="text-slate-600">ABC aceptados (Ec. 1.5b)</span><span className="font-mono text-slate-900">{M4_DVA_DIAGNOSTIC.abcAccepted} ({M4_DVA_DIAGNOSTIC.abcAcceptancePct}%)</span></div>
            <div className="py-2 flex justify-between"><span className="text-slate-600">Error recomposición / z_brecha</span><span className="font-mono text-slate-900">{M4_DVA_DIAGNOSTIC.recompErrPct}% · {M4_DVA_DIAGNOSTIC.zBrecha}</span></div>
            <div className="py-2 flex justify-between"><span className="text-slate-600">Cruce M3 (P_conv / P_stop)</span><span className="font-mono text-slate-900">{M4_DVA_DIAGNOSTIC.m3PConvPct}% · {M4_DVA_DIAGNOSTIC.m3PStopDynPct}%</span></div>
            <div className="py-2 flex justify-between"><span className="text-slate-600">Veredicto final</span><span className="font-mono font-medium text-amber-700">{M4_DVA_DIAGNOSTIC.verdict}</span></div>
          </div>
          <div className="pt-2 text-xs text-slate-500">
            Score M4: <span className="font-mono font-semibold text-slate-900">{M4_DVA_DIAGNOSTIC.score}/100</span> (rank #{M4_DVA_DIAGNOSTIC.rank}).
          </div>
        </div>

        <div className="lg:col-span-3 bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex flex-wrap items-start justify-between gap-4 mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Inversor Reverse DCF interactivo (búsqueda de raíz)</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Calcula el crecimiento implícito g_imp que iguala el valor intrínseco FCFF al precio de mercado.
              </p>
            </div>
            <div className="text-right">
              <span className="text-xs text-slate-500 block">g_imp resuelto</span>
              <span
                className={`text-2xl font-semibold font-mono tabular-nums ${
                  reverseDcf.impliedGrowth < 0 ? 'text-emerald-700' : 'text-slate-900'
                }`}
              >
                {reverseDcf.impliedGrowth >= 0 ? '+' : ''}
                {(reverseDcf.impliedGrowth * 100).toFixed(2)}%
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {[
              { label: 'Precio de mercado ($)', val: mktPriceDcf, set: setMktPriceDcf, min: 40, max: 400, step: 1 },
              { label: 'Ingresos actuales ($M)', val: revDcf, set: setRevDcf, min: 2000, max: 40000, step: 200 },
              { label: 'Margen operativo EBIT (%)', val: marginDcf, set: setMarginDcf, min: 5, max: 35, step: 0.5 },
              { label: 'ROIC marginal (%)', val: roicDcf, set: setRoicDcf, min: 6, max: 40, step: 0.5 },
              { label: 'WACC (%)', val: waccDcf, set: setWaccDcf, min: 6, max: 14, step: 0.2 },
              { label: 'Deuda neta ($M)', val: netDebtDcf, set: setNetDebtDcf, min: 0, max: 25000, step: 200 },
              { label: 'Acciones diluidas (M)', val: sharesDcf, set: setSharesDcf, min: 20, max: 400, step: 1 },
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
                  value={ctrl.val}
                  onChange={(e) => ctrl.set(Number(e.target.value))}
                  className="w-full accent-teal-700 cursor-pointer"
                />
              </label>
            ))}
          </div>

          <div className="mt-5 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-600">
              Estado convergencia:{' '}
              <strong className="font-mono text-slate-900">
                {reverseDcf.converged ? 'CONVERGIDO' : 'ACOTADO_BORDE'}
              </strong>{' '}
              (err {reverseDcf.errorPct.toFixed(3)}%)
            </span>
            <span className="text-slate-500">
              {reverseDcf.impliedGrowth < 0
                ? 'El mercado descuenta contracción: margen de seguridad elevado si el negocio se estabiliza.'
                : reverseDcf.impliedGrowth > 0.14
                  ? 'El mercado descuenta crecimiento exigente: mayor riesgo de múltiplo.'
                  : 'Expectativas implícitas en rango operativo moderado.'}
            </span>
          </div>
        </div>
      </section>
    </div>
  );
};
