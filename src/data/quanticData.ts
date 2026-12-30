export type ModuleId =
  | 'overview'
  | 'm1_m2'
  | 'm3_m4'
  | 'm5'
  | 'm6'
  | 'm7'
  | 'm8'
  | 'm9_ml';

export interface PipelineStage {
  id: string;
  code: string;
  moduleId: ModuleId;
  title: string;
  version: string;
  subtitle: string;
  inputCount: string;
  outputCount: string;
  keyMetricLabel: string;
  keyMetricValue: string;
  sourceFile: string;
}

export const PIPELINE_STAGES: PipelineStage[] = [
  {
    id: 'm1',
    code: 'M1',
    moduleId: 'm1_m2',
    title: 'Selección y Preparación',
    version: 'v1.3.0',
    subtitle: 'Reconstrucción SEC, liquidez ADV60 y saneamiento trazable de watchlist.',
    inputCount: 'Watchlist 42',
    outputCount: '214 empresas',
    keyMetricLabel: 'Confianza alta',
    keyMetricValue: '199 / 214',
    sourceFile: 'Modulo 1_Seleccion_y_Preparacion_v1_3_watchlist.ipynb',
  },
  {
    id: 'm2',
    code: 'M2',
    moduleId: 'm1_m2',
    title: 'Valoración Fundamental',
    version: 'v6.1.0',
    subtitle: 'Enrutamiento por 12 arquetipos industriales y ROIC orgánico ex-Goodwill.',
    inputCount: '214 empresas',
    outputCount: '61 subvaloradas',
    keyMetricLabel: 'Modelos distintos',
    keyMetricValue: '16 modelos',
    sourceFile: 'Modulo_2_Valoracion_Fundamental_v6_0.ipynb',
  },
  {
    id: 'm3',
    code: 'M3',
    moduleId: 'm3_m4',
    title: 'Puentes de Markov',
    version: 'v1.0.0',
    subtitle: 'HMM 3 regímenes, convergencia dinámica a V(m) y riesgo de barrera.',
    inputCount: '214 empresas',
    outputCount: '214 trayectorias',
    keyMetricLabel: 'Error P_stop',
    keyMetricValue: '0.00315',
    sourceFile: 'Modulo_3_Puentes_Markov_v1_0.ipynb',
  },
  {
    id: 'm4',
    code: 'M4',
    moduleId: 'm3_m4',
    title: 'Reverse DCF Probabilístico',
    version: 'v1.0.0',
    subtitle: 'Inversión EV/FCFF (185) y Equity/RI (29) vía Brent y ABC 6 drivers.',
    inputCount: '214 empresas',
    outputCount: '214 invertidas',
    keyMetricLabel: 'Rama EV/FCFF',
    keyMetricValue: '185 / 214',
    sourceFile: 'Modulo_4_Reverse_DCF_v1_0.ipynb',
  },
  {
    id: 'm5',
    code: 'M5',
    moduleId: 'm5',
    title: 'Filtro Econométrico No Lineal',
    version: 'v1.0.0',
    subtitle: 'Runs Test, Hamilton MS-AR, asAR/SETAR, GIRF, HDR y colas EVT/GPD.',
    inputCount: '214 empresas',
    outputCount: '28 candidatas',
    keyMetricLabel: 'Ventana OHLC',
    keyMetricValue: '900 sesiones',
    sourceFile: 'Modulo_5_Filtro_Econometrico_NoLineal_v1_0.ipynb',
  },
  {
    id: 'm6',
    code: 'M6',
    moduleId: 'm6',
    title: 'Constructor de Portafolio',
    version: 'v1.0.0',
    subtitle: 'Gupta–Varga–Bodnar, Ledoit-Wolf y frontera remuestreada Michaud REF.',
    inputCount: '28 candidatas',
    outputCount: '15 activas + caja',
    keyMetricLabel: 'Vol anualizada',
    keyMetricValue: '12.42%',
    sourceFile: 'Modulo_6_Constructor_Portafolio_v1_0.ipynb',
  },
  {
    id: 'm7',
    code: 'M7',
    moduleId: 'm7',
    title: 'Técnico Adaptativo y Costos',
    version: 'v1.0.0',
    subtitle: 'Ortogonalidad estricta, EMA/ATR/RSI asimétrico y compuerta 4% × ATR(14).',
    inputCount: '15 activas',
    outputCount: '0 ejecutables*',
    keyMetricLabel: 'Acción global',
    keyMetricValue: 'CONGELAR_COSTO',
    sourceFile: 'Modulo_7_Tecnico_Adaptativo_Rebalanceo_v1_0.ipynb',
  },
  {
    id: 'm8',
    code: 'M8',
    moduleId: 'm8',
    title: 'Adaptador Quantiacs y Backtest',
    version: 'v1.0.0',
    subtitle: 'Backtest causal en 2 velocidades (1,260 sesiones OOS) y bucle de aprendizaje.',
    inputCount: '28 universo M6',
    outputCount: 'strategy_quantiacs_m8.py',
    keyMetricLabel: 'Sharpe A1 / A3',
    keyMetricValue: '1.018 / 0.711',
    sourceFile: 'Modulo_8_Adaptador_Quantiacs_Backtest_Causal_v1_0.ipynb',
  },
];

export interface ArchetypeStat {
  archetype: string;
  label: string;
  count: number;
  medianUpside: number; // decimal
  medianEvEbitda: number;
  medianTvEbitda: number | null;
  vGreaterThanP: number;
}

