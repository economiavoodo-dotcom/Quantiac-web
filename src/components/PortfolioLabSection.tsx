import React, { useMemo, useState } from 'react';
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
  Legend,
} from 'recharts';
import { Check, Copy, Download, RotateCcw, Upload } from 'lucide-react';
import { downloadCsv } from '../lib/quantMath';
import { triggerTextDownload } from '../lib/downloadAssets';
import {
  buildDefaultM6ReturnsMatrix,
  evaluatePortfolioLab,
  generateQuantiacsSnippet,
  generateWorldQuantBrainSnippet,
  parseWideReturnsCsv,
  type AllocMethodId,
  type CovEstimatorId,
  type ExportPlatformId,
  type ReturnsMatrix,
} from '../lib/portfolioLabMath';

interface PortfolioLabSectionProps {
  mode: 'lab' | 'export';
}

const COV_OPTIONS: Array<{ id: CovEstimatorId; label: string; hint: string }> = [
  { id: 'ledoit_wolf', label: 'Ledoit–Wolf', hint: 'Shrinkage a correlación constante (base M6).' },
  { id: 'rmt', label: 'RMT (Marčenko–Pastur)', hint: 'Recorta autovalores de ruido por debajo de λ+.' },
  { id: 'tyler', label: 'Tyler M-Estimador', hint: 'Robusto frente a colas pesadas y días extremos.' },
  { id: 'sample', label: 'Muestral', hint: 'Sin regularización (útil solo como contraste).' },
];

const PLATFORM_OPTIONS: Array<{ id: ExportPlatformId; label: string; subtitle: string }> = [
  {
    id: 'quantiacs',
    label: 'Quantiacs',
    subtitle: 'Script Python compatible con qnt.backtester usando el modo y covarianza elegidos.',
  },
  {
    id: 'worldquant_brain',
    label: 'WorldQuant BRAIN',
    subtitle: 'Expresión cross-sectional sugerida (delay=1) + referencia de pesos para combo de alphas.',
  },
  {
    id: 'csv_generic',
    label: 'CSV estándar',
    subtitle: 'Tabla de pesos, contribución al riesgo (RC% / MRC%) y diagnóstico para cualquier bróker o notebook.',
  },
];

