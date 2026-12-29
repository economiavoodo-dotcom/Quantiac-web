import React from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
} from 'recharts';
import { ArrowRight } from 'lucide-react';
import {
  PIPELINE_STAGES,
  M8_ABLATIONS,
  M8_META,
  M6_META,
  M2_SUMMARY,
  type ModuleId,
} from '../data/quanticData';
import { downloadProjectAsset } from '../lib/downloadAssets';

interface OverviewViewProps {
  onSelectModule: (id: ModuleId) => void;
}

export const OverviewView: React.FC<OverviewViewProps> = ({ onSelectModule }) => {
  const ablationChartData = M8_ABLATIONS.map((row) => ({
    name: row.label.replace(' sin Defensa', ' s/Def'),
    sharpe: Number(row.sharpeNet.toFixed(3)),
    cagrPct: Number((row.cagr * 100).toFixed(2)),
    volPct: Number((row.volAnnual * 100).toFixed(2)),
    maxDdAbsPct: Number((Math.abs(row.maxDd) * 100).toFixed(2)),
  }));

  const kpis = [
    {
      label: 'Universo analizado',
      value: `${M2_SUMMARY.totalCompanies}`,
      detail: '41 / 42 watchlist · 12 arquetipos',
    },
    {
      label: 'Candidatas M5 → M6',
      value: `${M6_META.assetsEvaluated} → ${M6_META.activePositions}`,
      detail: `Caja objetivo ${M6_META.cashPct.toFixed(1)}%`,
    },
    {
      label: 'Sharpe neto M6 (A1)',
      value: '1.018',
      detail: 'CAGR +23.9% · +0.390 vs EW',
    },
    {
      label: 'Ahorro fricción M7',
      value: '+20.8 bps',
      detail: 'Fricción anual 4% × ATR(14)/P',
    },
  ];

  return (
    <div className="space-y-8">
      {/* Intro band */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-200 pb-6">
        <div className="max-w-3xl">
          <p className="text-xs font-medium text-teal-700 mb-1.5">
            Snapshot verificado de 8 notebooks · Corte {M8_META.dateRange}
          </p>
          <h1 className="text-2xl lg:text-3xl font-semibold tracking-tight text-slate-900">
            Flujo cuantitativo integral de selección a backtest causal
          </h1>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            Réplica interactiva de los ocho módulos de <strong className="font-semibold text-slate-800">Quantic</strong>:
            datos extraídos directamente de las salidas guardadas del repositorio junto con simuladores y
            calculadoras numéricas que ejecutan la lógica matemática en el navegador.
          </p>
        </div>
        <button
          onClick={() => onSelectModule('m6')}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 self-start lg:self-auto"
        >
          Ver portafolio M6
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>

      {/* KPI strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map((kpi) => (
          <div
            key={kpi.label}
            className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col justify-between"
          >
            <span className="text-xs font-medium text-slate-500">{kpi.label}</span>
            <span className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900">
              {kpi.value}
            </span>
            <span className="mt-1 text-xs text-slate-500">{kpi.detail}</span>
          </div>
        ))}
      </div>

      {/* Direct Python Script Downloads */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Scripts de Machine Learning Causal (M9) listos para descargar</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Ensamble stacking purgado (Ridge + HistGradientBoosting + MLP), Ledoit-Wolf real y compuerta 4% × ATR(14)/P.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            onClick={() => onSelectModule('m9_ml')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap"
          >
            Configurar en Centro ML
          </button>
          <button
            type="button"
            onClick={() => downloadProjectAsset('strategy_quantiacs_ml.py')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-md transition-colors whitespace-nowrap"
          >
            Descargar strategy_quantiacs_ml.py
          </button>
          <button
            type="button"
            onClick={() => downloadProjectAsset('entrenar_ml_causal_real.py')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-md transition-colors whitespace-nowrap"
          >
            Descargar entrenar_ml_causal_real.py
          </button>
          <button
            type="button"
            onClick={() => downloadProjectAsset('build_panel_pit_m1.py')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-md transition-colors whitespace-nowrap"
          >
            Descargar build_panel_pit_m1.py
          </button>
        </div>
      </div>

      {/* Ablation quick chart + marginal attribution */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-lg p-5 flex flex-col">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Ablación causal OOS ({M8_META.oosSessions.toLocaleString('es-ES')} sesiones)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Comparación neta bajo fricción idéntica de 4% × ATR(14)/P con ejecución t → t+1.
              </p>
            </div>
            <button
              onClick={() => onSelectModule('m8')}
              className="text-xs font-medium text-teal-700 hover:text-teal-900 whitespace-nowrap"
            >
              Abrir M8 →
            </button>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={ablationChartData} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 11, fill: '#475569' }}
                  axisLine={{ stroke: '#cbd5e1' }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#475569' }}
                  axisLine={false}
                  tickLine={false}
                  domain={[0, 1.2]}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    fontSize: '12px',
                    fontFamily: 'JetBrains Mono, monospace',
                  }}
                />
                <ReferenceLine y={0.628} stroke="#94a3b8" strokeDasharray="4 4" />
                <Bar dataKey="sharpe" name="Sharpe Neto" fill="#0f766e" radius={[4, 4, 0, 0]} maxBarSize={56} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Atribución marginal (M8)</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Descomposición honesta del aporte de cada capa sobre el benchmark equal-weight.
            </p>
            <div className="mt-5 divide-y divide-slate-100 text-sm">
              <div className="py-3 flex items-center justify-between gap-2">
                <span className="text-slate-600">M6 vs Equal-Weight</span>
                <span className="font-mono tabular-nums font-medium text-emerald-700">+0.390 Sharpe</span>
              </div>
              <div className="py-3 flex items-center justify-between gap-2">
                <span className="text-slate-600">M7 timing/costos vs M6</span>
                <span className="font-mono tabular-nums font-medium text-amber-700">-0.051 Sharpe</span>
              </div>
              <div className="py-3 flex items-center justify-between gap-2">
                <span className="text-slate-600">Defensa vs sin defensa</span>
                <span className="font-mono tabular-nums font-medium text-rose-700">-0.256 Sharpe</span>
              </div>
              <div className="py-3 flex items-center justify-between gap-2">
                <span className="text-slate-600">Ahorro fricción M6 → M7</span>
                <span className="font-mono tabular-nums font-medium text-emerald-700">+20.8 bps/año</span>
              </div>
              <div className="py-3 flex items-center justify-between gap-2">
                <span className="text-slate-600">Actualización EMA beta_red</span>
                <span className="font-mono tabular-nums font-medium text-slate-900">0.350 → 0.387</span>
              </div>
            </div>
          </div>
          <p className="mt-4 pt-3 border-t border-slate-100 text-xs text-slate-500">
            Nota: los datos crudos de SEC EDGAR y <span className="font-mono">.nc</span> de Quantiacs residen localmente fuera del navegador.
          </p>
        </div>
      </div>

      {/* 8-stage sequential pipeline grid */}
      <div>
        <div className="flex items-baseline justify-between mb-4">
          <h2 className="text-base font-semibold text-slate-900">Arquitectura secuencial (M1 → M8)</h2>
          <span className="text-xs text-slate-500">Selecciona cualquier módulo para explorar e interactuar</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {PIPELINE_STAGES.map((stage) => (
            <button
              key={stage.id}
              onClick={() => onSelectModule(stage.moduleId)}
              className="text-left bg-white border border-slate-200 rounded-lg p-4 hover:border-teal-600 transition-colors flex flex-col justify-between group"
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                  <span className="font-mono font-semibold text-teal-700">{stage.code}</span>
                  <span>{stage.version}</span>
                </div>
                <h3 className="mt-1.5 text-sm font-semibold text-slate-900 group-hover:text-teal-800 transition-colors">
                  {stage.title}
                </h3>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">{stage.subtitle}</p>
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                <span className="text-slate-500 truncate">{stage.keyMetricLabel}</span>
                <span className="font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                  {stage.keyMetricValue}
                </span>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