export const M2_ARCHETYPES: ArchetypeStat[] = [
  {
    archetype: 'ESTANDAR_INDUSTRIAL_CONSUMO',
    label: 'Estándar Industrial / Consumo',
    count: 86,
    medianUpside: -0.10616,
    medianEvEbitda: 18.6,
    medianTvEbitda: 12.99,
    vGreaterThanP: 34,
  },
  {
    archetype: 'COMPOUNDER_ASSET_LIGHT',
    label: 'Compounder Asset-Light',
    count: 30,
    medianUpside: -0.044189,
    medianEvEbitda: 24.2,
    medianTvEbitda: 15.52,
    vGreaterThanP: 15,
  },
  {
    archetype: 'CICLICO_COMMODITY_INTENSIVO',
    label: 'Cíclico / Commodity Intensivo',
    count: 25,
    medianUpside: -0.256008,
    medianEvEbitda: 17.3,
    medianTvEbitda: 11.86,
    vGreaterThanP: 6,
  },
  {
    archetype: 'DISTRIBUIDOR_RETAIL_BAJO_MARGEN',
    label: 'Distribuidor / Retail Bajo Margen',
    count: 23,
    medianUpside: -0.122048,
    medianEvEbitda: 18.9,
    medianTvEbitda: 12.39,
    vGreaterThanP: 10,
  },
  {
    archetype: 'UTILIDAD_INFRA_REGULADA',
    label: 'Utilidad / Infraestructura Regulada',
    count: 12,
    medianUpside: -0.466625,
    medianEvEbitda: 16.7,
    medianTvEbitda: 12.54,
    vGreaterThanP: 2,
  },
  {
    archetype: 'DATOS_RATINGS_PAGOS_FINTECH',
    label: 'Datos / Ratings / Pagos Fintech',
    count: 10,
    medianUpside: -0.228037,
    medianEvEbitda: 14.1,
    medianTvEbitda: null,
    vGreaterThanP: 2,
  },
  {
    archetype: 'TURNAROUND_EN_PERDIDAS',
    label: 'Turnaround en Pérdidas',
    count: 6,
    medianUpside: -0.885823,
    medianEvEbitda: 23.0,
    medianTvEbitda: 9.46,
    vGreaterThanP: 0,
  },
  {
    archetype: 'ASEGURADORA_MANAGED_CARE',
    label: 'Aseguradora / Managed Care',
    count: 5,
    medianUpside: 0.203871,
    medianEvEbitda: 13.1,
    medianTvEbitda: null,
    vGreaterThanP: 4,
  },
  {
    archetype: 'BANCO_PRESTAMISTA',
    label: 'Banco / Prestamista',
    count: 5,
    medianUpside: -0.068445,
    medianEvEbitda: 7.6,
    medianTvEbitda: null,
    vGreaterThanP: 2,
  },
  {
    archetype: 'BROKER_BANCA_INV',
    label: 'Bróker / Banca de Inversión',
    count: 5,
    medianUpside: -0.365705,
    medianEvEbitda: 18.7,
    medianTvEbitda: null,
    vGreaterThanP: 0,
  },
  {
    archetype: 'GESTOR_ALTERNATIVO',
    label: 'Gestor Alternativo',
    count: 4,
    medianUpside: -0.202934,
    medianEvEbitda: 12.6,
    medianTvEbitda: null,
    vGreaterThanP: 1,
  },
  {
    archetype: 'BOLSA_INFRAESTRUCTURA_FIN',
    label: 'Bolsa / Infraestructura Financiera',
    count: 3,
    medianUpside: 0.086763,
    medianEvEbitda: 24.0,
    medianTvEbitda: 19.56,
    vGreaterThanP: 3,
  },
];

export interface ModelCount {
  model: string;
  count: number;
}

export const M2_MODEL_COUNTS: ModelCount[] = [
  { model: 'DCF_FCFF_3STAGE_ORGANICO', count: 82 },
  { model: 'DCF_FCFF_COMPOUNDER_12Y', count: 30 },
  { model: 'DCF_CICLO_NORMALIZADO', count: 24 },
  { model: 'DCF_FCFF_ROTACION', count: 23 },
  { model: 'DCF_INFRA_Y_DDM_REGULADA', count: 11 },
  { model: 'DCF_FCFE_3STAGE', count: 9 },
  { model: 'DCF_ESCENARIOS_TURNAROUND', count: 6 },
  { model: 'BROKER_INTEGRADO_RI_DDM_PB_PE', count: 5 },
  { model: 'EV/VENTAS_RESPALDO', count: 5 },
  { model: 'BANCO_INTEGRADO_RI_DDM_PB_PE', count: 5 },
  { model: 'PE_Y_FCFE_GESTOR_ALT', count: 4 },
  { model: 'DDM_Y_PE_ASEGURADORA', count: 4 },
  { model: 'DCF_FCFF_INFRAESTRUCTURA', count: 3 },
  { model: 'PE_NORM_FINTECH_VOLATIL', count: 1 },
  { model: 'SOTP_CARTERA_Y_OPERACIONES', count: 1 },
  { model: 'DCF_INFRA_REGULADA', count: 1 },
];

export const M2_CLASSIFICATION = [
  { label: 'Sobrevalorada', count: 111, color: '#dc2626' },
  { label: 'Subvalorada', count: 61, color: '#16a34a' },
  { label: 'Razonable', count: 42, color: '#d97706' },
];

export interface RoicRepair {
  ticker: string;
  roicRaw: number;
  roicAdjusted: number;
  source: string;
}

export const M1_ROIC_REPAIRS: RoicRepair[] = [
  { ticker: 'COST', roicRaw: 0.224158, roicAdjusted: 0.224158, source: 'ROIC_CAPITAL_OPERATIVO' },
  { ticker: 'LRCX', roicRaw: 0.496961, roicAdjusted: 0.496961, source: 'ROIC_CAPITAL_OPERATIVO' },
  { ticker: 'NVDA', roicRaw: 0.25, roicAdjusted: 0.25, source: 'ROIC_ASSET_LIGHT_ACOTADO' },
  { ticker: 'FTNT', roicRaw: 0.188075, roicAdjusted: 0.188075, source: 'ROIC_MEDIANA_SECTOR' },
  { ticker: 'HUM', roicRaw: 0.0759, roicAdjusted: 0.0759, source: 'ROIC_CAPITAL_OPERATIVO' },
  { ticker: 'SBUX', roicRaw: 0.290264, roicAdjusted: 0.290264, source: 'ROIC_CAPITAL_OPERATIVO' },
  { ticker: 'MCK', roicRaw: 0.25, roicAdjusted: 0.153668, source: 'ROIC_MEDIANA_SECTOR' },
  { ticker: 'BBY', roicRaw: 0.283486, roicAdjusted: 0.283486, source: 'ROIC_MEDIANA_SECTOR' },
  { ticker: 'COR', roicRaw: 0.153668, roicAdjusted: 0.153668, source: 'ROIC_MEDIANA_SECTOR' },
  { ticker: 'CAH', roicRaw: 0.25, roicAdjusted: 0.153668, source: 'ROIC_MEDIANA_SECTOR' },
  { ticker: 'LYV', roicRaw: 0.113588, roicAdjusted: 0.113588, source: 'ROIC_CAPITAL_OPERATIVO' },
];

export const M1_WATCHLIST_AUDIT = [
  { ticker: 'PANW', model: 'DCF_FCFF', issue: 'ACTUAL: total_debt (SEC Lease: $793M)' },
  { ticker: 'ORCL', model: 'DCF_FCFF', issue: 'ACTUAL: total_debt (DebtCurrent: $7.20B, Lease: $42.49B)' },
  { ticker: 'MNST', model: 'DCF_FCFF', issue: 'ACTUAL: total_debt (LongTermDebt: $199M, Lease: $53.5M)' },
  { ticker: 'LLY', model: 'DCF_FCFF', issue: 'HISTORICO: operating_income, capex' },
  { ticker: 'JPM', model: 'RESIDUAL_INCOME', issue: 'HISTORICO: tier1_ratio' },
  { ticker: 'ETN', model: 'DCF_FCFF', issue: 'HISTORICO: operating_income' },
  { ticker: 'BRK.B', model: 'INSURANCE_EMBEDDED_VALUE', issue: 'ESPECIALIZADO: primas_emitidas, reservas_tecnicas' },
  { ticker: 'HCA', model: 'DCF_FCFF', issue: 'HISTORICO: operating_income' },
  { ticker: 'MRSH', model: 'INSURANCE_EMBEDDED_VALUE', issue: 'ESPECIALIZADO: primas_emitidas, reservas_tecnicas' },
];

