import React, { useMemo, useState } from 'react';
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
import {
  M1_ROIC_REPAIRS,
  M1_SUMMARY,
  M1_WATCHLIST_AUDIT,
  M2_ARCHETYPES,
  M2_CLASSIFICATION,
  M2_MODEL_COUNTS,
  M2_SUMMARY,
} from '../data/quanticData';
import { computeThreeStageDcf } from '../lib/quantMath';

export const FundamentalView: React.FC = () => {
  const [sortBy, setSortBy] = useState<'count' | 'medianUpside' | 'vGreaterThanP'>('count');
  const [activeTab, setActiveTab] = useState<'m2' | 'm1' | 'calc'>('m2');

  // Interactive 3-Stage DCF inputs (defaults reflective of mid-cap cash-generative firm)
  const [revenue0, setRevenue0] = useState(12500);
  const [operatingMargin, setOperatingMargin] = useState(18.5);
  const [roic, setRoic] = useState(21.0);
  const [growthStage1, setGrowthStage1] = useState(9.0);
  const [terminalGrowth, setTerminalGrowth] = useState(2.5);
  const [wacc, setWacc] = useState(9.0);
  const [netDebt, setNetDebt] = useState(3200);
  const [sharesM, setSharesM] = useState(140);
  const [marketPrice, setMarketPrice] = useState(125);

  const dcf = useMemo(
    () =>
      computeThreeStageDcf({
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

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <p className="text-xs font-medium text-teal-700 mb-1">Módulo 1 v1.3.0 · Módulo 2 v6.1.0</p>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Selección, saneamiento y valoración fundamental por arquetipo
          </h1>
        </div>
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start sm:self-auto">
          <button
            onClick={() => setActiveTab('m2')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'm2' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Arquetipos M2
          </button>
          <button
            onClick={() => setActiveTab('m1')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'm1' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Auditoría M1
          </button>
          <button
            onClick={() => setActiveTab('calc')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'calc' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Calculadora DCF
          </button>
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
              <h2 className="text-base font-semibold text-slate-900">Resumen por arquetipo de industria (12)</h2>
              <div className="flex items-center gap-2 text-xs">
                <span className="text-slate-500">Ordenar:</span>
                <button
                  onClick={() => setSortBy('count')}
                  className={`px-2 py-1 rounded ${sortBy === 'count' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
                >
                  Empresas
                </button>
                <button
                  onClick={() => setSortBy('medianUpside')}
                  className={`px-2 py-1 rounded ${sortBy === 'medianUpside' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
                >
                  Upside
                </button>
                <button
                  onClick={() => setSortBy('vGreaterThanP')}
                  className={`px-2 py-1 rounded ${sortBy === 'vGreaterThanP' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
                >
                  V0 &gt; P
                </button>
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
                    <tr key={row.archetype} className="hover:bg-slate-50 transition-colors">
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
                Ajustes de capital operativo y mediana sectorial ejecutados en Celda 21 de M1.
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
                    <tr key={r.ticker} className="hover:bg-slate-50">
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
                  <div key={sr.ticker} className="py-2 flex items-center justify-between gap-3">
                    <span className="font-mono font-semibold text-slate-900">{sr.ticker}</span>
                    <span className="font-mono tabular-nums text-slate-700">
                      {(sr.shares / 1e6).toFixed(1)}M acciones
                    </span>
                    <span className="font-mono text-[11px] text-slate-500">{sr.source}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'calc' && (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Motor DCF FCFF 3 etapas</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Cálculo determinista en cliente con tasa de reinversión g / ROIC y convergencia lineal años 4–10.
              </p>
            </div>
            {[
              { label: 'Ingresos año 0 ($M)', val: revenue0, set: setRevenue0, min: 500, max: 100000, step: 500, suffix: '' },
              { label: 'Margen operativo EBIT (%)', val: operatingMargin, set: setOperatingMargin, min: 3, max: 45, step: 0.5, suffix: '%' },
              { label: 'ROIC orgánico (%)', val: roic, set: setRoic, min: 5, max: 50, step: 0.5, suffix: '%' },
              { label: 'Crecimiento etapa 1 (%)', val: growthStage1, set: setGrowthStage1, min: -5, max: 25, step: 0.5, suffix: '%' },
              { label: 'Crecimiento terminal g∞ (%)', val: terminalGrowth, set: setTerminalGrowth, min: 0.5, max: 4.0, step: 0.1, suffix: '%' },
              { label: 'WACC (%)', val: wacc, set: setWacc, min: 5.5, max: 15, step: 0.25, suffix: '%' },
              { label: 'Deuda neta ($M)', val: netDebt, set: setNetDebt, min: -10000, max: 40000, step: 250, suffix: '' },
              { label: 'Acciones diluidas (M)', val: sharesM, set: setSharesM, min: 10, max: 2000, step: 5, suffix: '' },
              { label: 'Precio mercado ($)', val: marketPrice, set: setMarketPrice, min: 5, max: 800, step: 1, suffix: '' },
            ].map((ctrl) => (
              <label key={ctrl.label} className="block">
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-600">{ctrl.label}</span>
                  <span className="font-mono tabular-nums font-medium text-slate-900">
                    {ctrl.val.toLocaleString('es-ES')}
                    {ctrl.suffix}
                  </span>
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

          <div className="lg:col-span-3 space-y-6">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="bg-white border border-slate-200 rounded-lg p-4">
                <span className="text-xs text-slate-500">Valor intrínseco V0</span>
                <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900">
                  ${dcf.intrinsicPrice.toFixed(2)}
                </div>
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
              </div>
              <div className="bg-white border border-slate-200 rounded-lg p-4">
                <span className="text-xs text-slate-500">Diagnóstico M2</span>
                <div className="mt-1.5 text-sm font-semibold text-slate-900">{dcf.classification}</div>
              </div>
              <div className="bg-white border border-slate-200 rounded-lg p-4">
                <span className="text-xs text-slate-500">Peso Valor Terminal</span>
                <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900">
                  {dcf.tvSharePct.toFixed(1)}%
                </div>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <h3 className="text-sm font-semibold text-slate-900 mb-3">
                Proyección FCFF y valor presente ($M) — EV: ${(dcf.enterpriseValue / 1000).toFixed(2)}B
              </h3>
              <div className="h-56 w-full">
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
      )}
    </div>
  );
};
