import React, { useMemo, useState } from 'react';
import { M6_M7_POSITIONS, M7_META } from '../data/quanticData';

export const TechnicalView: React.FC = () => {
  const [search, setSearch] = useState('');
  const [gateFilter, setGateFilter] = useState<'all' | 'open' | 'closed'>('all');

  // Interactive M7 Rebalance Statistical & Cost Gate Simulator
  const [deltaUBps, setDeltaUBps] = useState(M7_META.deltaUBps);
  const [atrPct, setAtrPct] = useState(1.93);
  const [kappaCost, setKappaCost] = useState(1.5);
  const [ntpPort, setNtpPort] = useState(M7_META.ntpPort);
  const [tauThreshold, setTauThreshold] = useState(M7_META.tauThreshold);

  // Quantiacs friction = 4% * ATR(14)/P (expressed in bps)
  const costBps = atrPct * 100 * 0.04;
  const requiredDeltaUBps = costBps * kappaCost;
  const passesStat = ntpPort >= tauThreshold;
  const passesCost = deltaUBps > requiredDeltaUBps;
  const globalDecision =
    passesStat && passesCost
      ? 'OPERAR_REBALANCEO'
      : !passesStat
        ? 'CONGELAR_ESTADISTICO'
        : 'CONGELAR_COSTO';

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return M6_M7_POSITIONS.filter((p) => {
      if (q && !p.ticker.toLowerCase().includes(q) && !p.sector.toLowerCase().includes(q)) {
        return false;
      }
      if (gateFilter === 'open') return p.gEntry === 1;
      if (gateFilter === 'closed') return p.gEntry === 0;
      return true;
    });
  }, [search, gateFilter]);

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-5">
        <p className="text-xs font-medium text-teal-700 mb-1">Módulo 7 v1.0.0 · Ortogonalidad estricta verificada</p>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Análisis técnico adaptativo, rebalanceo estadístico y control de costos
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Ningún activo rechazado por M1–M6 (w_REF = 0) puede abrirse. Las 15 posiciones aplicaron shrinkage hacia θ₀ (EMA 5/20, ATR 14, RSI 14 [30–70]).
        </p>
      </div>

      {/* Live Cost & Statistical Gate Simulator */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex flex-wrap items-start justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Simulador de compuerta estadística y costos (M7)</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Fricción real Quantiacs = 4% × ATR(14)/P. Requiere NTP ≥ τ y ΔU(m_t) &gt; κ × Costo.
              </p>
            </div>
            <button
              onClick={() => {
                setDeltaUBps(M7_META.deltaUBps);
                setAtrPct(1.93);
                setKappaCost(1.5);
                setNtpPort(M7_META.ntpPort);
                setTauThreshold(M7_META.tauThreshold);
              }}
              className="text-xs font-medium text-teal-700 hover:text-teal-900 whitespace-nowrap"
            >
              Snapshot M7
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {[
              { label: 'Mejora utilidad esperada ΔU (bps)', val: deltaUBps, set: setDeltaUBps, min: -15, max: 35, step: 0.5 },
              { label: 'ATR(14) / Precio (%)', val: atrPct, set: setAtrPct, min: 0.5, max: 5.0, step: 0.05 },
              { label: 'Multiplicador de costo κ', val: kappaCost, set: setKappaCost, min: 0.8, max: 3.0, step: 0.1 },
              { label: 'NTP cartera (d² vs umbral)', val: ntpPort, set: setNtpPort, min: 0.5, max: 1.0, step: 0.01 },
              { label: 'Umbral estadístico τ', val: tauThreshold, set: setTauThreshold, min: 0.65, max: 0.99, step: 0.01 },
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
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between">
          <div>
            <span className="text-xs text-slate-500">Decisión global simulada</span>
            <div
              className={`mt-1.5 text-lg font-semibold font-mono ${
                globalDecision === 'OPERAR_REBALANCEO' ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {globalDecision}
            </div>
            <div className="mt-4 divide-y divide-slate-100 text-xs">
              <div className="py-2 flex justify-between">
                <span className="text-slate-600">Fricción 4% × ATR(14)</span>
                <span className="font-mono tabular-nums text-slate-900">{costBps.toFixed(2)} bps</span>
              </div>
              <div className="py-2 flex justify-between">
                <span className="text-slate-600">Umbral κ × Costo</span>
                <span className="font-mono tabular-nums text-slate-900">{requiredDeltaUBps.toFixed(2)} bps</span>
              </div>
              <div className="py-2 flex justify-between">
                <span className="text-slate-600">Compuerta estadística</span>
                <span className={`font-mono font-medium ${passesStat ? 'text-emerald-700' : 'text-rose-700'}`}>
                  {passesStat ? 'PASA' : 'BLOQUEA'}
                </span>
              </div>
              <div className="py-2 flex justify-between">
                <span className="text-slate-600">Compuerta de costos</span>
                <span className={`font-mono font-medium ${passesCost ? 'text-emerald-700' : 'text-rose-700'}`}>
                  {passesCost ? 'PASA' : 'BLOQUEA'}
                </span>
              </div>
            </div>
          </div>
          <p className="mt-4 pt-3 border-t border-slate-100 text-xs text-slate-500">
            Snapshot real: d²={M7_META.d2CurrRef.toFixed(6)} vs p85={M7_META.d2P85Meta.toFixed(6)} · ΔU={M7_META.deltaUBps.toFixed(2)} bps · Horizonte m={M7_META.mPortDays}d.
          </p>
        </div>
      </div>

      {/* Exact 15-asset M7 Operational Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Estado de compuertas tácticas (15 activos M6)</h2>
            <p className="text-xs text-slate-500">G_entry abierta: {M7_META.gEntryOpenCount} / 15 (RMD, HCA, NFLX) · Defensas activas: 0</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              placeholder="Buscar ticker..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-md focus:border-teal-600 focus:outline-none w-36"
            />
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {([
                ['all', 'Todos'],
                ['open', 'G_entry=1'],
                ['closed', 'G_entry=0'],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => setGateFilter(key)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                    gateFilter === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="text-left font-medium px-5 py-2.5">Ticker</th>
                <th className="text-right font-medium px-3 py-2.5">w_REF</th>
                <th className="text-right font-medium px-3 py-2.5">G_entry</th>
                <th className="text-right font-medium px-3 py-2.5">RSI(14)</th>
                <th className="text-right font-medium px-3 py-2.5">ext_atr</th>
                <th className="text-right font-medium px-3 py-2.5">α_exec</th>
                <th className="text-right font-medium px-3 py-2.5">delta_J</th>
                <th className="text-right font-medium px-3 py-2.5">PRD ($)</th>
                <th className="text-right font-medium px-3 py-2.5">Racha/p99</th>
                <th className="text-left font-medium px-5 py-2.5">Gatillo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((p) => (
                <tr key={p.ticker} className="hover:bg-slate-50">
                  <td className="px-5 py-2.5 font-mono font-semibold text-slate-900">{p.ticker}</td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">
                    {(p.targetWeight * 100).toFixed(2)}%
                  </td>
                  <td
                    className={`px-3 py-2.5 text-right font-mono tabular-nums font-medium ${
                      p.gEntry === 1 ? 'text-emerald-700' : 'text-slate-500'
                    }`}
                  >
                    {p.gEntry}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">
                    {p.rsi.toFixed(1)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">
                    {p.extAtr.toFixed(3)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">
                    {p.alphaExec.toFixed(3)}
                  </td>
                  <td
                    className={`px-3 py-2.5 text-right font-mono tabular-nums ${
                      p.deltaJ >= 0 ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {p.deltaJ >= 0 ? '+' : ''}
                    {p.deltaJ.toFixed(2)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">
                    ${p.prdUsd.toFixed(2)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-600">
                    {p.rachaAdv}/{p.rachaCrit99}
                  </td>
                  <td className="px-5 py-2.5 font-mono text-[11px] text-slate-600">{p.gatillo}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