export const M1_SUMMARY = {
  totalCompanies: 214,
  annualRecords: 1284,
  watchlistIncluded: 41,
  watchlistTotal: 42,
  highConfidence: 199,
  mediumConfidence: 15,
  shareRepairs: [
    { ticker: 'APH', shares: 1_277_500_000, source: 'DILUIDAS_SEC_SIN_BASICAS' },
    { ticker: 'HON', shares: 642_800_000, source: 'DILUIDAS_SEC_SIN_BASICAS' },
    { ticker: 'MNST', shares: 984_451_000, source: 'DILUIDAS_SEC_SIN_BASICAS' },
  ],
};

export const M2_SUMMARY = {
  version: '6.1.0',
  totalCompanies: 214,
  distinctModels: 16,
  activeArchetypes: 12,
  turnarounds: 6,
  roicExGoodwillAdjusted: 105,
  vGreaterThanP: 79,
  negativesFinal: 0,
  looPE: 28.7,
  looEvEbitda: 19.1,
  looEvEbit: 25.2,
  looEvSales: 4.93,
};

export const M3_CVS_DIAGNOSTIC = {
  ticker: 'CVS',
  company: 'CVS HEALTH Corp',
  exchange: 'NYS:CVS',
  price0: 79.01,
  bear: 132.38,
  vm: 299.15,
  bull: 344.47,
  upsidePct: 278.6,
  classification: 'SUBVALORADA (COMPLETA_CON_REPARACIONES)',
  regime: 'NORMAL',
  regimeProbPct: 82.9,
  stressProbPct: 1.5,
  sigmaEffPct: 34.6,
  muAdjPct: 9.1,
  method: 'HMM_EM_MAXITER',
  mcFreePConvPct: 0.0,
  mcFreePHitPct: 0.0,
  mcFreeExpRetPct: 9.8,
  mcFreeVar95Pct: -40.6,
  mcFreeP50: 82.1,
  staticMaeP50Pct: -1.6,
  staticMaeP10Pct: -7.7,
  staticPStopPct: 0.5,
  staticPStopAnalyticalPct: 0.3,
  dynMaeP50Pct: -1.7,
  dynMaeP10Pct: -7.7,
  dynPStopPct: 0.5,
  deltaDynEstPct: 0.1,
  diagnosis: 'POSIBLE_VALUE_TRAP',
  priorityScore: 54.8,
  rank: 1,
  validationSim: 0.10622,
  validationAnalytical: 0.10937,
  validationAbsErr: 0.00315,
  dateRange: '2022-12-13 → 2026-12-18 (1,008 sesiones)',
};

export const M4_DVA_DIAGNOSTIC = {
  ticker: 'DVA',
  company: 'DAVITA INC.',
  branch: 'EV_FCFF_6DRIVERS',
  price0: 161.34,
  upsideM2Pct: 210.7,
  evMarketB: 21.6,
  mktCapB: 12.2,
  gImpliedBrentPct: -5.9,
  brentStatus: 'OK_BRENT',
  abcAccepted: 2082,
  abcAcceptancePct: 6.9,
  recompErrPct: 3.02,
  zBrecha: -0.46,
  m3CrossStatus: 'POSIBLE_VALUE_TRAP',
  m3PConvPct: 0.2,
  m3PStopDynPct: 2.1,
  m3MaeP10Pct: -10.5,
  verdict: 'SUBVALORADA_REVISAR_EXPECTATIVAS',
  score: 64.2,
  rank: 1,
  routingEvFcff: 185,
  routingEquityRi: 29,
  negativeFcffBase: 10,
};

export const M5_BRKB_DIAGNOSTIC = {
  ticker: 'BRK.B',
  company: 'BERKSHIRE HATHAWAY INC',
  status: 'CANDIDATA_PRINCIPAL_M5',
  runsZ: -1.47,
  runsP: 0.142,
  gamma: 0.052,
  gamma1: 0.065,
  ptStat: 0.54,
  auditOk: false,
  msarState: 'TENDENCIA_LIMPIA',
  xi1Pct: 93.6,
  p11Reg: 0.972,
  durationD1Days: 36.2,
  phi1Pos: 0.117,
  phi1Neg: -0.003,
  sig1Pos: 0.0088,
  sig1Neg: 0.0074,
  robust: true,
  meltup: false,
  girfMtDays: 5,
  hdrModes: 1,
  bimodal: false,
  rhoRecupPct: 24.9,
  esGpdAtr: 3.73,
  esGpdPct: 5.9,
  maxWeightPct: 34.2,
  dateRange: '2023-05-19 → 2026-12-18 (900 sesiones)',
};

export const M6_CANDIDATES = [
  'CVS', 'BSX', 'FICO', 'BRK.B', 'KDP', 'INTU', 'DVA', 'PYPL', 'NFLX', 'ADBE',
  'APH', 'LVS', 'HCA', 'MNST', 'YUM', 'ELV', 'STZ', 'DG', 'SLB', 'GEN', 'MCK',
  'PM', 'LII', 'TPR', 'RMD', 'HBAN', 'CAH', 'HSY',
];

export interface PortfolioPosition {
  ticker: string;
  sector: string;
  targetWeight: number;
  uEff: number;
  wStdRef: number;
  rcPct: number;
  reason: string;
  // M7 attributes
  deltaJ: number;
  bootCi90Lo: number;
  rsi: number;
  gEntry: number;
  extAtr: number;
  phiRsi: number;
  alphaExec: number;
  prdUsd: number;
  dPrdAtr: number;
  rachaAdv: number;
  rachaCrit99: number;
  gatillo: string;
  accionFinal: string;
}