export const PortfolioLabSection: React.FC<PortfolioLabSectionProps> = ({ mode }) => {
  const defaultMatrix = useMemo(() => buildDefaultM6ReturnsMatrix(), []);
  const [matrix, setMatrix] = useState<ReturnsMatrix>(defaultMatrix);
  const [csvError, setCsvError] = useState('');

  const [covEstimator, setCovEstimator] = useState<CovEstimatorId>('rmt');
  const [selectedMethodId, setSelectedMethodId] = useState<AllocMethodId>('hrp');
  const [maxWeightCapPct, setMaxWeightCapPct] = useState(15);
  const [cashReservePct, setCashReservePct] = useState(3.4);
  const [riskAversion, setRiskAversion] = useState(3.0);
  const [stressCorr, setStressCorr] = useState(0.85);

  const [exportPlatform, setExportPlatform] = useState<ExportPlatformId>('quantiacs');
  const [copied, setCopied] = useState(false);

  const evaluation = useMemo(
    () =>
      evaluatePortfolioLab(
        matrix,
        covEstimator,
        maxWeightCapPct / 100,
        cashReservePct / 100,
        riskAversion,
        stressCorr,
      ),
    [matrix, covEstimator, maxWeightCapPct, cashReservePct, riskAversion, stressCorr],
  );

  const activeMethod = useMemo(
    () => evaluation.methods.find((m) => m.id === selectedMethodId) ?? evaluation.methods[0],
    [evaluation, selectedMethodId],
  );

  const baselineMethod = evaluation.methods[0];

  const weightComparisonData = useMemo(
    () =>
      matrix.tickers.map((ticker, i) => ({
        ticker,
        activoPct: Number(((activeMethod.weights[i] ?? 0) * 100).toFixed(2)),
        michaudPct: Number(((baselineMethod.weights[i] ?? 0) * 100).toFixed(2)),
        rcPct: Number(((activeMethod.rcPct[i] ?? 0) * 100).toFixed(2)),
      })),
    [matrix.tickers, activeMethod, baselineMethod],
  );

  const condDeltaPct =
    evaluation.condSample > 0
      ? ((evaluation.condCleaned - evaluation.condSample) / evaluation.condSample) * 100
      : 0;

  const handleUploadReturns = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCsvError('');
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = parseWideReturnsCsv(String(reader.result ?? ''), file.name);
      if (!parsed) {
        setCsvError(
          'Formato no reconocido. Usa un CSV ancho con columna date y al menos 3 tickers (mín. 30 filas).',
        );
        return;
      }
      setMatrix(parsed);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const exportCode = useMemo(() => {
    if (exportPlatform === 'quantiacs') {
      return generateQuantiacsSnippet(
        activeMethod,
        matrix.tickers,
        covEstimator,
        cashReservePct / 100,
      );
    }
    if (exportPlatform === 'worldquant_brain') {
      return generateWorldQuantBrainSnippet(activeMethod, matrix.tickers, covEstimator);
    }
    const header = 'ticker,sector,weight,rc_pct,mrc_annual_pct';
    const lines = matrix.tickers.map((t, i) =>
      [
        t,
        matrix.sectors[i] ?? 'N/A',
        (activeMethod.weights[i] ?? 0).toFixed(6),
        (activeMethod.rcPct[i] ?? 0).toFixed(6),
        (activeMethod.mrcAnnualPct[i] ?? 0).toFixed(4),
      ].join(','),
    );
    return [header, ...lines].join('\n');
  }, [exportPlatform, activeMethod, matrix, covEstimator, cashReservePct]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(exportCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = exportCode;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    }
  };

  const handleDownloadExport = () => {
    if (exportPlatform === 'csv_generic') {
      downloadCsv(
        `quantic_${activeMethod.id}_${covEstimator}.csv`,
        ['ticker', 'sector', 'weight', 'rc_pct', 'mrc_annual_pct', 'method', 'cov_estimator'],
        matrix.tickers.map((t, i) => [
          t,
          matrix.sectors[i] ?? 'N/A',
          (activeMethod.weights[i] ?? 0).toFixed(6),
          (activeMethod.rcPct[i] ?? 0).toFixed(6),
          (activeMethod.mrcAnnualPct[i] ?? 0).toFixed(4),
          activeMethod.id,
          covEstimator,
        ]),
      );
      return;
    }
    const fname =
      exportPlatform === 'quantiacs'
        ? `quantic_${activeMethod.id}_quantiacs.py`
        : `quantic_${activeMethod.id}_worldquant_brain.txt`;
    triggerTextDownload(
      fname,
      exportCode,
      exportPlatform === 'quantiacs' ? 'text/x-python;charset=utf-8' : 'text/plain;charset=utf-8',
    );
  };

  if (mode === 'export') {
    const activePlat = PLATFORM_OPTIONS.find((p) => p.id === exportPlatform) ?? PLATFORM_OPTIONS[0];
    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Salida multi-plataforma</h2>
              <p className="text-xs text-slate-500 mt-0.5">{activePlat.subtitle}</p>
            </div>
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {PLATFORM_OPTIONS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setExportPlatform(p.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                    exportPlatform === p.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <span className="text-xs font-medium text-slate-600 block mb-1.5">Método de asignación</span>
              <div className="flex flex-wrap gap-1.5">
                {evaluation.methods.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSelectedMethodId(m.id)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md border whitespace-nowrap transition-colors ${
                      selectedMethodId === m.id
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {m.shortLabel}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <span className="text-xs font-medium text-slate-600 block mb-1.5">Estimador de covarianza</span>
              <div className="flex flex-wrap gap-1.5">
                {COV_OPTIONS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setCovEstimator(c.id)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md border whitespace-nowrap transition-colors ${
                      covEstimator === c.id
                        ? 'bg-teal-700 text-white border-teal-700'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 text-xs text-slate-600">
            <div className="font-mono tabular-nums">
              ENB {activeMethod.enb.toFixed(2)} · Vol {activeMethod.volAnnualPct.toFixed(2)}% · CVaR95{' '}
              {activeMethod.cvar95DailyPct.toFixed(2)}% · CDaR95 {activeMethod.cdar95Pct.toFixed(2)}% · Rot. L1{' '}
              {activeMethod.turnoverL1Pct.toFixed(1)}%
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-teal-700" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copiado' : 'Copiar'}
              </button>
              <button
                type="button"
                onClick={handleDownloadExport}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-md transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Descargar
              </button>
            </div>
          </div>

          <pre className="bg-slate-900 text-slate-100 rounded-md p-4 text-xs font-mono overflow-x-auto leading-relaxed max-h-96">
            {exportCode}
          </pre>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Data Source & Controls Panel */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="text-xs text-slate-600">
            <span className="font-medium text-slate-900">Datos activos: </span>
            <span>{matrix.sourceLabel}</span>
            {matrix.isIllustrative && (
              <span className="text-slate-500"> · Sube tu CSV de precios o retornos para cálculo real</span>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {!matrix.isIllustrative && (
              <button
                type="button"
                onClick={() => {
                  setMatrix(defaultMatrix);
                  setCsvError('');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Usar panel M6
              </button>
            )}
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md cursor-pointer whitespace-nowrap">
              <Upload className="w-3.5 h-3.5" />
              Cargar CSV retornos
              <input
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={handleUploadReturns}
              />
            </label>
          </div>
        </div>

        {csvError && (
          <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
            {csvError}
          </p>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div>
            <span className="text-xs font-medium text-slate-700 block mb-1.5">Limpieza de covarianza (Σ)</span>
            <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-lg">
              {COV_OPTIONS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCovEstimator(c.id)}
                  className={`flex-1 min-w-[100px] px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                    covEstimator === c.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-slate-500 mt-1.5">
              {COV_OPTIONS.find((c) => c.id === covEstimator)?.hint}
            </p>
          </div>

          <div>
            <span className="text-xs font-medium text-slate-700 block mb-1.5">Optimizador de pesos activo</span>
            <div className="flex flex-wrap gap-1.5">
              {evaluation.methods.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSelectedMethodId(m.id)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md border whitespace-nowrap transition-colors ${
                    selectedMethodId === m.id
                      ? 'bg-teal-700 text-white border-teal-700'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {m.shortLabel}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-slate-500 mt-1.5">{activeMethod.description}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-3 border-t border-slate-100">
          <label className="block">
            <div className="flex justify-between text-xs mb-1">
              <span className="text-slate-600">Tope por activo</span>
              <span className="font-mono tabular-nums font-medium text-slate-900">
                {maxWeightCapPct.toFixed(1)}%
              </span>
            </div>
            <input
              type="range"
              min={8}
              max={25}
              step={0.5}
              value={maxWeightCapPct}
              onChange={(e) => setMaxWeightCapPct(Number(e.target.value))}
              className="w-full accent-teal-700 cursor-pointer"
            />
          </label>
          <label className="block">
            <div className="flex justify-between text-xs mb-1">
              <span className="text-slate-600">Reserva de caja</span>
              <span className="font-mono tabular-nums font-medium text-slate-900">
                {cashReservePct.toFixed(1)}%
              </span>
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
          <label className="block">
            <div className="flex justify-between text-xs mb-1">
              <span className="text-slate-600">Aversión riesgo (γ)</span>
              <span className="font-mono tabular-nums font-medium text-slate-900">
                {riskAversion.toFixed(1)}
              </span>
            </div>
            <input
              type="range"
              min={1.0}
              max={6.0}
              step={0.5}
              value={riskAversion}
              onChange={(e) => setRiskAversion(Number(e.target.value))}
              className="w-full accent-teal-700 cursor-pointer"
            />
          </label>
          <label className="block">
            <div className="flex justify-between text-xs mb-1">
              <span className="text-slate-600">Correlación estrés</span>
              <span className="font-mono tabular-nums font-medium text-slate-900">
                {stressCorr.toFixed(2)}
              </span>
            </div>
            <input
              type="range"
              min={0.5}
              max={0.95}
              step={0.05}
              value={stressCorr}
              onChange={(e) => setStressCorr(Number(e.target.value))}
              className="w-full accent-teal-700 cursor-pointer"
            />
          </label>
        </div>
      </div>

      {/* 4-column Pre-Delivery KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <span className="text-xs text-slate-500">Apuestas efectivas (ENB)</span>
          <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900">
            {activeMethod.enb.toFixed(2)}
          </div>
          <span className="text-xs text-slate-500">
            sobre {matrix.tickers.length} activos · HHI {(activeMethod.hhiConcentration * 100).toFixed(1)}%
          </span>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <span className="text-xs text-slate-500">Volatilidad anual / Estrés</span>
          <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900">
            {activeMethod.volAnnualPct.toFixed(2)}%
          </div>
          <span className="text-xs text-slate-500">
            Estrés (ρ={stressCorr.toFixed(2)}): {activeMethod.stressVolAnnualPct.toFixed(2)}%
          </span>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <span className="text-xs text-slate-500">CVaR 95% (1d) · CDaR 95%</span>
          <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900">
            {activeMethod.cvar95DailyPct.toFixed(2)}%
          </div>
          <span className="text-xs text-slate-500">
            CDaR 95%: {activeMethod.cdar95Pct.toFixed(2)}%
          </span>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <span className="text-xs text-slate-500">Condición de Σ (estabilidad)</span>
          <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900">
            {evaluation.condCleaned.toFixed(1)}
          </div>
          <span className="text-xs text-slate-500">
            Muestral {evaluation.condSample.toFixed(1)} ({condDeltaPct >= 0 ? '+' : ''}
            {condDeltaPct.toFixed(0)}%)
          </span>
        </div>
      </div>

      {/* Charts: Weights vs Michaud + Eigenvalue Spectrum */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <div className="lg:col-span-3 bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {activeMethod.shortLabel} vs Michaud M6 (%)
              </h2>
              <p className="text-xs text-slate-500">
                Comparación de pesos por activo antes de la entrega.
              </p>
            </div>
            <span className="font-mono text-xs text-slate-500 tabular-nums">
              Rotación L1: {activeMethod.turnoverL1Pct.toFixed(1)}%
            </span>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weightComparisonData} margin={{ top: 8, right: 8, left: -12, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="ticker" tick={{ fontSize: 10, fill: '#475569' }} />
                <YAxis tick={{ fontSize: 11, fill: '#475569' }} unit="%" axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ fontSize: '12px', fontFamily: 'JetBrains Mono, monospace' }} />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar dataKey="activoPct" name={activeMethod.shortLabel} fill="#0f766e" radius={[3, 3, 0, 0]} />
                <Bar dataKey="michaudPct" name="Michaud M6" fill="#cbd5e1" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-lg p-5">
          <div className="mb-4">
            <h2 className="text-base font-semibold text-slate-900">Espectro de correlación (RMT)</h2>
            <p className="text-xs text-slate-500">
              Autovalores muestrales vs limpios. Límite ruido λ+ = {evaluation.mpUpper.toFixed(2)}.
            </p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={evaluation.eigenSpectrum} margin={{ top: 8, right: 12, left: -16, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="index" tick={{ fontSize: 10, fill: '#475569' }} />
                <YAxis tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ fontSize: '12px', fontFamily: 'JetBrains Mono, monospace' }} />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <ReferenceLine y={evaluation.mpUpper} stroke="#d97706" strokeDasharray="4 4" />
                <Line type="monotone" dataKey="sample" name="Muestral" stroke="#94a3b8" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="cleaned" name="Limpia" stroke="#0f766e" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Method-by-Method Comparison Matrix */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">Comparativa de optimizadores</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Haz clic en cualquier fila para inspeccionar sus pesos y contribución al riesgo.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="text-left font-medium px-5 py-2.5">Método</th>
                <th className="text-right font-medium px-3 py-2.5">E[R] %</th>
                <th className="text-right font-medium px-3 py-2.5">Vol %</th>
                <th className="text-right font-medium px-3 py-2.5">Estrés %</th>
                <th className="text-right font-medium px-3 py-2.5">CVaR95 %</th>
                <th className="text-right font-medium px-3 py-2.5">CDaR95 %</th>
                <th className="text-right font-medium px-3 py-2.5">ENB</th>
                <th className="text-right font-medium px-3 py-2.5">Máx w %</th>
                <th className="text-right font-medium px-5 py-2.5">Rot. L1 %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {evaluation.methods.map((m) => {
                const isSelected = m.id === selectedMethodId;
                return (
                  <tr
                    key={m.id}
                    onClick={() => setSelectedMethodId(m.id)}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-teal-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="px-5 py-2.5 font-medium text-slate-900 whitespace-nowrap">
                      {m.label}
                      {isSelected && <span className="ml-2 text-[11px] font-medium text-teal-700">Activo</span>}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">
                      {m.expectedRetAnnualPct.toFixed(2)}%
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-900">
                      {m.volAnnualPct.toFixed(2)}%
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">
                      {m.stressVolAnnualPct.toFixed(2)}%
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">
                      {m.cvar95DailyPct.toFixed(2)}%
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">
                      {m.cdar95Pct.toFixed(2)}%
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-teal-700">
                      {m.enb.toFixed(2)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">
                      {m.maxWeightPct.toFixed(1)}%
                    </td>
                    <td className="px-5 py-2.5 text-right font-mono tabular-nums text-slate-500">
                      {m.turnoverL1Pct.toFixed(1)}%
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Asset-Level Pre-Delivery Audit Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">
            Auditoría por activo — {activeMethod.shortLabel}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Contribución marginal (MRC anual) y relativa (RC%) al riesgo total.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="text-left font-medium px-5 py-2.5">Ticker</th>
                <th className="text-left font-medium px-4 py-2.5">Sector</th>
                <th className="text-right font-medium px-4 py-2.5">Peso activo</th>
                <th className="text-right font-medium px-4 py-2.5">Δ vs Michaud</th>
                <th className="text-right font-medium px-4 py-2.5">RC %</th>
                <th className="text-right font-medium px-5 py-2.5">MRC anual %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {matrix.tickers.map((ticker, i) => {
                const w = (activeMethod.weights[i] ?? 0) * 100;
                const wRef = (baselineMethod.weights[i] ?? 0) * 100;
                const diff = w - wRef;
                return (
                  <tr key={ticker} className="hover:bg-slate-50">
                    <td className="px-5 py-2 font-mono font-semibold text-slate-900">{ticker}</td>
                    <td className="px-4 py-2 text-slate-600">{matrix.sectors[i]}</td>
                    <td className="px-4 py-2 text-right font-mono tabular-nums font-medium text-teal-700">
                      {w.toFixed(2)}%
                    </td>
                    <td className="px-4 py-2 text-right font-mono tabular-nums text-slate-600">
                      {diff >= 0 ? '+' : ''}
                      {diff.toFixed(2)}%
                    </td>
                    <td className="px-4 py-2 text-right font-mono tabular-nums text-slate-700">
                      {((activeMethod.rcPct[i] ?? 0) * 100).toFixed(2)}%
                    </td>
                    <td className="px-5 py-2 text-right font-mono tabular-nums text-slate-600">
                      {(activeMethod.mrcAnnualPct[i] ?? 0).toFixed(2)}%
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
