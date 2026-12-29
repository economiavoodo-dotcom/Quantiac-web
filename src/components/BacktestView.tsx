import React, { useState } from 'react';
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
import { Check, Copy, Download } from 'lucide-react';
import {
  M8_ABLATIONS,
  M8_LEARNING_GRID,
  M8_META,
  QUANTIACS_ADAPTER_SNIPPET,
} from '../data/quanticData';
import { downloadCsv } from '../lib/quantMath';
import { downloadProjectAsset } from '../lib/downloadAssets';

export const BacktestView: React.FC = () => {
  const [copied, setCopied] = useState(false);

  const chartData = M8_ABLATIONS.map((a) => ({
    name: a.label,
    cagrPct: Number((a.cagr * 100).toFixed(2)),
    volPct: Number((a.volAnnual * 100).toFixed(2)),
    maxDdPct: Number((Math.abs(a.maxDd) * 100).toFixed(2)),
  }));

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(QUANTIACS_ADAPTER_SNIPPET);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleDownloadAblations = () => {
    downloadCsv(
      'm8_ablaciones_resumen.csv',
      [
        'estrategia',
        'sharpe_neto',
        'cagr',
        'vol_anual',
        'max_dd',
        'turnover_anual',
        'costo_anual_bps',
        'exposicion_media',
        'defensas_disparadas',
        'vol_ratio_real_pred',
      ],
      M8_ABLATIONS.map((r) => [
        r.strategy,
        r.sharpeNet,
        r.cagr,
        r.volAnnual,
        r.maxDd,
        r.turnoverAnnual,
        r.costAnnualBps,
        r.avgExposure,
        r.defensesTriggered,
        r.volRatioRealPred,
      ]),
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <p className="text-xs font-medium text-teal-700 mb-1">
            Módulo 8 v1.0.0 · {M8_META.oosSessions.toLocaleString('es-ES')} sesiones OOS ({M8_META.dateRange})
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Backtest causal en 2 velocidades y adaptador Quantiacs
          </h1>
        </div>
        <button
          onClick={handleDownloadAblations}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Download className="w-4 h-4" />
          Exportar ablaciones
        </button>
      </div>

      {/* Downloadable M9 ML Python Scripts */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Archivos nuevos de Machine Learning (M9)</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Descarga directa de la estrategia compatible con <span className="font-mono">qnt.backtester.backtest_ml</span> y el script local de ablación con tus columnas reales M1–M5.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => downloadProjectAsset('strategy_quantiacs_ml.py')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-md transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            strategy_quantiacs_ml.py
          </button>
          <button
            type="button"
            onClick={() => downloadProjectAsset('entrenar_ml_causal_real.py')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-md transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            entrenar_ml_causal_real.py
          </button>
          <button
            type="button"
            onClick={() => downloadProjectAsset('build_panel_pit_m1.py')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-md transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            build_panel_pit_m1.py
          </button>
        </div>
      </div>

      {/* Ablation Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">
            Resultados de ablación causal (fricción real 4% × ATR(14)/P)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Velocidad lenta: 21 días (covarianza Ledoit-Wolf + F-test). Velocidad rápida: 5 días (compuertas M7 y defensa causal).
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="text-left font-medium px-5 py-2.5">Estrategia</th>
                <th className="text-right font-medium px-3 py-2.5">Sharpe Neto</th>
                <th className="text-right font-medium px-3 py-2.5">CAGR</th>
                <th className="text-right font-medium px-3 py-2.5">Vol Anual</th>
                <th className="text-right font-medium px-3 py-2.5">Max DD</th>
                <th className="text-right font-medium px-3 py-2.5">Turnover</th>
                <th className="text-right font-medium px-3 py-2.5">Costo (bps)</th>
                <th className="text-right font-medium px-3 py-2.5">Exposición</th>
                <th className="text-right font-medium px-5 py-2.5">Defensas</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {M8_ABLATIONS.map((r) => (
                <tr key={r.strategy} className="hover:bg-slate-50">
                  <td className="px-5 py-2.5">
                    <div className="font-medium text-slate-900">{r.label}</div>
                    <div className="font-mono text-[11px] text-slate-500">{r.strategy}</div>
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-teal-700">
                    {r.sharpeNet.toFixed(4)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-emerald-700">
                    {(r.cagr * 100).toFixed(2)}%
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">
                    {(r.volAnnual * 100).toFixed(2)}%
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-rose-700">
                    {(r.maxDd * 100).toFixed(2)}%
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">
                    {r.turnoverAnnual.toFixed(2)}×
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">
                    {r.costAnnualBps.toFixed(2)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">
                    {(r.avgExposure * 100).toFixed(1)}%
                  </td>
                  <td className="px-5 py-2.5 text-right font-mono tabular-nums text-slate-700">
                    {r.defensesTriggered}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Chart + Slow Learning Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <h2 className="text-base font-semibold text-slate-900 mb-1">CAGR vs Volatilidad vs Max Drawdown (%)</h2>
          <p className="text-xs text-slate-500 mb-4">
            A2 reduce el Max Drawdown a −15.06% bajando el costo anual de 56.57 bps a 21.47 bps.
          </p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#475569' }} />
                <YAxis unit="%" tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ fontSize: '12px', fontFamily: 'JetBrains Mono, monospace' }} />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar dataKey="cagrPct" name="CAGR %" fill="#16a34a" radius={[3, 3, 0, 0]} />
                <Bar dataKey="volPct" name="Vol %" fill="#0f766e" radius={[3, 3, 0, 0]} />
                <Bar dataKey="maxDdPct" name="|Max DD| %" fill="#dc2626" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">Bucle de aprendizaje lento (A3)</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Actualización EMA (η={M8_META.emaEta}): beta_red {M8_META.betaRedBefore.toFixed(3)} → {M8_META.betaRedAfter.toFixed(3)} (+0.078 Sharpe).
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="text-right font-medium px-3 py-2">τ d²</th>
                  <th className="text-right font-medium px-3 py-2">κ cost</th>
                  <th className="text-right font-medium px-3 py-2">β_red</th>
                  <th className="text-right font-medium px-3 py-2">Sharpe</th>
                  <th className="text-right font-medium px-3 py-2">Costo bps</th>
                  <th className="text-right font-medium px-4 py-2">Δ vs prior</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {M8_LEARNING_GRID.map((row, idx) => (
                  <tr key={idx} className={idx === 0 ? 'bg-teal-50/40' : 'hover:bg-slate-50'}>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700">{row.tauD2Pct.toFixed(2)}</td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700">{row.kappaCost.toFixed(1)}</td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700">{row.betaRed.toFixed(2)}</td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums font-medium text-slate-900">{row.sharpeNet.toFixed(4)}</td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700">{row.costAnnualBps.toFixed(2)}</td>
                    <td
                      className={`px-4 py-2 text-right font-mono tabular-nums font-medium ${
                        row.deltaVsPrior > 0 ? 'text-emerald-700' : row.deltaVsPrior < 0 ? 'text-rose-700' : 'text-slate-500'
                      }`}
                    >
                      {row.deltaVsPrior >= 0 ? '+' : ''}
                      {row.deltaVsPrior.toFixed(4)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Standalone Quantiacs Adapter Code */}
      <div className="bg-slate-900 border border-slate-800 rounded-lg overflow-hidden text-slate-100">
        <div className="px-5 py-3 border-b border-slate-800 flex items-center justify-between gap-3">
          <div>
            <span className="font-mono text-xs font-medium text-slate-200">strategy_quantiacs_m8.py</span>
            <span className="ml-2 text-xs text-slate-400">Adaptador standalone compatible con qnt.backtester</span>
          </div>
          <button
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-100 bg-slate-800 hover:bg-slate-700 rounded transition-colors whitespace-nowrap"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copiado' : 'Copiar código'}
          </button>
        </div>
        <pre className="p-5 overflow-x-auto text-xs font-mono leading-relaxed text-slate-200 max-h-96">
          <code>{QUANTIACS_ADAPTER_SNIPPET}</code>
        </pre>
      </div>
    </div>
  );
};