export const M6_M7_POSITIONS: PortfolioPosition[] = [
  {
    ticker: 'BRK.B',
    sector: 'Financieros',
    targetWeight: 0.15,
    uEff: 0.15,
    wStdRef: 0.008989,
    rcPct: 0.111928,
    reason: 'TENDENCIA_ROBUSTA_M5|SUBVALORADA_M2|CANDIDATA_PRINCIPAL_M5',
    deltaJ: 0.9469,
    bootCi90Lo: -1.1637,
    rsi: 56.82,
    gEntry: 0,
    extAtr: 0.998,
    phiRsi: 1.0,
    alphaExec: 0.943,
    prdUsd: 578.25,
    dPrdAtr: -0.23,
    rachaAdv: 0,
    rachaCrit99: 8,
    gatillo: 'PRD_RECUP',
    accionFinal: 'CONGELADO_COSTO',
  },
  {
    ticker: 'YUM',
    sector: 'Consumo discrecional',
    targetWeight: 0.109679,
    uEff: 0.15,
    wStdRef: 0.045195,
    rcPct: 0.117176,
    reason: 'SUBVALORADA_M2|CANDIDATA_SEGUIMIENTO',
    deltaJ: 1.5015,
    bootCi90Lo: -0.5411,
    rsi: 52.98,
    gEntry: 0,
    extAtr: 0.14,
    phiRsi: 1.0,
    alphaExec: 1.0,
    prdUsd: 165.8825,
    dPrdAtr: -0.07,
    rachaAdv: 0,
    rachaCrit99: 8,
    gatillo: 'PRD_RECUP',
    accionFinal: 'CONGELADO_COSTO',
  },
  {
    ticker: 'CAH',
    sector: 'Salud',
    targetWeight: 0.079506,
    uEff: 0.15,
    wStdRef: 0.046056,
    rcPct: 0.083596,
    reason: 'SUBVALORADA_M2|CANDIDATA_SEGUIMIENTO',
    deltaJ: -0.3197,
    bootCi90Lo: -1.2787,
    rsi: 51.1,
    gEntry: 0,
    extAtr: 0.357,
    phiRsi: 1.0,
    alphaExec: 1.0,
    prdUsd: 270.0677,
    dPrdAtr: -0.318,
    rachaAdv: 0,
    rachaCrit99: 7,
    gatillo: 'PRD_RECUP',
    accionFinal: 'CONGELADO_COSTO',
  },
  {
    ticker: 'HSY',
    sector: 'Productos de primera necesidad',
    targetWeight: 0.075443,
    uEff: 0.15,
    wStdRef: 0.044688,
    rcPct: 0.083502,
    reason: 'SUBVALORADA_M2|CANDIDATA_SEGUIMIENTO',
    deltaJ: 1.695,
    bootCi90Lo: -0.584,
    rsi: 40.67,
    gEntry: 0,
    extAtr: 0.434,
    phiRsi: 1.0,
    alphaExec: 1.0,
    prdUsd: 168.7441,
    dPrdAtr: 0.003,
    rachaAdv: 1,
    rachaCrit99: 7,
    gatillo: 'OK',
    accionFinal: 'CONGELADO_COSTO',
  },
  {
    ticker: 'MCK',
    sector: 'Salud',
    targetWeight: 0.071995,
    uEff: 0.15,
    wStdRef: 0.045092,
    rcPct: 0.077829,
    reason: 'SUBVALORADA_M2|CANDIDATA_SEGUIMIENTO',
    deltaJ: 1.3253,
    bootCi90Lo: -0.9953,
    rsi: 51.53,
    gEntry: 0,
    extAtr: 0.39,
    phiRsi: 1.0,
    alphaExec: 0.909,
    prdUsd: 1065.8703,
    dPrdAtr: -0.289,
    rachaAdv: 0,
    rachaCrit99: 8,
    gatillo: 'PRD_RECUP',
    accionFinal: 'CONGELADO_COSTO',
  },
  {
    ticker: 'PM',
    sector: 'Productos de primera necesidad',
    targetWeight: 0.071712,
    uEff: 0.15,
    wStdRef: 0.044534,
    rcPct: 0.076563,
    reason: 'SUBVALORADA_M2|CANDIDATA_SEGUIMIENTO',
    deltaJ: 1.6281,
    bootCi90Lo: -0.8644,
    rsi: 41.93,
    gEntry: 0,
    extAtr: 0.134,
    phiRsi: 1.0,
    alphaExec: 1.0,
    prdUsd: 182.0711,
    dPrdAtr: -0.243,
    rachaAdv: 0,
    rachaCrit99: 7,
    gatillo: 'PRD_RECUP',
    accionFinal: 'CONGELADO_COSTO',
  },
  {
    ticker: 'KDP',
    sector: 'Productos de primera necesidad',
    targetWeight: 0.070588,
    uEff: 0.15,
    wStdRef: 0.047196,
    rcPct: 0.075509,
    reason: 'TENDENCIA_ROBUSTA_M5|SUBVALORADA_M2|CANDIDATA_PRINCIPAL_M5',
    deltaJ: 0.4425,
    bootCi90Lo: -1.3938,
    rsi: 43.71,
    gEntry: 0,
    extAtr: 0.333,
    phiRsi: 1.0,
    alphaExec: 1.0,
    prdUsd: 33.4555,
    dPrdAtr: -0.133,
    rachaAdv: 0,
    rachaCrit99: 7,
    gatillo: 'PRD_RECUP',
    accionFinal: 'CONGELADO_COSTO',
  },
  {
    ticker: 'HBAN',
    sector: 'Financieros',
    targetWeight: 0.064325,
    uEff: 0.15,
    wStdRef: 0.043944,
    rcPct: 0.069504,
    reason: 'SUBVALORADA_M2|CANDIDATA_SEGUIMIENTO',
    deltaJ: 0.2725,
    bootCi90Lo: -0.9205,
    rsi: 35.06,
    gEntry: 0,
    extAtr: 0.323,
    phiRsi: 0.753,
    alphaExec: 0.711,
    prdUsd: 13.2699,
    dPrdAtr: -0.092,
    rachaAdv: 0,
    rachaCrit99: 6,
    gatillo: 'PRD_RECUP',
    accionFinal: 'CONGELADO_COSTO',
  },
  {
    ticker: 'RMD',
    sector: 'Salud',
    targetWeight: 0.054859,
    uEff: 0.15,
    wStdRef: 0.040249,
    rcPct: 0.058449,
    reason: 'SUBVALORADA_M2|CANDIDATA_SEGUIMIENTO',
    deltaJ: 0.5978,
    bootCi90Lo: -0.0467,
    rsi: 53.84,
    gEntry: 1,
    extAtr: 0.356,
    phiRsi: 1.0,
    alphaExec: 1.0,
    prdUsd: 241.6303,
    dPrdAtr: -0.124,
    rachaAdv: 0,
    rachaCrit99: 6,
    gatillo: 'PRD_RECUP',
    accionFinal: 'CONGELADO_COSTO',
  },
  {
    ticker: 'HCA',
    sector: 'Salud',
    targetWeight: 0.045544,
    uEff: 0.15,
    wStdRef: 0.039808,
    rcPct: 0.05066,
    reason: 'SUBVALORADA_M2|CANDIDATA_SEGUIMIENTO',
    deltaJ: 0.5671,
    bootCi90Lo: -0.502,
    rsi: 55.96,
    gEntry: 1,
    extAtr: 0.532,
    phiRsi: 1.0,
    alphaExec: 1.0,
    prdUsd: 492.6487,
    dPrdAtr: -0.166,
    rachaAdv: 0,
    rachaCrit99: 7,
    gatillo: 'PRD_RECUP',
    accionFinal: 'CONGELADO_COSTO',
  },
  {
    ticker: 'STZ',
    sector: 'Productos de primera necesidad',
    targetWeight: 0.041885,
    uEff: 0.15,
    wStdRef: 0.033087,
    rcPct: 0.047328,
    reason: 'SUBVALORADA_M2|CANDIDATA_SEGUIMIENTO',
    deltaJ: 1.3298,
    bootCi90Lo: -0.9113,
    rsi: 41.27,
    gEntry: 0,
    extAtr: 0.464,
    phiRsi: 1.0,
    alphaExec: 1.0,
    prdUsd: 135.9709,
    dPrdAtr: 0.161,
    rachaAdv: 0,
    rachaCrit99: 8,
    gatillo: 'OK',
    accionFinal: 'CONGELADO_COSTO',
  },
  {
    ticker: 'CVS',
    sector: 'Salud',
    targetWeight: 0.037517,
    uEff: 0.15,
    wStdRef: 0.033863,
    rcPct: 0.040922,
    reason: 'TENDENCIA_ROBUSTA_M5|SUBVALORADA_M2|CANDIDATA_PRINCIPAL_M5',
    deltaJ: 0.614,
    bootCi90Lo: -0.8589,
    rsi: 40.45,
    gEntry: 0,
    extAtr: 0.061,
    phiRsi: 1.0,
    alphaExec: 1.0,
    prdUsd: 79.2023,
    dPrdAtr: -0.08,
    rachaAdv: 0,
    rachaCrit99: 8,
    gatillo: 'PRD_RECUP',
    accionFinal: 'CONGELADO_COSTO',
  },
  {
    ticker: 'BSX',
    sector: 'Salud',
    targetWeight: 0.033493,
    uEff: 0.15,
    wStdRef: 0.031774,
    rcPct: 0.038399,
    reason: 'TENDENCIA_ROBUSTA_M5|SUBVALORADA_M2|CANDIDATA_PRINCIPAL_M5',
    deltaJ: 0.8636,
    bootCi90Lo: -0.4613,
    rsi: 53.53,
    gEntry: 0,
    extAtr: 0.058,
    phiRsi: 1.0,
    alphaExec: 1.0,
    prdUsd: 45.1559,
    dPrdAtr: -0.098,
    rachaAdv: 2,
    rachaCrit99: 7,
    gatillo: 'PRD_RECUP',
    accionFinal: 'CONGELADO_COSTO',
  },
  {
    ticker: 'NFLX',
    sector: 'Servicios de comunicación',
    targetWeight: 0.032413,
    uEff: 0.15,
    wStdRef: 0.028962,
    rcPct: 0.036846,
    reason: 'SUBVALORADA_M2|CANDIDATA_SEGUIMIENTO',
    deltaJ: 1.7377,
    bootCi90Lo: -0.5381,
    rsi: 52.4,
    gEntry: 1,
    extAtr: 0.551,
    phiRsi: 1.0,
    alphaExec: 1.0,
    prdUsd: 61.8114,
    dPrdAtr: -0.142,
    rachaAdv: 0,
    rachaCrit99: 9,
    gatillo: 'PRD_RECUP',
    accionFinal: 'CONGELADO_COSTO',
  },
  {
    ticker: 'ELV',
    sector: 'Salud',
    targetWeight: 0.027086,
    uEff: 0.15,
    wStdRef: 0.027702,
    rcPct: 0.031789,
    reason: 'SUBVALORADA_M2|CANDIDATA_SEGUIMIENTO',
    deltaJ: 0.6771,
    bootCi90Lo: -0.2589,
    rsi: 40.93,
    gEntry: 0,
    extAtr: 0.281,
    phiRsi: 1.0,
    alphaExec: 1.0,
    prdUsd: 372.1996,
    dPrdAtr: -0.111,
    rachaAdv: 0,
    rachaCrit99: 6,
    gatillo: 'PRD_RECUP',
    accionFinal: 'CONGELADO_COSTO',
  },
];

