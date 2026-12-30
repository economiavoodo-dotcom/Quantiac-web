import React, { useState } from 'react';
import {
  LayoutDashboard,
  Layers,
  Activity,
  GitBranch,
  PieChart,
  SlidersHorizontal,
  BarChart3,
  Menu,
  X,
  Download,
  Cpu,
} from 'lucide-react';
import { M6_M7_POSITIONS, type ActiveCompanyPayload, type ModuleId } from './data/quanticData';
import { downloadCsv } from './lib/quantMath';
import { OverviewView } from './components/OverviewView';
import { FundamentalView } from './components/FundamentalView';
import { StochasticView } from './components/StochasticView';
import { EconometricView } from './components/EconometricView';
import { PortfolioView } from './components/PortfolioView';
import { TechnicalView } from './components/TechnicalView';
import { BacktestView } from './components/BacktestView';
import { MlControlView } from './components/MlControlView';

interface NavItem {
  id: ModuleId;
  label: string;
  tag: string;
  icon: React.FC<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Resumen Pipeline', tag: 'M1–M9', icon: LayoutDashboard },
  { id: 'm1_m2', label: 'Selección y Valoración', tag: 'M1–M2', icon: Layers },
  { id: 'm3_m4', label: 'Markov y Reverse DCF', tag: 'M3–M4', icon: GitBranch },
  { id: 'm5', label: 'Filtro Econométrico', tag: 'M5', icon: Activity },
  { id: 'm6', label: 'Portafolio y Pesos', tag: 'M6', icon: PieChart },
  { id: 'm7', label: 'Técnico y Costos', tag: 'M7', icon: SlidersHorizontal },
  { id: 'm8', label: 'Backtest Quantiacs', tag: 'M8', icon: BarChart3 },
  { id: 'm9_ml', label: 'Centro ML', tag: 'M9', icon: Cpu },
];

export default function App() {
  const [activeModule, setActiveModule] = useState<ModuleId>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeCompany, setActiveCompany] = useState<ActiveCompanyPayload | null>(null);

  const currentNav = NAV_ITEMS.find((n) => n.id === activeModule) ?? NAV_ITEMS[0];

  const handleExportWeights = () => {
    downloadCsv(
      'quantic_m6_weights.csv',
      ['ticker', 'gics_sector', 'weight', 'rc_pct'],
      M6_M7_POSITIONS.map((p) => [
        p.ticker,
        p.sector,
        p.targetWeight.toFixed(6),
        p.rcPct.toFixed(6),
      ]),
    );
  };

  const openModuleWithCompany = (id: ModuleId, company: ActiveCompanyPayload) => {
    setActiveCompany(company);
    setActiveModule(id);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const renderContent = () => {
    switch (activeModule) {
      case 'overview':
        return <OverviewView onSelectModule={setActiveModule} />;
      case 'm1_m2':
        return (
          <FundamentalView
            activeCompany={activeCompany}
            onSendToStochastic={(payload) => openModuleWithCompany('m3_m4', payload)}
            onSendToEconometric={(payload) => openModuleWithCompany('m5', payload)}
          />
        );
      case 'm3_m4':
        return (
          <StochasticView
            activeCompany={activeCompany}
            onSelectCompany={setActiveCompany}
            onSendToEconometric={(payload) => openModuleWithCompany('m5', payload)}
            onSendToTechnical={(payload) => openModuleWithCompany('m7', payload)}
          />
        );
      case 'm5':
        return (
          <EconometricView
            activeCompany={activeCompany}
            onSelectCompany={setActiveCompany}
            onSendToStochastic={(payload) => openModuleWithCompany('m3_m4', payload)}
            onSendToTechnical={(payload) => openModuleWithCompany('m7', payload)}
          />
        );
      case 'm6':
        return <PortfolioView />;
      case 'm7':
        return (
          <TechnicalView
            activeCompany={activeCompany}
            onSendToEconometric={(payload) => openModuleWithCompany('m5', payload)}
            onSendToStochastic={(payload) => openModuleWithCompany('m3_m4', payload)}
          />
        );
      case 'm8':
        return <BacktestView />;
      case 'm9_ml':
        return <MlControlView />;
    }
  };

  const selectAndClose = (id: ModuleId) => {
    setActiveModule(id);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white border-r border-slate-200 z-20">
        <div className="h-16 px-6 flex items-center border-b border-slate-200">
          <button
            onClick={() => selectAndClose('overview')}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap"
          >
            Quantic
          </button>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1 overflow-y-auto" aria-label="Módulos Quantic">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeModule === item.id;
            return (
              <button
                key={item.id}
                onClick={() => selectAndClose(item.id)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-md text-sm font-medium transition-colors ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                <span
                  className={`font-mono text-[11px] shrink-0 ${
                    active ? 'text-slate-300' : 'text-slate-400'
                  }`}
                >
                  {item.tag}
                </span>
              </button>
            );
          })}
        </nav>

        <div className="px-6 py-4 border-t border-slate-200 text-xs text-slate-500 space-y-1.5">
          <div className="font-medium text-slate-700">Origen del snapshot</div>
          <div>M1–M8 notebooks · Corte 2026-12-18</div>
          <div>M9 v1.4 · Base NDX 20a (Sharpe 1.054)</div>
          {activeCompany && (
            <div className="pt-2 mt-2 border-t border-slate-100 flex items-center justify-between">
              <span className="text-slate-500">Activo en estudio</span>
              <span className="font-mono font-semibold text-teal-700">{activeCompany.ticker}</span>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[82vw] bg-white h-full flex flex-col border-r border-slate-200 z-50">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
              <span className="text-lg font-bold tracking-tight text-slate-900">Quantic</span>
              <button
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 rounded-md text-slate-600 hover:bg-slate-100"
                aria-label="Cerrar menú"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeModule === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => selectAndClose(item.id)}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-3 rounded-md text-sm font-medium ${
                      active
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </span>
                    <span className={`font-mono text-[11px] ${active ? 'text-slate-300' : 'text-slate-400'}`}>
                      {item.tag}
                    </span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="sticky top-0 z-10 h-16 bg-white/95 backdrop-blur border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-md text-slate-600 hover:bg-slate-100"
              aria-label="Abrir navegación"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm text-slate-500 truncate whitespace-nowrap">
              <span>Quantic</span>
              <span className="mx-2 text-slate-300">/</span>
              <span className="font-medium text-slate-900">{currentNav.label}</span>
            </div>
          </div>

          <button
            onClick={handleExportWeights}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Exportar pesos
          </button>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto">
          {renderContent()}
        </main>
      </div>
    </div>
  );
}
