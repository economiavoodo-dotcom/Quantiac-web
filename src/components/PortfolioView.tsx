import React, { useMemo, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { Download } from 'lucide-react';
import { M6_M7_POSITIONS, M6_META } from '../data/quanticData';
import { downloadCsv, rebalanceWithCap } from '../lib/quantMath';
import { PortfolioLabSection } from './PortfolioLabSection';

type PortfolioTab = 'snapshot' | 'lab' | 'export';

export const PortfolioView: React.FC = () => {
  const [activeTab, setActiveTab] = useState<PortfolioTab>('snapshot');
  const [maxWeightCapPct, setMaxWeightCapPct] = useState(15.0);
  const [cashReservePct, setCashReservePct] = useState(M6_META.cashPct);

  const adjusted = useMemo(() => {
    const rawWeights = M6_M7_POSITIONS.map((p) => p.targetWeight);
    const rebalanced = rebalanceWithCap(
      rawWeights,
      maxWeightCapPct / 100,
      cashReservePct / 100,
    );
    return M6_M7_POSITIONS.map((p, i) => ({
      ...p,
      simWeight: rebalanced[i],
    }));
  }, [maxWeightCapPct, cashReservePct]);

  const sectorData = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of adjusted) {
      map.set(p.sector, (map.get(p.sector) ?? 0) + p.simWeight * 100);
    }
    return Array.from(map.entries())
      .map(([sector, weightPct]) => ({
        sector: sector.replace('Productos de primera necesidad', 'Consumo básico').replace('Servicios de comunicación', 'Comunicación'),
        weightPct: Number(weightPct.toFixed(2)),
      }))
      .sort((a, b) => b.weightPct - a.weightPct);
  }, [adjusted]);

  const weightChartData = adjusted.map((p) => ({
    ticker: p.ticker,
    pesoPct: Number((p.simWeight * 100).toFixed(2)),
    riesgoPct: Number((p.rcPct * 100).toFixed(2)),
  }));

  const handleExport = () => {
    downloadCsv(
      'm6_portafolio_objetivo_sim.csv',
      ['ticker', 'gics_sector', 'target_weight_m6', 'simulated_weight', 'rc_pct', 'razon_inclusion'],
      adjusted.map((p) => [
        p.ticker,
        p.sector,
        p.targetWeight.toFixed(6),
        p.simWeight.toFixed(6),
        p.rcPct.toFixed(6),
        p.reason,
      ]),
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <p className="text-xs font-medium text-teal-700 mb-1">
            Módulo 6 v1.5 · Multi-plataforma · {M6_META.dateRange}
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Constructor de portafolios y análisis previo a entrega
          </h1>
        </div>
        {activeTab === 'snapshot' && (
          <button
            onClick={handleExport}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            <Download className="w-4 h-4" />
            Exportar CSV
          </button>
        )}
      </div>

      {/* View Switcher */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit max-w-full overflow-x-auto">
        {([
          { id: 'snapshot', label: 'Snapshot M6' },
          { id: 'lab', label: 'Laboratorio de Pesos' },
          { id: 'export', label: 'Exportar Plataforma' },
        ] as Array<{ id: PortfolioTab; label: string }>).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
              activeTab === tab.id
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'lab' && <PortfolioLabSection mode="lab" />}
      {activeTab === 'export' && <PortfolioLabSection mode="export" />}

      {activeTab === 'snapshot' && (
        <>

      {/* M6 Key Diagnostics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <span className="text-xs text-slate-500">Familia elíptica seleccionada</span>
          <div className="mt-1 text-base font-semibold font-mono text-slate-900">SMT (nu={M6_META.nu.toFixed(1)})</div>
          <span className="text-xs text-slate-500">Curtosis exc. {M6_META.excessKurtosis} · skew {M6_META.medianEmpSkew}</span>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <span className="text-xs text-slate-500">Test F eficiencia GMVP</span>
          <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900">
            F={M6_META.fStat.toFixed(3)}
          </div>
          <span className="text-xs text-slate-500">p={M6_META.fPVal} → colapso GMVP</span>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <span className="text-xs text-slate-500">Riesgo cartera REF q* (#50)</span>
          <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900">
            Vol {M6_META.volPct}%
          </div>
          <span className="text-xs text-slate-500">E[R] +{M6_META.expectedRetPct}% · ES97.5(1d) {M6_META.es975OneDayPct}%</span>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <span className="text-xs text-slate-500">Shrinkage Ledoit-Wolf</span>
          <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900">
            δ={M6_META.ledoitWolfDelta.toFixed(2)}
          </div>
          <span className="text-xs text-slate-500">cond(Σ)={M6_META.condSigma} · n/k=18.0</span>
        </div>
      </div>

      {/* Interactive Cap & Cash Simulator + Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Pesos activos vs contribución de riesgo (%)</h2>
              <p className="text-xs text-slate-500">15 posiciones activas sobre 28 evaluadas (B={M6_META.refReplicas} réplicas REF).</p>
            </div>
            <span className="font-mono text-xs text-slate-500">
              Suma invertida: {(adjusted.reduce((s, p) => s + p.simWeight, 0) * 100).toFixed(2)}%
            </span>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weightChartData} margin={{ top: 8, right: 8, left: -12, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="ticker" tick={{ fontSize: 10, fill: '#475569' }} />
                <YAxis tick={{ fontSize: 11, fill: '#475569' }} unit="%" axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ fontSize: '12px', fontFamily: 'JetBrains Mono, monospace' }} />
                <Bar dataKey="pesoPct" name="Peso (%)" fill="#0f766e" radius={[3, 3, 0, 0]} />
                <Bar dataKey="riesgoPct" name="RC (%)" fill="#94a3b8" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Restricciones interactivas</h2>
              <p className="text-xs text-slate-500 mt-0.5">Reasigna pesos en vivo respetando tope individual y reserva de caja.</p>
            </div>
            <label className="block">
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-600">Tope máximo por activo (u_eff)</span>
                <span className="font-mono tabular-nums font-medium text-slate-900">{maxWeightCapPct.toFixed(1)}%</span>
              </div>
              <input
                type="range"
                min={7.5}
                max={20}
                step={0.5}
                value={maxWeightCapPct}
                onChange={(e) => setMaxWeightCapPct(Number(e.target.value))}
                className="w-full accent-teal-700 cursor-pointer"
              />
            </label>
            <label className="block">
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-600">Reserva de caja (%)</span>
                <span className="font-mono tabular-nums font-medium text-slate-900">{cashReservePct.toFixed(1)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={30}
                step={0.5}
                value={cashReservePct}
                onChange={(e) => setCashReservePct(Number(e.target.value))}
                className="w-full accent-teal-700 cursor-pointer"
              />
            </label>
            <button
              onClick={() => {
                setMaxWeightCapPct(15.0);
                setCashReservePct(M6_META.cashPct);
              }}
              className="text-xs font-medium text-teal-700 hover:text-teal-900"
            >
              Restaurar snapshot M6
            </button>
          </div>

          <div className="pt-4 border-t border-slate-100">
            <h3 className="text-xs font-semibold text-slate-700 mb-2.5">Exposición por sector</h3>
            <div className="space-y-2">
              {sectorData.map((s) => (
                <div key={s.sector}>
                  <div className="flex justify-between text-xs mb-0.5">
                    <span className="text-slate-600 truncate pr-2">{s.sector}</span>
                    <span className="font-mono tabular-nums text-slate-900">{s.weightPct.toFixed(1)}%</span>
                  </div>
                  <div className="h-1.5 bg-slate-100 rounded overflow-hidden">
                    <div
                      className="h-full bg-slate-800 rounded"
                      style={{ width: `${Math.min(100, (s.weightPct / 45) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Exact 15-position table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">Posiciones activas M6 (w_REF)</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="text-left font-medium px-5 py-2.5">Ticker</th>
                <th className="text-left font-medium px-4 py-2.5">Sector GICS</th>
                <th className="text-right font-medium px-4 py-2.5">Peso M6</th>
                <th className="text-right font-medium px-4 py-2.5">Simulado</th>
                <th className="text-right font-medium px-4 py-2.5">RC %</th>
                <th className="text-right font-medium px-4 py-2.5">σ REF</th>
                <th className="text-left font-medium px-5 py-2.5">Razón inclusión</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {adjusted.map((p) => (
                <tr key={p.ticker} className="hover:bg-slate-50">
                  <td className="px-5 py-2.5 font-mono font-semibold text-slate-900">{p.ticker}</td>
                  <td className="px-4 py-2.5 text-slate-700">{p.sector}</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                    {(p.targetWeight * 100).toFixed(2)}%
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums font-medium text-teal-700">
                    {(p.simWeight * 100).toFixed(2)}%
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                    {(p.rcPct * 100).toFixed(2)}%
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-500">
                    {(p.wStdRef * 100).toFixed(2)}%
                  </td>
                  <td className="px-5 py-2.5 font-mono text-[11px] text-slate-600">{p.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
        </>
      )}
    </div>
  );
};