export const M6_META = {
  mode: 'LONG_ONLY_CAJA',
  sessions: 504,
  assetsEvaluated: 28,
  activePositions: 15,
  dateRange: '2024-12-16 → 2026-12-18',
  family: 'SKEW_ELLIPTICAL_SMT',
  nu: 5.0,
  excessKurtosis: 7.79,
  ledoitWolfDelta: 0.85,
  condSigma: 39.9,
  fracAsymM5Pct: 78.6,
  medianEmpSkew: -0.313,
  gmvpRetPct: 9.49,
  gmvpVolPct: 12.18,
  fStat: 1.05,
  fDf: '27, 477',
  fPVal: 0.3974,
  collapseGmvp: true,
  refReplicas: 120,
  refGridPoints: 51,
  refDurationSec: 760.9,
  selectedQIdx: 50,
  gammaStar: 50.0,
  cashPct: 3.4,
  expectedRetPct: 7.22,
  volPct: 12.42,
  sharpe: 0.58,
  es975OneDayPct: 2.03,
  d2Stat: 3711.5,
  chi2Crit: 41.34,
};

export const M7_META = {
  d2CurrRef: 0.000061,
  d2P85Meta: 0.000004,
  ntpPort: 1.0,
  tauThreshold: 0.85,
  mPortDays: 10.0,
  deltaUBps: -6.0,
  kappaCostBps: 2.32,
  globalAction: 'CONGELAR_COSTO',
  defensesOverride: 0,
  orthogonalityVerified: true,
  gEntryOpenCount: 3,
  shrinkageToTheta0Count: 15,
  totalActiveCount: 15,
};

export interface AblationRow {
  strategy: string;
  label: string;
  sharpeNet: number;
  cagr: number;
  volAnnual: number;
  maxDd: number;
  turnoverAnnual: number;
  costAnnualBps: number;
  avgExposure: number;
  defensesTriggered: number;
  volRatioRealPred: number;
}

export const M8_ABLATIONS: AblationRow[] = [
  {
    strategy: 'A0_EW_BENCH',
    label: 'A0 Equal-Weight',
    sharpeNet: 0.628,
    cagr: 0.0903,
    volAnnual: 0.1575,
    maxDd: -0.1959,
    turnoverAnnual: 0.1,
    costAnnualBps: 2.08,
    avgExposure: 1.0,
    defensesTriggered: 0,
    volRatioRealPred: 1.051,
  },
  {
    strategy: 'A1_M6_SOLO',
    label: 'A1 M6 Solo',
    sharpeNet: 1.0178,
    cagr: 0.239,
    volAnnual: 0.2375,
    maxDd: -0.2155,
    turnoverAnnual: 2.6538,
    costAnnualBps: 56.57,
    avgExposure: 1.0,
    defensesTriggered: 0,
    volRatioRealPred: 1.201,
  },
  {
    strategy: 'A2_M6_M7_SIN_DEF',
    label: 'A2 M6+M7 sin Defensa',
    sharpeNet: 0.9667,
    cagr: 0.1878,
    volAnnual: 0.1978,
    maxDd: -0.1506,
    turnoverAnnual: 1.0032,
    costAnnualBps: 21.47,
    avgExposure: 0.8403,
    defensesTriggered: 0,
    volRatioRealPred: 1.168,
  },
  {
    strategy: 'A3_M6_M7_COMPLETO',
    label: 'A3 M6+M7 Completo',
    sharpeNet: 0.7111,
    cagr: 0.114,
    volAnnual: 0.172,
    maxDd: -0.2049,
    turnoverAnnual: 1.5244,
    costAnnualBps: 35.79,
    avgExposure: 0.6935,
    defensesTriggered: 96,
    volRatioRealPred: 1.202,
  },
];

export interface LearningGridRow {
  tauD2Pct: number;
  kappaCost: number;
  betaRed: number;
  sharpeNet: number;
  maxDd: number;
  costAnnualBps: number;
  avgExposure: number;
  deltaVsPrior: number;
}

