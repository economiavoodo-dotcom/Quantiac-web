import React, { useMemo, useState } from 'react';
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
import { M5_BRKB_DIAGNOSTIC, M6_CANDIDATES, M6_M7_POSITIONS } from '../data/quanticData';
import { computeGirfCurve } from '../lib/quantMath';

export const EconometricView: React.FC = () => {
  const [p11, setP11] = useState(M5_BRKB_DIAGNOSTIC.p11Reg);
  const [phi1Pos, setPhi1Pos] = useState(M5_BRKB_DIAGNOSTIC.phi1Pos);
  const [phi1Neg, setPhi1Neg] = useState(M5_BRKB_DIAGNOSTIC.phi1Neg);
  const [kappaSigma, setKappaSigma] = useState(1.65);
  const [shockAtr, setShockAtr] = useState(1.5);
  const [filterMode, setFilterMode] = useState<'all' | 'active' | 'rejected'>('all');

  const activeSet = useMemo(() => new Set(M6_M7_POSITIONS.map((p) => p.ticker)), []);
  const principalSet = useMemo(
    () =>
      new Set(
        M6_M7_POSITIONS.filter((p) => p.reason.includes('CANDIDATA_PRINCIPAL_M5')).map((p) => p.ticker),
      ),
    [],
  );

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

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-5">
        <p className="text-xs font-medium text-teal-700 mb-1">Módulo 5 v1.0.0 · {M5_BRKB_DIAGNOSTIC.dateRange}</p>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Filtro econométrico no lineal (MS-AR, asAR/SETAR, GIRF y EVT)
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Evaluación sobre 214 empresas con ATR Wilder real (high/low) y selección de 28 candidatas hacia M6.
        </p>
      </div>

      {/* BRK.B Real Diagnostic Card */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <span className="text-xs text-slate-500">Diagnóstico referencia</span>
          <div className="mt-1 text-xl font-semibold font-mono text-slate-900">{M5_BRKB_DIAGNOSTIC.ticker}</div>
          <span className="text-xs text-teal-700 font-medium">{M5_BRKB_DIAGNOSTIC.msarState}</span>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <span className="text-xs text-slate-500">Persistencia Hamilton p11</span>
          <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900">
            {M5_BRKB_DIAGNOSTIC.p11Reg.toFixed(3)}
          </div>
          <span className="text-xs text-slate-500">Duración D1 = {M5_BRKB_DIAGNOSTIC.durationD1Days} días · xi1 = {M5_BRKB_DIAGNOSTIC.xi1Pct}%</span>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <span className="text-xs text-slate-500">Test Rachas &amp; PT</span>
          <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900">
            Z={M5_BRKB_DIAGNOSTIC.runsZ}
          </div>
          <span className="text-xs text-slate-500">p={M5_BRKB_DIAGNOSTIC.runsP} · PT={M5_BRKB_DIAGNOSTIC.ptStat}</span>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <span className="text-xs text-slate-500">Cola EVT/GPD (ES)</span>
          <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900">
            {M5_BRKB_DIAGNOSTIC.esGpdAtr} ATR
          </div>
          <span className="text-xs text-slate-500">({M5_BRKB_DIAGNOSTIC.esGpdPct}%) · peso máx {M5_BRKB_DIAGNOSTIC.maxWeightPct}%</span>
        </div>
      </div>

      {/* Interactive GIRF Curve */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Simulador GIRF asimétrico</h2>
              <p className="text-xs text-slate-500 mt-0.5">Respuesta generalizada al impulso (+ATR vs −ATR).</p>
            </div>
            <button
              onClick={() => {
                setP11(M5_BRKB_DIAGNOSTIC.p11Reg);
                setPhi1Pos(M5_BRKB_DIAGNOSTIC.phi1Pos);
                setPhi1Neg(M5_BRKB_DIAGNOSTIC.phi1Neg);
                setKappaSigma(1.65);
                setShockAtr(1.5);
              }}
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
                value={ctrl.val}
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
          <h3 className="text-base font-semibold text-slate-900 mb-1">Curva GIRF (horizonte 0 → 20 sesiones)</h3>
          <p className="text-xs text-slate-500 mb-4">
            Impacto proyectado en unidades ATR diferenciando choques positivos y negativos bajo leverage asAR.
          </p>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={girf.curve} margin={{ top: 8, right: 16, left: -8, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="horizon" tickFormatter={(h) => `h+${h}`} tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{ fontSize: '12px', fontFamily: 'JetBrains Mono, monospace' }}
                />
                <ReferenceLine y={0} stroke="#64748b" />
                <Line
                  type="monotone"
                  dataKey="positiveShockAtr"
                  name="Choque +ATR"
                  stroke="#16a34a"
                  strokeWidth={2}
                  dot={false}
                />
                <Line
                  type="monotone"
                  dataKey="negativeShockAtr"
                  name="Choque −ATR"
                  stroke="#dc2626"
                  strokeWidth={2}
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap gap-x-6 gap-y-1 text-xs text-slate-600">
            <span>BRK.B asAR real: <strong className="font-mono text-slate-900">phi1+={M5_BRKB_DIAGNOSTIC.phi1Pos}, phi1-={M5_BRKB_DIAGNOSTIC.phi1Neg}</strong></span>
            <span>Vol regímenes: <strong className="font-mono text-slate-900">sig1+={M5_BRKB_DIAGNOSTIC.sig1Pos}, sig1-={M5_BRKB_DIAGNOSTIC.sig1Neg}</strong></span>
            <span>GIRF m_t: <strong className="font-mono text-slate-900">{M5_BRKB_DIAGNOSTIC.girfMtDays}d</strong></span>
            <span>HDR unimodal: <strong className="font-mono text-slate-900">rho_recup={M5_BRKB_DIAGNOSTIC.rhoRecupPct}%</strong></span>
          </div>
        </div>
      </div>

      {/* 28 candidate universe */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Universo filtrado M5 → M6 (28 candidatas)</h2>
            <p className="text-xs text-slate-500">15 seleccionadas con peso activo en M6 y 13 bloqueadas por optimización / ortogonalidad.</p>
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
            return (
              <div
                key={ticker}
                className={`border rounded-md px-3 py-2.5 text-xs ${
                  isActive
                    ? 'border-teal-200 bg-teal-50/40'
                    : 'border-slate-200 bg-slate-50'
                }`}
              >
                <div className="font-mono font-semibold text-slate-900">{ticker}</div>
                <div className="mt-1 text-[11px] text-slate-600">
                  {isPrincipal ? 'Principal M5' : isActive ? 'Activa M6' : 'Bloqueada (w=0)'}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