export const M8_LEARNING_GRID: LearningGridRow[] = [
  {
    tauD2Pct: 0.85,
    kappaCost: 1.5,
    betaRed: 0.5,
    sharpeNet: 0.7892,
    maxDd: -0.1947,
    costAnnualBps: 35.85,
    avgExposure: 0.696,
    deltaVsPrior: 0.0781,
  },
  {
    tauD2Pct: 0.8,
    kappaCost: 1.5,
    betaRed: 0.2,
    sharpeNet: 0.7827,
    maxDd: -0.1961,
    costAnnualBps: 43.7,
    avgExposure: 0.7455,
    deltaVsPrior: 0.0716,
  },
  {
    tauD2Pct: 0.9,
    kappaCost: 1.8,
    betaRed: 0.35,
    sharpeNet: 0.7555,
    maxDd: -0.1925,
    costAnnualBps: 31.69,
    avgExposure: 0.6405,
    deltaVsPrior: 0.0444,
  },
  {
    tauD2Pct: 0.75,
    kappaCost: 1.2,
    betaRed: 0.35,
    sharpeNet: 0.7349,
    maxDd: -0.2045,
    costAnnualBps: 41.31,
    avgExposure: 0.765,
    deltaVsPrior: 0.0238,
  },
  {
    tauD2Pct: 0.85,
    kappaCost: 1.5,
    betaRed: 0.35,
    sharpeNet: 0.7111,
    maxDd: -0.2049,
    costAnnualBps: 35.79,
    avgExposure: 0.6935,
    deltaVsPrior: 0.0,
  },
  {
    tauD2Pct: 0.9,
    kappaCost: 1.5,
    betaRed: 0.25,
    sharpeNet: 0.6779,
    maxDd: -0.1919,
    costAnnualBps: 31.47,
    avgExposure: 0.6351,
    deltaVsPrior: -0.0332,
  },
];

export const M8_META = {
  totalSessions: 1512,
  warmupSessions: 252,
  oosSessions: 1260,
  dateRange: '2021-12-13 → 2026-12-18',
  assetsCount: 28,
  updateApplied: true,
  emaEta: 0.25,
  betaRedBefore: 0.35,
  betaRedAfter: 0.387,
  tauD2Before: 0.85,
  tauD2After: 0.85,
  kappaCostBefore: 1.5,
  kappaCostAfter: 1.5,
  marginalM6VsEw: 0.39,
  marginalM7TimingVsM6: -0.051,
  marginalDefenseVsNoDef: -0.256,
  frictionSavingsBps: 20.8,
};

export const QUANTIACS_ADAPTER_SNIPPET = `# -*- coding: utf-8 -*-
# Adaptador Quantiacs generado por Modulo 8 v1.0.0
# Ortogonalidad estricta: solo opera sobre activos autorizados en TARGET_WEIGHTS.
# Defensa causal: recorta con BETA_RED ante shock de volatilidad o deterioro ATR5.

import numpy as np
import xarray as xr

TARGET_WEIGHTS = {
    "BRK.B": 0.150000, "YUM": 0.109679, "CAH": 0.079506,
    "HSY": 0.075443,   "MCK": 0.071995, "PM": 0.071712,
    "KDP": 0.070588,   "HBAN": 0.064325, "RMD": 0.054859,
    "HCA": 0.045544,   "STZ": 0.041885, "CVS": 0.037517,
    "BSX": 0.033493,   "NFLX": 0.032413, "ELV": 0.027086,
}
BETA_RED = 0.3870
VOL_SPIKE_RATIO = 1.60
ATR_EXP_RATIO = 1.45
EPS_MAX_ATR = 0.08


def _atr_np(high, low, close, period=14):
    if len(close) < period + 2:
        return np.full(len(close), np.nan)
    tr = np.zeros(len(close), dtype=float)
    tr[0] = max(high[0] - low[0], 1e-6)
    for i in range(1, len(close)):
        tr[i] = max(
            high[i] - low[i],
            abs(high[i] - close[i - 1]),
            abs(low[i] - close[i - 1]),
        )
    atr = np.empty(len(close), dtype=float)
    atr[0] = tr[0]
    alpha = 1.0 / float(period)
    for i in range(1, len(close)):
        atr[i] = (1.0 - alpha) * atr[i - 1] + alpha * tr[i]
    return atr


def strategy(data):
    # Compatible con qnt.backtester.backtest(..., strategy=strategy)
    assets = [str(a) for a in data.coords["asset"].values]
    weights = np.zeros(len(assets), dtype=float)

    close_da = data.sel(field="close")
    high_da = data.sel(field="high")
    low_da = data.sel(field="low")

    for i, a in enumerate(assets):
        w_ref = float(TARGET_WEIGHTS.get(a, 0.0))
        if w_ref == 0.0:
            continue
        c = close_da.sel(asset=a).values.astype(float)
        h = high_da.sel(asset=a).values.astype(float)
        l = low_da.sel(asset=a).values.astype(float)
        atr14 = _atr_np(h, l, c, 14)
        atr5 = _atr_np(h, l, c, 5)
        if np.isnan(atr14[-1]) or atr14[-1] <= 0:
            weights[i] = w_ref
            continue
        ret = np.diff(np.log(np.maximum(c[-61:], 1e-6)))
        vol_ratio = np.std(ret[-10:]) / max(np.std(ret), 1e-6)
        atr_ratio = atr5[-1] / atr14[-1]
        defensa = (vol_ratio > VOL_SPIKE_RATIO) or (atr_ratio > ATR_EXP_RATIO)
        weights[i] = w_ref * (BETA_RED if defensa else 1.0)

    return xr.DataArray(weights, coords=[assets], dims=["asset"])
`;

// Real Top-10 rows extracted verbatim from Modulo_3_Puentes_Markov_v1_0.ipynb stdout (cell 5)
export interface M3CompanyRow {
  ticker: string;
  price0: number;
  intrinsicPrice: number;
  upsidePct: number; // decimal
  regime: string;
  sigmaEffAnnual: number; // decimal
  mcPConvTerminal: number; // decimal
  brEstMaeP50: number; // decimal
  brEstMaeP10: number; // decimal
  brEstPStop: number; // decimal
  brDinPStop: number; // decimal
  diagnosis: string;
}

export const M3_TOP_COMPANIES: M3CompanyRow[] = [
  { ticker: 'WDC', price0: 365.1, intrinsicPrice: 420.93, upsidePct: 0.1529, regime: 'NORMAL', sigmaEffAnnual: 0.6922, mcPConvTerminal: 0.5767, brEstMaeP50: -0.2578, brEstMaeP10: -0.478, brEstPStop: 0.6972, brDinPStop: 0.857, diagnosis: 'RIESGO_REVISAR_MODELO' },
  { ticker: 'TPR', price0: 121.13, intrinsicPrice: 145.85, upsidePct: 0.2041, regime: 'BAJA_VOL', sigmaEffAnnual: 0.3997, mcPConvTerminal: 0.4829, brEstMaeP50: -0.1288, brEstMaeP10: -0.2782, brEstPStop: 0.318, brDinPStop: 0.4892, diagnosis: 'SUBVAL_ALTA_TURBULENCIA' },
  { ticker: 'MU', price0: 806.37, intrinsicPrice: 1024.82, upsidePct: 0.2709, regime: 'ESTRES', sigmaEffAnnual: 0.7303, mcPConvTerminal: 0.4577, brEstMaeP50: -0.2436, brEstMaeP10: -0.4766, brEstPStop: 0.6635, brDinPStop: 0.7428, diagnosis: 'SUBVAL_ALTA_TURBULENCIA' },
  { ticker: 'MO', price0: 76.39, intrinsicPrice: 89.23, upsidePct: 0.1681, regime: 'NORMAL', sigmaEffAnnual: 0.2227, mcPConvTerminal: 0.4454, brEstMaeP50: -0.061, brEstMaeP10: -0.1534, brEstPStop: 0.0381, brDinPStop: 0.2647, diagnosis: 'POSIBLE_VALUE_TRAP' },
  { ticker: 'CAH', price0: 268.2, intrinsicPrice: 327.55, upsidePct: 0.2213, regime: 'NORMAL', sigmaEffAnnual: 0.25, mcPConvTerminal: 0.4389, brEstMaeP50: -0.0625, brEstMaeP10: -0.1594, brEstPStop: 0.0505, brDinPStop: 0.4808, diagnosis: 'POSIBLE_VALUE_TRAP' },
  { ticker: 'AVGO', price0: 391.05, intrinsicPrice: 463.22, upsidePct: 0.1846, regime: 'NORMAL', sigmaEffAnnual: 0.5244, mcPConvTerminal: 0.4229, brEstMaeP50: -0.1871, brEstMaeP10: -0.3733, brEstPStop: 0.5255, brDinPStop: 0.6962, diagnosis: 'POSIBLE_VALUE_TRAP' },
  { ticker: 'FIX', price0: 1217.38, intrinsicPrice: 1615.2, upsidePct: 0.3268, regime: 'NORMAL', sigmaEffAnnual: 0.572, mcPConvTerminal: 0.4213, brEstMaeP50: -0.1742, brEstMaeP10: -0.3703, brEstPStop: 0.492, brDinPStop: 0.6314, diagnosis: 'POSIBLE_VALUE_TRAP' },
  { ticker: 'HBAN', price0: 13.23, intrinsicPrice: 15.55, upsidePct: 0.1754, regime: 'NORMAL', sigmaEffAnnual: 0.2792, mcPConvTerminal: 0.4069, brEstMaeP50: -0.0856, brEstMaeP10: -0.1938, brEstPStop: 0.1098, brDinPStop: 0.3296, diagnosis: 'POSIBLE_VALUE_TRAP' },
  { ticker: 'UNH', price0: 347.28, intrinsicPrice: 405.44, upsidePct: 0.1675, regime: 'BAJA_VOL', sigmaEffAnnual: 0.3821, mcPConvTerminal: 0.3886, brEstMaeP50: -0.1224, brEstMaeP10: -0.2698, brEstPStop: 0.2997, brDinPStop: 0.3263, diagnosis: 'POSIBLE_VALUE_TRAP' },
  { ticker: 'TGT', price0: 166.83, intrinsicPrice: 199.63, upsidePct: 0.1966, regime: 'NORMAL', sigmaEffAnnual: 0.3519, mcPConvTerminal: 0.3442, brEstMaeP50: -0.1085, brEstMaeP10: -0.2433, brEstPStop: 0.222, brDinPStop: 0.3037, diagnosis: 'POSIBLE_VALUE_TRAP' },
  { ticker: 'CVS', price0: 79.01, intrinsicPrice: 299.15, upsidePct: 2.786, regime: 'NORMAL', sigmaEffAnnual: 0.346, mcPConvTerminal: 0.0, brEstMaeP50: -0.016, brEstMaeP10: -0.077, brEstPStop: 0.005, brDinPStop: 0.005, diagnosis: 'POSIBLE_VALUE_TRAP' },
];

// Real Top-10 rows extracted verbatim from Modulo_4_Reverse_DCF_v1_0.ipynb stdout (cell 4)
export interface M4CompanyRow {
  ticker: string;
  upsidePct: number; // decimal
  gRevImpP50: number; // decimal
  ebitMImpP50: number; // decimal
  roicImpP50: number | null; // decimal
  waccImpP50: number; // decimal
  plausibility: number; // decimal
  zBrecha: number;
  mcPConvTerminal: number; // decimal
  brDinPStop: number; // decimal
  verdict: string;
  score: number;
}

export const M4_TOP_COMPANIES: M4CompanyRow[] = [
  { ticker: 'DVA', upsidePct: 2.1068, gRevImpP50: 0.0078, ebitMImpP50: 0.1178, roicImpP50: 0.321, waccImpP50: 0.0774, plausibility: 0.0694, zBrecha: -0.463, mcPConvTerminal: 0.0024, brDinPStop: 0.0215, verdict: 'SUBVALORADA_REVISAR_EXPECTATIVAS', score: 64.18 },
  { ticker: 'FICO', upsidePct: 1.2532, gRevImpP50: 0.1018, ebitMImpP50: 0.4586, roicImpP50: 0.2391, waccImpP50: 0.0869, plausibility: 0.1426, zBrecha: -0.1268, mcPConvTerminal: 0.0715, brDinPStop: 0.188, verdict: 'SUBVALORADA_REVISAR_EXPECTATIVAS', score: 64.17 },
  { ticker: 'INTU', upsidePct: 1.1012, gRevImpP50: 0.0715, ebitMImpP50: 0.2565, roicImpP50: 0.3096, waccImpP50: 0.0922, plausibility: 0.1092, zBrecha: -0.2761, mcPConvTerminal: 0.0172, brDinPStop: 0.0819, verdict: 'SUBVALORADA_REVISAR_EXPECTATIVAS', score: 64.1 },
  { ticker: 'ADBE', upsidePct: 1.4978, gRevImpP50: 0.0075, ebitMImpP50: 0.3235, roicImpP50: 0.4394, waccImpP50: 0.0943, plausibility: 0.0661, zBrecha: -0.4842, mcPConvTerminal: 0.0037, brDinPStop: 0.0343, verdict: 'SUBVALORADA_REVISAR_EXPECTATIVAS', score: 64.02 },
  { ticker: 'APH', upsidePct: 2.3501, gRevImpP50: 0.0945, ebitMImpP50: 0.2179, roicImpP50: 0.3298, waccImpP50: 0.0941, plausibility: 0.0721, zBrecha: -0.4786, mcPConvTerminal: 0.018, brDinPStop: 0.0907, verdict: 'SUBVALORADA_REVISAR_EXPECTATIVAS', score: 63.72 },
  { ticker: 'GEN', upsidePct: 1.6669, gRevImpP50: 0.1022, ebitMImpP50: 0.4217, roicImpP50: 0.1426, waccImpP50: 0.0873, plausibility: 0.1322, zBrecha: 0.0285, mcPConvTerminal: 0.0047, brDinPStop: 0.035, verdict: 'SUBVALORADA_REVISAR_EXPECTATIVAS', score: 63.72 },
  { ticker: 'LVS', upsidePct: 1.6225, gRevImpP50: 0.086, ebitMImpP50: 0.2008, roicImpP50: 0.1492, waccImpP50: 0.0851, plausibility: 0.1047, zBrecha: -0.109, mcPConvTerminal: 0.0022, brDinPStop: 0.0299, verdict: 'SUBVALORADA_REVISAR_EXPECTATIVAS', score: 63.47 },
  { ticker: 'NVDA', upsidePct: 2.4875, gRevImpP50: 0.1613, ebitMImpP50: 0.5532, roicImpP50: 0.1814, waccImpP50: 0.0962, plausibility: 0.0493, zBrecha: -0.5114, mcPConvTerminal: 0.0105, brDinPStop: 0.1036, verdict: 'SUBVALORADA_REVISAR_EXPECTATIVAS', score: 62.73 },
  { ticker: 'NFLX', upsidePct: 0.9337, gRevImpP50: 0.0937, ebitMImpP50: 0.2877, roicImpP50: 0.2971, waccImpP50: 0.0841, plausibility: 0.1006, zBrecha: -0.1791, mcPConvTerminal: 0.0296, brDinPStop: 0.0566, verdict: 'SUBVALORADA_REVISAR_EXPECTATIVAS', score: 62.34 },
  { ticker: 'PYPL', upsidePct: 0.7489, gRevImpP50: 0.0486, ebitMImpP50: 0.2352, roicImpP50: null, waccImpP50: 0.0934, plausibility: 0.1876, zBrecha: -0.1745, mcPConvTerminal: 0.0978, brDinPStop: 0.0969, verdict: 'SUBVALORADA_REVISAR_EXPECTATIVAS', score: 62.01 },
];

// Real Top-10 rows extracted verbatim from Modulo_5_Filtro_Econometrico_NoLineal_v1_0.ipynb stdout (cell 5)
export interface M5CompanyRow {
  ticker: string;
  estadoActivo: string;
  xi1: number; // decimal
  p11Reg: number;
  gamma1: number;
  girfMtDays: number;
  hdrModes: number;
  rhoRecupMt: number; // decimal
  evtEsGpdAtr: number;
  tendenciaRobusta: boolean;
  pesoMaxFinalPct: number; // decimal (e.g. 0.3418 = 34.18%)
  veredicto: string;
}

export const M5_TOP_COMPANIES: M5CompanyRow[] = [
  { ticker: 'BRK.B', estadoActivo: 'TENDENCIA_LIMPIA', xi1: 0.9362, p11Reg: 0.9723, gamma1: 0.065, girfMtDays: 5, hdrModes: 1, rhoRecupMt: 0.2493, evtEsGpdAtr: 3.7256, tendenciaRobusta: true, pesoMaxFinalPct: 0.3418, veredicto: 'CANDIDATA_PRINCIPAL_M5' },
  { ticker: 'WMT', estadoActivo: 'TENDENCIA_LIMPIA', xi1: 0.9295, p11Reg: 0.9448, gamma1: 0.0557, girfMtDays: 5, hdrModes: 1, rhoRecupMt: 0.2153, evtEsGpdAtr: 3.972, tendenciaRobusta: true, pesoMaxFinalPct: 0.2359, veredicto: 'SOBREVALORADA_EVITAR_O_CORTO' },
  { ticker: 'CHD', estadoActivo: 'BAJA_VOL_DEBIL', xi1: 0.8894, p11Reg: 0.9476, gamma1: 0.1258, girfMtDays: 5, hdrModes: 1, rhoRecupMt: 0.1693, evtEsGpdAtr: 2.7978, tendenciaRobusta: true, pesoMaxFinalPct: 0.368, veredicto: 'NEUTRAL_MONITOREAR' },
  { ticker: 'RSG', estadoActivo: 'TENDENCIA_LIMPIA', xi1: 0.8881, p11Reg: 0.9112, gamma1: 0.0336, girfMtDays: 5, hdrModes: 1, rhoRecupMt: 0.17, evtEsGpdAtr: 3.1865, tendenciaRobusta: true, pesoMaxFinalPct: 0.3388, veredicto: 'SOBREVALORADA_EVITAR_O_CORTO' },
  { ticker: 'CARR', estadoActivo: 'BAJA_VOL_DEBIL', xi1: 0.9796, p11Reg: 0.9503, gamma1: 0.0313, girfMtDays: 5, hdrModes: 1, rhoRecupMt: 0.1233, evtEsGpdAtr: 3.3603, tendenciaRobusta: true, pesoMaxFinalPct: 0.1655, veredicto: 'REVISAR_MODELO_M2' },
  { ticker: 'CVS', estadoActivo: 'BAJA_VOL_DEBIL', xi1: 0.9804, p11Reg: 0.9445, gamma1: 0.0593, girfMtDays: 5, hdrModes: 1, rhoRecupMt: 0.174, evtEsGpdAtr: 4.606, tendenciaRobusta: true, pesoMaxFinalPct: 0.142, veredicto: 'CANDIDATA_PRINCIPAL_M5' },
  { ticker: 'CPAY', estadoActivo: 'BAJA_VOL_DEBIL', xi1: 0.9182, p11Reg: 0.9195, gamma1: 0.0295, girfMtDays: 5, hdrModes: 1, rhoRecupMt: 0.2223, evtEsGpdAtr: 4.5702, tendenciaRobusta: true, pesoMaxFinalPct: 0.1515, veredicto: 'NEUTRAL_MONITOREAR' },
  { ticker: 'KDP', estadoActivo: 'TENDENCIA_LIMPIA', xi1: 0.9235, p11Reg: 0.9328, gamma1: 0.0035, girfMtDays: 5, hdrModes: 1, rhoRecupMt: 0.0985, evtEsGpdAtr: 3.2302, tendenciaRobusta: true, pesoMaxFinalPct: 0.2027, veredicto: 'CANDIDATA_PRINCIPAL_M5' },
  { ticker: 'EL', estadoActivo: 'BAJA_VOL_DEBIL', xi1: 0.9836, p11Reg: 0.9631, gamma1: 0.0015, girfMtDays: 5, hdrModes: 1, rhoRecupMt: 0.22, evtEsGpdAtr: 5.6359, tendenciaRobusta: true, pesoMaxFinalPct: 0.1002, veredicto: 'SOBREVALORADA_EVITAR_O_CORTO' },
  { ticker: 'BSX', estadoActivo: 'TENDENCIA_LIMPIA', xi1: 0.9325, p11Reg: 0.931, gamma1: 0.021, girfMtDays: 5, hdrModes: 1, rhoRecupMt: 0.0813, evtEsGpdAtr: 3.3422, tendenciaRobusta: true, pesoMaxFinalPct: 0.1811, veredicto: 'CANDIDATA_PRINCIPAL_M5' },
];

export interface M2CompanyCsvRow {
  ticker: string;
  archetype?: string;
  model?: string;
  price0: number;
  intrinsicPrice: number;
  upsidePct: number;
  revenue0?: number;
  operatingMargin?: number;
  roic?: number;
  wacc?: number;
  netDebt?: number;
  sharesM?: number;
  classification?: string;
}

export interface ActiveCompanyPayload {
  ticker: string;
  source: string;
  marketPrice: number;
  intrinsicPrice?: number;
  revenue0?: number;
  operatingMargin?: number; // % e.g. 18.5
  roic?: number; // % e.g. 21
  growthStage1?: number; // % e.g. 9
  terminalGrowth?: number; // % e.g. 2.5
  wacc?: number; // % e.g. 9
  netDebt?: number; // $M
  sharesM?: number; // M
  sigmaAnnualPct?: number; // % e.g. 34.6
}

