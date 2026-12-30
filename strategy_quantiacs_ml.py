# -*- coding: utf-8 -*-
"""
===============================================================================
QUANTIC M9 (v1.4) — ENSAMBLE ML CAUSAL + M5 NO-LINEAL + M6 ELÍPTICO/MICHAUD
===============================================================================
Archivo: strategy_quantiacs_ml.py
Propósito:
  Estrategia 100% causal compatible con qnt.backtester.backtest_ml.
  Mantiene intacta la línea base v1.3 (v13_RIDGE_MV_G30_42D, Sharpe 1.0540 desde
  2006-01-01) con TODOS los módulos nuevos v1.4 desactivados por defecto para
  permitir ablación científica independiente (1 variable a la vez).

Novedades v1.4 (interruptores independientes True/False):
  M6 (Constructor de Portafolio Elíptico / Michaud):
    - USE_GVB_FTEST     : Matriz Q de Gupta–Varga–Bodnar + prueba F exacta de
                          eficiencia; colapsa a GMVP si p-valor >= ALPHA_F_TEST.
    - USE_MICHAUD_REF   : Frontera Eficiente Remuestreada (REF) de Michaud bajo
                          distribución elíptica t-Student o Skew-t de Azzalini.
    - USE_MICHAUD_D2    : Compuerta estadística de rebalanceo d2 (chi-cuadrado)
                          frente a w_prev usando covarianza de pesos REF.

  M5 (Filtro Econométrico No Lineal):
    - USE_M5_FEATURES   : Features causales vectorizadas para ML: Wald–Wolfowitz
                          Runs Test (z y gamma), asAR/SETAR (asimetría de
                          pendiente y volatilidad leverage).
    - USE_M5_REGIME_GATE: Filtro de Hamilton MS-AR(1) + asAR/SETAR de 2 estados
                          sobre el retorno líquido del universo; escala aversión
                          al riesgo y regula exposición máxima en estrés.
    - USE_M5_TAIL_PENALTY: Sobre el subconjunto Top-K en cada rebalanceo aplica
                          EVT/GPD Expected Shortfall (POT Hosking–Wallis),
                          HDR de Hyndman (modos KDE) y GIRF asAR para recortar
                          topes por activo (Ec. 3.4 de M6).

Uso en Quantiacs Cloud:
  Subir este archivo y ejecutar con qnt.backtester.backtest_ml(...)
===============================================================================
"""

from __future__ import annotations

import math
import warnings
import numpy as np
import pandas as pd

from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.linear_model import Ridge
from sklearn.neural_network import MLPRegressor
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

warnings.filterwarnings("ignore")

try:
    import xarray as xr
    HAS_XARRAY = True
except ImportError:
    HAS_XARRAY = False

try:
    import qnt.backtester as qnbt
    import qnt.data as qndata
    HAS_QNT = True
except ImportError:
    HAS_QNT = False

try:
    import qnt.data.secgov_fundamental as qnfund
    HAS_QNT_FUND = True
except ImportError:
    qnfund = None
    HAS_QNT_FUND = False


# =============================================================================
# HIPERPARÁMETROS CENTRALES (TRANSPARENTES Y SIN SOBREAJUSTE)
# =============================================================================
RUN_VERSION = "v1.4.1"
COMPETITION_TYPE = "stocks_nasdaq100"  # "stocks_nasdaq100" o "stocks_s&p500"
MODEL_MODE = "ensemble"     # "ensemble" (Ridge+GBR+MLP OOF) o "ridge" (lineal estable, rápido)
USE_FUNDAMENTALS = True     # True = Precio + SEC PIT (M1-M4); False = Solo precio (para ablación A/B)
HORIZON_DAYS = 21           # Horizonte de predicción (1 mes bursátil)
MIN_TRAIN_DATES = 180       # Mínimo de fechas válidas antes de entrenar
PURGE_DAYS = HORIZON_DAYS   # Embargo estricto entre train y val
N_OOF_SPLITS = 3            # Pliegues temporales expansivos para stacking OOF
TRAIN_WINDOW_DAYS = 504     # ~2 años móviles de entrenamiento (evita deriva)

COV_LOOKBACK = 126          # Ventana causal para covarianza Ledoit-Wolf
U_MAX = 0.08                # Tope máximo por activo (8%)
TOP_K_CAP = 25              # Máximo de posiciones activas (mayor diversificación)
KAPPA_COST = 0.5            # Multiplicador de fricción 4% * ATR(14) / P
ALLOC_MODE = "max_sharpe_mv"  # "max_sharpe_mv", "blend_gmvp", "top_k_eq", "hrp", "erc", "cvar", "cdar", "black_litterman"
COV_ESTIMATOR = "ledoit_wolf" # "ledoit_wolf", "rmt" (Marchenko-Pastur) o "tyler" (M-estimador robusto)
RISK_AVERSION = 3.0         # Aversión al riesgo en max mu'w - (gamma/2)w'Sw - costo*|w-w_prev|
TURNOVER_PENALTY = 1.5      # Multiplicador del costo real 4%*ATR/P dentro del optimizador MV
IC_SCALE = 0.25             # Contracción Grinold-Kahn: E[r_21d] = IC_SCALE * sigma_21d * score_ML
SIGNAL_BLEND_GMVP = 0.35    # Solo en mode="blend_gmvp": peso señal ML vs GMVP
TURNOVER_SMOOTH = 0.35      # Fracción de cartera nueva en cada rebalanceo (0.35 = 35% nueva / 65% previa)
REBALANCE_STEP_DAYS = 42    # Cada cuántos días hábiles rebalancear (ganador v1.3 = 42d)
PREDICT_LAST_ONLY = False   # False = obligatorio en backtest_ml para no dejar días en efectivo
BL_TAU = 0.05               # Incertidumbre del prior en Black-Litterman
TAIL_ALPHA = 0.95           # Nivel de confianza para Mean-CVaR y Mean-CDaR
RANDOM_SEED = 42

# -----------------------------------------------------------------------------
# INTERRUPTORES v1.4 — TODOS False POR DEFECTO (línea base v1.3 = 1.0540 intacta)
# -----------------------------------------------------------------------------
# M6: Gupta–Varga–Bodnar, Frontera Elíptica / Skew-t Michaud (REF) y Distancia d2
USE_GVB_FTEST = False         # Prueba F de eficiencia con matriz Q; colapsa a GMVP si no es significativa
ALPHA_F_TEST = 0.05           # Nivel de significancia de la prueba F de Gupta–Varga–Bodnar
NU_DEFAULT_T = 7.0            # Grados de libertad t-Student por defecto si curtosis <= 0.25

USE_MICHAUD_REF = False       # Frontera Eficiente Remuestreada (REF) de Michaud
REF_FAMILY = "t"              # "t" (elíptica t-Student) o "skew_t" (Azzalini Skew-t)
REF_BOOTSTRAPS = 60           # Número de réplicas bootstrap REF en cada rebalanceo

USE_MICHAUD_D2 = False        # Compuerta estadística de rebalanceo d2 vs w_prev
ALPHA_REBALANCE_D2 = 0.05     # Nivel alfa chi2 para exigir rebalanceo real

# M5: Señales no lineales, Régimen de Hamilton y Control de colas (EVT/HDR/GIRF)
USE_M5_FEATURES = False       # Agrega Runs Test (z, gamma) y asAR/SETAR (phi_diff, vol_asym) al ML
USE_M5_REGIME_GATE = False    # Hamilton MS-AR + asAR (2 estados) sobre el universo líquido
REGIME_LOOKBACK = 252         # Ventana causal (días hábiles) para filtro de Hamilton
REGIME_DEFENSE_MULT = 2.0     # Multiplicador de aversión al riesgo en régimen de estrés
MIN_EQUITY_EXPOSURE = 0.65    # Exposición mínima en pánico extremo (1.0 = siempre 100% invertido)

USE_M5_TAIL_PENALTY = False   # Limita peso por activo vía EVT/GPD ES, HDR (bimodal) y GIRF asAR
EVT_QUANTILE = 0.95           # Umbral POT de pérdidas normalizadas por ATR(14)
EVT_LOSS_BUDGET = 0.015       # Presupuesto máximo de pérdida de cola por activo (Ec. 3.4 M6)
HDR_BIMODAL_PENALTY = 0.70    # Factor de recorte de tope u_max si HDR detecta >= 2 modos
GIRF_NEG_PENALTY = 0.85       # Factor de recorte si GIRF asAR amplifica choques negativos

# Control de Drawdown: Volatility Targeting causal (v1.4.1 — False por defecto)
USE_VOL_TARGET = False        # Escala exposición por volatilidad realizada causal de cartera
VOL_TARGET_ANNUAL = 0.16      # Objetivo anualizado (p. ej. 0.16 = 16% para contener MaxDD)
VOL_TARGET_LOOKBACK = 63      # Ventana causal (días hábiles) para volatilidad realizada
VOL_TARGET_MIN_EXP = 0.35     # Exposición mínima permitida bajo alta volatilidad


# =============================================================================
# 1. UTILIDADES CAUSALES Y ESTADÍSTICAS PURAS (SIN DEPENDENCIA DE SCIPY)
# =============================================================================
def _norm_ppf(p: float) -> float:
    """Aproximación racional de Acklam para cuantil normal estándar (error < 1.2e-9)."""
    p = float(np.clip(p, 1e-10, 1.0 - 1e-10))
    a = (-3.969683028665376e01, 2.209460984245205e02, -2.759285104469687e02,
         1.383577518672690e02, -3.066479806614716e01, 2.506628277459239e00)
    b = (-5.447609879822406e01, 1.615858368580409e02, -1.556989798598866e02,
         6.680131188771972e01, -1.328068155288572e01)
    c = (-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e00,
         -2.549732539343734e00, 4.374664141464968e00, 2.938163982698783e00)
    d = (7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e00,
         3.754408661907416e00)
    plow = 0.02425
    phigh = 1.0 - plow
    if p < plow:
        q = math.sqrt(-2.0 * math.log(p))
        return (((((c[0]*q + c[1])*q + c[2])*q + c[3])*q + c[4])*q + c[5]) / \
               ((((d[0]*q + d[1])*q + d[2])*q + d[3])*q + 1.0)
    if p > phigh:
        q = math.sqrt(-2.0 * math.log(1.0 - p))
        return -(((((c[0]*q + c[1])*q + c[2])*q + c[3])*q + c[4])*q + c[5]) / \
                ((((d[0]*q + d[1])*q + d[2])*q + d[3])*q + 1.0)
    q = p - 0.5
    r = q * q
    return (((((a[0]*r + a[1])*r + a[2])*r + a[3])*r + a[4])*r + a[5])*q / \
           (((((b[0]*r + b[1])*r + b[2])*r + b[3])*r + b[4])*r + 1.0)


def _f_sf(F_stat: float, d1: float, d2: float) -> float:
    """Supervivencia aproximada P(F_{d1,d2} >= F_stat) vía Wilson–Hilferty (exacta de M6)."""
    if not np.isfinite(F_stat) or F_stat <= 0.0 or d1 <= 0 or d2 <= 0:
        return 1.0
    a = 2.0 / (9.0 * float(d1))
    b = 2.0 / (9.0 * float(d2))
    f13 = F_stat ** (1.0 / 3.0)
    f23 = f13 * f13
    denom = math.sqrt(max(b * f23 + a, 1e-12))
    z = ((1.0 - b) * f13 - (1.0 - a)) / denom
    return float(0.5 * math.erfc(z / math.sqrt(2.0)))


def _chi2_ppf(p: float, df: float) -> float:
    """Cuantil chi-cuadrado vía aproximación de Wilson–Hilferty para cualquier p."""
    df_f = max(float(df), 1.0)
    z = _norm_ppf(p)
    base = 1.0 - 2.0 / (9.0 * df_f) + z * math.sqrt(2.0 / (9.0 * df_f))
    return float(df_f * max(base, 1e-6) ** 3)


def _extract_panel(data, field: str, fallback: pd.DataFrame | None = None) -> pd.DataFrame:
    if HAS_XARRAY and hasattr(data, "sel"):
        if field in data.coords["field"].values:
            df = data.sel(field=field).to_pandas().astype(float)
            return df.sort_index()
    if fallback is not None:
        return fallback.copy()
    raise ValueError(f"Campo '{field}' no disponible en data.")


def _compute_true_range(high: pd.DataFrame, low: pd.DataFrame, close: pd.DataFrame) -> pd.DataFrame:
    prev_close = close.shift(1)
    tr1 = high - low
    tr2 = (high - prev_close).abs()
    tr3 = (low - prev_close).abs()
    return np.maximum(tr1, np.maximum(tr2, tr3))


def _compute_rsi(close: pd.DataFrame, period: int = 14) -> pd.DataFrame:
    delta = close.diff()
    gain = delta.clip(lower=0.0)
    loss = (-delta).clip(lower=0.0)
    avg_gain = gain.ewm(alpha=1.0 / period, min_periods=period, adjust=False).mean()
    avg_loss = loss.ewm(alpha=1.0 / period, min_periods=period, adjust=False).mean()
    rs = avg_gain / avg_loss.replace(0.0, np.nan)
    return 100.0 - (100.0 / (1.0 + rs))


def _cs_zscore(df: pd.DataFrame, clip: float = 3.0) -> pd.DataFrame:
    """Z-score transversal por fecha (invariante al régimen macro)."""
    mean = df.mean(axis=1)
    std = df.std(axis=1).replace(0.0, np.nan)
    return df.sub(mean, axis=0).div(std, axis=0).clip(-clip, clip)


def _build_m5_vectorized_features(ret_1d: pd.DataFrame, window: int = 60) -> dict[str, pd.DataFrame]:
    """
    Calcula features M5 vectorizadas 100% causales en todo el panel (muy rápido):
      - m5_runs_z_60d        : Wald–Wolfowitz Runs Test z-score (tendencia vs reversión)
      - m5_runs_gamma_60d    : Exceso de continuación p11 + p00 - 1 (M5 prueba_rachas)
      - m5_asar_phi_diff_60d : Asimetría umbral AR(1) / SETAR (phi_pos - phi_neg)
      - m5_asar_vol_asym_60d : Asimetría de volatilidad leverage log(sig_neg / sig_pos)
    """
    min_p = max(25, window // 2)
    nonzero = ret_1d.notna() & (ret_1d != 0.0)
    pos = (ret_1d > 0.0).astype(float).where(nonzero)
    neg = (ret_1d < 0.0).astype(float).where(nonzero)

    n_valid = pos.rolling(window, min_periods=min_p).count()
    n1 = pos.rolling(window, min_periods=min_p).sum()
    n0 = neg.rolling(window, min_periods=min_p).sum()

    # Cambios de signo consecutivos -> número de rachas
    sign_df = pos.fillna(-1.0)
    prev_sign = sign_df.shift(1)
    both_nz = nonzero & nonzero.shift(1).fillna(False)
    switches = ((sign_df != prev_sign) & both_nz).astype(float).where(both_nz)
    n_runs = 1.0 + switches.rolling(window, min_periods=min_p).sum()

    denom_n = n_valid.replace(0.0, np.nan)
    mu_r = (2.0 * n1 * n0) / denom_n + 1.0
    var_r = (2.0 * n1 * n0 * (2.0 * n1 * n0 - denom_n)) / (
        (denom_n ** 2) * (denom_n - 1.0).replace(0.0, np.nan)
    )
    runs_z = (n_runs - mu_r) / np.sqrt(var_r.where(var_r > 1e-12))

    # Probabilidades de transición de signo p11, p00 -> gamma = p11 + p00 - 1
    p1_prev = pos.shift(1)
    p0_prev = neg.shift(1)
    c11 = (p1_prev * pos).where(both_nz).rolling(window, min_periods=min_p).sum()
    c00 = (p0_prev * neg).where(both_nz).rolling(window, min_periods=min_p).sum()
    d1 = p1_prev.where(both_nz).rolling(window, min_periods=min_p).sum().replace(0.0, np.nan)
    d0 = p0_prev.where(both_nz).rolling(window, min_periods=min_p).sum().replace(0.0, np.nan)
    p11 = (c11 / d1).clip(0.0, 1.0)
    p00 = (c00 / d0).clip(0.0, 1.0)
    runs_gamma = (p11 + p00 - 1.0).clip(-1.0, 1.0)

    # asAR(1) / SETAR vectorizado: pendientes tras r_{t-1} > 0 vs r_{t-1} < 0
    r_lag = ret_1d.shift(1)
    r_lag_pos = r_lag.where(r_lag > 0.0, 0.0)
    r_lag_neg = r_lag.where(r_lag < 0.0, 0.0)
    rc_pos = ret_1d.where(r_lag > 0.0)
    rc_neg = ret_1d.where(r_lag < 0.0)

    # Estimador ridge ligero por régimen (evita explosión con pocas muestras)
    s_xx_p = (r_lag_pos ** 2).rolling(window, min_periods=min_p).sum() + 1e-4
    s_xy_p = (r_lag_pos * ret_1d.fillna(0.0)).rolling(window, min_periods=min_p).sum()
    phi_pos = (s_xy_p / s_xx_p).clip(-0.45, 0.45)

    s_xx_n = (r_lag_neg ** 2).rolling(window, min_periods=min_p).sum() + 1e-4
    s_xy_n = (r_lag_neg * ret_1d.fillna(0.0)).rolling(window, min_periods=min_p).sum()
    phi_neg = (s_xy_n / s_xx_n).clip(-0.45, 0.45)

    sig_pos = rc_pos.rolling(window, min_periods=max(10, min_p // 3)).std().clip(lower=1e-4)
    sig_neg = rc_neg.rolling(window, min_periods=max(10, min_p // 3)).std().clip(lower=1e-4)
    vol_asym = np.log(sig_neg / sig_pos).clip(-2.0, 2.0)

    return {
        "m5_runs_z_60d": runs_z.clip(-4.0, 4.0),
        "m5_runs_gamma_60d": runs_gamma,
        "m5_asar_phi_diff_60d": (phi_pos - phi_neg).clip(-0.9, 0.9),
        "m5_asar_vol_asym_60d": vol_asym,
    }


def build_feature_panels(data) -> tuple[dict[str, pd.DataFrame], pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    """
    Construye paneles 100% causales (time x asset) usando únicamente datos <= t.
    Inspirados en M1 (liquidez), M3/M5 (riesgo/régimen/cola) y M4/M7 (momentum/ATR).
    """
    close = _extract_panel(data, "close")
    high = _extract_panel(data, "high", fallback=close)
    low = _extract_panel(data, "low", fallback=close)
    vol_field = _extract_panel(data, "vol", fallback=pd.DataFrame(1.0, index=close.index, columns=close.columns))

    if HAS_XARRAY and hasattr(data, "sel") and "is_liquid" in data.coords["field"].values:
        liquid = data.sel(field="is_liquid").to_pandas().fillna(0.0) > 0.5
    else:
        liquid = close.notna() & (close > 0)

    log_ret = np.log(close.where(close > 0) / close.shift(1).where(close.shift(1) > 0))
    ret_1d = close.pct_change()

    tr = _compute_true_range(high, low, close)
    atr14 = tr.ewm(alpha=1.0 / 14.0, min_periods=14, adjust=False).mean()
    atr5 = tr.ewm(alpha=1.0 / 5.0, min_periods=5, adjust=False).mean()
    atr14_pct = (atr14 / close.replace(0.0, np.nan)).replace([np.inf, -np.inf], np.nan)

    vol10 = log_ret.rolling(10, min_periods=8).std()
    vol20 = log_ret.rolling(20, min_periods=14).std()
    vol60 = log_ret.rolling(60, min_periods=35).std()
    downside20 = log_ret.clip(upper=0.0).pow(2).rolling(20, min_periods=14).mean().pow(0.5)
    es95_60 = ret_1d.rolling(60, min_periods=35).quantile(0.05).abs()
    skew60 = log_ret.rolling(60, min_periods=35).skew()

    ema20 = close.ewm(span=20, min_periods=15, adjust=False).mean()
    ema50 = close.ewm(span=50, min_periods=35, adjust=False).mean()
    rolling_max60 = close.rolling(60, min_periods=20).max()
    rsi14 = _compute_rsi(close, 14)

    dollar_vol = (close * vol_field).where(vol_field > 0)
    adv20 = dollar_vol.rolling(20, min_periods=10).mean()
    adv60 = dollar_vol.rolling(60, min_periods=25).mean()

    raw_features: dict[str, pd.DataFrame] = {
        "m1_liq_accel": np.log((adv20 + 1.0) / (adv60 + 1.0)),
        "m1_adv60_log": np.log(adv60.clip(lower=1.0)),
        "m3_vol_ratio_10_60": vol10 / vol60.replace(0.0, np.nan),
        "m3_downside_vol20": downside20,
        "m4_ret_5d_voladj": (close / close.shift(5) - 1.0) / (vol20 * np.sqrt(5.0) + 1e-6),
        "m4_ret_20d_voladj": (close / close.shift(20) - 1.0) / (vol20 * np.sqrt(20.0) + 1e-6),
        "m4_ret_60d_voladj": (close / close.shift(60) - 1.0) / (vol60 * np.sqrt(60.0) + 1e-6),
        "m5_trend_ema_atr": (ema20 - ema50) / atr14.replace(0.0, np.nan),
        "m5_drawdown_60d": close / rolling_max60.replace(0.0, np.nan) - 1.0,
        "m5_skew_60d": skew60,
        "m5_es95_60d": es95_60,
        "m7_atr_ratio_5_14": atr5 / atr14.replace(0.0, np.nan),
        "m7_ext_atr20": (close - ema20) / atr14.replace(0.0, np.nan),
        "m7_rsi14_centered": (rsi14 - 50.0) / 25.0,
    }

    # Features no lineales M5 opcionales (v1.4)
    if USE_M5_FEATURES:
        raw_features.update(_build_m5_vectorized_features(ret_1d, window=60))

    # Fundamentales point-in-time nativos de Quantiacs (SEC EDGAR alineados por filed_date)
    if USE_FUNDAMENTALS and HAS_QNT_FUND and HAS_XARRAY and hasattr(data, "sel"):
        sec_feats = _load_sec_fundamentals_pit(data, close)
        raw_features.update(sec_feats)

    features_z: dict[str, pd.DataFrame] = {}
    for name, df in raw_features.items():
        clean = df.replace([np.inf, -np.inf], np.nan).where(liquid)
        z = _cs_zscore(clean, clip=3.0)
        if name.startswith("sec_") or name in (
            "m5_runs_z_60d", "m5_runs_gamma_60d", "m5_asar_phi_diff_60d", "m5_asar_vol_asym_60d"
        ):
            z = z.fillna(0.0).where(liquid)
        features_z[name] = z

    return features_z, close, atr14_pct, liquid


_SEC_CACHE: dict[str, object] = {"ind": None}


def preload_sec_cache(full_data) -> bool:
    """Descarga fundamentales SEC point-in-time UNA sola vez en memoria."""
    if not HAS_QNT_FUND or qnfund is None:
        return False
    try:
        available = set(qnfund.get_standard_indicator_names())
        wanted = [
            "assets",
            "liabilities",
            "equity",
            "net_income",
            "operating_income",
            "total_revenue",
            "sales",
            "revenues",
            "operating_cash_flow",
            "cash_flow_from_operating_activities",
        ]
        chosen = [name for name in wanted if name in available]
        if not chosen:
            return False
        _SEC_CACHE["ind"] = qnfund.load_indicators_for(full_data, indicator_names=chosen)
        return True
    except Exception:
        return False


def _load_sec_fundamentals_pit(data, close: pd.DataFrame) -> dict[str, pd.DataFrame]:
    """Carga indicadores SEC point-in-time oficiales recortados causalmente a cutoff_dt."""
    out: dict[str, pd.DataFrame] = {}
    if not HAS_QNT_FUND or qnfund is None:
        return out
    try:
        ind = _SEC_CACHE.get("ind")
        if ind is None:
            available = set(qnfund.get_standard_indicator_names())
            wanted = [
                "assets",
                "liabilities",
                "equity",
                "net_income",
                "operating_income",
                "total_revenue",
                "sales",
                "revenues",
                "operating_cash_flow",
                "cash_flow_from_operating_activities",
            ]
            chosen = [name for name in wanted if name in available]
            if not chosen:
                return out
            ind = qnfund.load_indicators_for(data, indicator_names=chosen)

        cutoff_dt = close.index.max()

        def _get(names: list[str]) -> pd.DataFrame | None:
            for nm in names:
                if nm in ind.coords["field"].values:
                    df = ind.sel(field=nm).to_pandas().astype(float).sort_index()
                    df = df.loc[:cutoff_dt]
                    return df.reindex(columns=close.columns).reindex(close.index, method="ffill")
            return None

        assets = _get(["assets"])
        liab = _get(["liabilities"])
        equity = _get(["equity"])
        net_inc = _get(["net_income"])
        op_inc = _get(["operating_income"])
        rev = _get(["total_revenue", "revenues", "sales"])
        ocf = _get(["operating_cash_flow", "cash_flow_from_operating_activities"])

        if net_inc is not None and equity is not None:
            out["sec_roe"] = net_inc / equity.where(equity > 0)
        if net_inc is not None and assets is not None:
            out["sec_roa"] = net_inc / assets.where(assets > 0)
        if op_inc is not None and rev is not None:
            out["sec_op_margin"] = op_inc / rev.where(rev > 0)
        if net_inc is not None and rev is not None:
            out["sec_net_margin"] = net_inc / rev.where(rev > 0)
        if liab is not None and assets is not None:
            out["sec_leverage"] = liab / assets.where(assets > 0)
        if ocf is not None and assets is not None:
            out["sec_ocf_to_assets"] = ocf / assets.where(assets > 0)
        if rev is not None:
            out["sec_rev_growth_yoy"] = rev / rev.shift(252).where(rev.shift(252) > 0) - 1.0
        if op_inc is not None:
            out["sec_ebit_growth_yoy"] = op_inc / op_inc.shift(252).where(op_inc.shift(252) > 0) - 1.0
    except Exception:
        return {}
    return out


# =============================================================================
# 2. FILTROS ECONOMÉTRICOS NO LINEALES M5 (v1.4: HAMILTON, EVT/GPD, HDR, GIRF)
# =============================================================================
def _resolver_gls_asar(
    r_cur: np.ndarray,
    r_lag: np.ndarray,
    s_lag: np.ndarray,
    weights: np.ndarray,
    ridge: float = 1e-6,
    phi_clip: float = 0.45,
) -> tuple[float, float, float]:
    """M-step exacto GLS (3x3) para [mu_k, phi_k+, phi_k-] de la Ec. 2.1 de M5."""
    X = np.column_stack([np.ones_like(r_lag), r_lag * s_lag, r_lag * (1.0 - s_lag)])
    Xw = X * weights[:, None]
    XtWX = Xw.T @ X + ridge * np.eye(3)
    XtWy = Xw.T @ r_cur
    try:
        beta = np.linalg.solve(XtWX, XtWy)
    except np.linalg.LinAlgError:
        beta = np.array([float(np.average(r_cur, weights=np.maximum(weights, 1e-12))), 0.0, 0.0])
    mu = float(np.clip(beta[0], -0.02, 0.02))
    phi_pos = float(np.clip(beta[1], -phi_clip, phi_clip))
    phi_neg = float(np.clip(beta[2], -phi_clip, phi_clip))
    return mu, phi_pos, phi_neg


def _estimar_ms_asar_hamilton(retornos: np.ndarray, max_iter_em: int = 25) -> dict[str, object]:
    """
    Filtro acoplado MS-AR(1) + asAR/SETAR-Leverage (2 estados) vía EM Hamilton/Kim.
    Estado 0 = baja volatilidad (calma); Estado 1 = alta volatilidad (estrés).
    """
    r_full = np.asarray(retornos, dtype=float)
    r_full = r_full[np.isfinite(r_full)]
    if len(r_full) < 60:
        return {"xi_stress": 0.0, "p11_stress": 0.5, "mu": np.zeros(2), "phi_pos": np.zeros(2), "phi_neg": np.zeros(2), "sig_pos": np.full(2, 0.01), "sig_neg": np.full(2, 0.01)}

    r_lag = r_full[:-1]
    r_cur = r_full[1:]
    s_lag = (r_lag > 0.0).astype(float)
    T = len(r_cur)

    sig_min, sig_max = 0.002, 0.08
    vol21 = pd.Series(r_cur).rolling(21, min_periods=5).std().bfill().ffill().values
    med_v = float(np.median(vol21))
    est_init = (vol21 > med_v).astype(int)

    mu = np.zeros(2)
    phi_pos = np.zeros(2)
    phi_neg = np.zeros(2)
    sig_pos = np.zeros(2)
    sig_neg = np.zeros(2)

    for k in range(2):
        mk = est_init == k
        if np.sum(mk) < 15:
            mk = np.ones(T, dtype=bool)
        rk, sk = r_cur[mk], s_lag[mk]
        mu[k] = float(np.mean(rk))
        sig_all = float(np.clip(np.std(rk, ddof=1), sig_min, sig_max))
        sp = float(np.std(rk[sk == 1], ddof=1)) if np.sum(sk == 1) >= 10 else sig_all
        sn = float(np.std(rk[sk == 0], ddof=1)) if np.sum(sk == 0) >= 10 else sig_all
        sig_pos[k] = float(np.clip(sp, sig_min, sig_max))
        sig_neg[k] = float(np.clip(sn, sig_min, sig_max))

    P = np.array([[0.95, 0.05], [0.05, 0.95]], dtype=float)
    pi0 = np.array([0.5, 0.5], dtype=float)
    prev_ll = -np.inf
    alpha_filt = np.full((T, 2), 0.5)

    for _ in range(max_iter_em):
        m_mat = np.empty((T, 2), dtype=float)
        s_mat = np.empty((T, 2), dtype=float)
        for k in range(2):
            m_mat[:, k] = mu[k] + phi_pos[k] * r_lag * s_lag + phi_neg[k] * r_lag * (1.0 - s_lag)
            s_mat[:, k] = np.clip(sig_pos[k] * s_lag + sig_neg[k] * (1.0 - s_lag), sig_min, sig_max)

        var_mat = s_mat ** 2
        logB = -0.5 * (np.log(2.0 * np.pi * var_mat) + ((r_cur[:, None] - m_mat) ** 2) / var_mat)
        logB_max = np.max(logB, axis=1, keepdims=True)
        B = np.exp(logB - logB_max)

        alpha = np.zeros((T, 2))
        c = np.zeros(T)
        a0 = pi0 * B[0]
        c[0] = max(float(np.sum(a0)), 1e-300)
        alpha[0] = a0 / c[0]
        for t in range(1, T):
            at = (alpha[t - 1] @ P) * B[t]
            ct = max(float(np.sum(at)), 1e-300)
            c[t] = ct
            alpha[t] = at / ct

        log_lik = float(np.sum(np.log(c) + logB_max[:, 0]))

        beta = np.ones((T, 2))
        for t in range(T - 2, -1, -1):
            beta[t] = (P @ (B[t + 1] * beta[t + 1])) / c[t + 1]

        gamma = alpha * beta
        gs = gamma.sum(axis=1, keepdims=True)
        gamma = np.where(gs > 0, gamma / np.maximum(gs, 1e-300), 0.5)
        if np.any(gamma.sum(axis=0) < 12.0):
            break

        # M-step vectorizado de transiciones (suavizado Laplace alpha=0.5)
        num = (alpha[:-1, :, None] * P[None, :, :]) * (B[1:] * beta[1:])[:, None, :]
        den = np.sum(num, axis=(1, 2), keepdims=True)
        xi_sum = np.sum(np.where(den > 0, num / np.maximum(den, 1e-300), 0.0), axis=0)
        P = xi_sum + 0.5
        P = P / P.sum(axis=1, keepdims=True)
        pi0 = np.clip(gamma[0], 1e-6, 1.0)
        pi0 /= pi0.sum()

        for k in range(2):
            gk = gamma[:, k]
            vk = var_mat[:, k]
            mu[k], phi_pos[k], phi_neg[k] = _resolver_gls_asar(
                r_cur, r_lag, s_lag, gk / np.maximum(vk, 1e-10)
            )
            resid = r_cur - (mu[k] + phi_pos[k] * r_lag * s_lag + phi_neg[k] * r_lag * (1.0 - s_lag))
            var_all = float(np.sum(gk * resid * resid) / max(float(np.sum(gk)), 1e-6))
            wp = gk * s_lag
            wn = gk * (1.0 - s_lag)
            vp = float(np.sum(wp * resid * resid) / max(float(np.sum(wp)), 1e-6)) if np.sum(wp) >= 10.0 else var_all
            vn = float(np.sum(wn * resid * resid) / max(float(np.sum(wn)), 1e-6)) if np.sum(wn) >= 10.0 else var_all
            sig_pos[k] = float(np.clip(math.sqrt(max(vp, 1e-10)), sig_min, sig_max))
            sig_neg[k] = float(np.clip(math.sqrt(max(vn, 1e-10)), sig_min, sig_max))

        alpha_filt = alpha
        if abs(log_lik - prev_ll) < 1e-4 * (1.0 + abs(prev_ll)):
            break
        prev_ll = log_lik

    sig_bar = 0.5 * (sig_pos + sig_neg)
    orden = np.argsort(sig_bar)  # 0 = baja vol, 1 = alta vol (estrés)
    P = P[np.ix_(orden, orden)]
    xi_T = alpha_filt[-1, orden]
    xi_T = xi_T / max(float(np.sum(xi_T)), 1e-12)

    return {
        "xi_stress": float(np.clip(xi_T[1], 0.0, 1.0)),
        "p11_stress": float(np.clip(P[1, 1], 0.0, 1.0)),
        "mu": mu[orden],
        "phi_pos": phi_pos[orden],
        "phi_neg": phi_neg[orden],
        "sig_pos": sig_pos[orden],
        "sig_neg": sig_neg[orden],
        "P": P,
        "xi_T": xi_T,
    }


def _ajustar_evt_gpd_es(perdidas_atr: np.ndarray, q: float = EVT_QUANTILE, min_excesos: int = 12) -> float:
    """Ajusta GPD sobre excesos Y = L - u vía momentos robustos (Hosking–Wallis, M5)."""
    L = np.asarray(perdidas_atr, dtype=float)
    L = L[np.isfinite(L) & (L >= 0.0)]
    if len(L) < 40:
        return float(np.quantile(L, 0.95)) if len(L) > 5 else 2.5

    q_u = float(q)
    u = float(np.quantile(L, q_u))
    excesos = L[L > u] - u
    if len(excesos) < min_excesos and q_u > 0.90:
        q_u = 0.90
        u = float(np.quantile(L, q_u))
        excesos = L[L > u] - u

    if len(excesos) < 6:
        return float(np.mean(L[L >= u])) if np.any(L >= u) else max(u, 1.5)

    es_emp = float(u + np.mean(excesos))
    m = float(np.mean(excesos))
    s2 = float(np.var(excesos, ddof=1))
    if s2 > 1e-12:
        xi = float(np.clip(0.5 * (1.0 - (m * m) / s2), -0.35, 0.55))
        beta = float(max(0.5 * m * (1.0 + (m * m) / s2), 1e-6))
    else:
        xi, beta = 0.0, max(m, 1e-6)

    if xi < 0.90:
        es_gpd = float(u + beta / (1.0 - xi))
        if not np.isfinite(es_gpd) or es_gpd < u or es_gpd > 2.5 * es_emp:
            es_gpd = es_emp
    else:
        es_gpd = es_emp
    return max(es_gpd, 0.5)


def _calcular_hdr_modos(muestra: np.ndarray, alpha: float = 0.80, n_grid: int = 96) -> int:
    """Detecta cantidad de modos en HDR_alpha de Hyndman (1996) vía KDE gaussiano."""
    x = np.asarray(muestra, dtype=float)
    x = x[np.isfinite(x)]
    if len(x) < 30:
        return 1
    std = float(np.std(x, ddof=1))
    if std < 1e-8:
        return 1
    iqr = float(np.percentile(x, 75) - np.percentile(x, 25))
    bw = 0.9 * min(std, iqr / 1.34) * (len(x) ** -0.2) if iqr > 1e-12 else 1.06 * std * (len(x) ** -0.2)
    bw = max(bw, std * 0.12, 1e-6)

    lo = float(np.percentile(x, 1.0) - 1.5 * bw)
    hi = float(np.percentile(x, 99.0) + 1.5 * bw)
    if hi <= lo:
        return 1
    grid = np.linspace(lo, hi, int(n_grid))
    u = (grid[:, None] - x[None, :]) / bw
    dens = np.mean(np.exp(-0.5 * u * u), axis=1) / (bw * math.sqrt(2.0 * math.pi))
    dx = float(grid[1] - grid[0])
    area = float(np.sum(dens) * dx)
    if area <= 0.0:
        return 1
    dens /= area

    order = np.argsort(dens)[::-1]
    cdf_d = np.cumsum(dens[order]) * dx
    k_cut = min(int(np.searchsorted(cdf_d, float(alpha))), len(order) - 1)
    g_alpha = float(dens[order[k_cut]])

    in_hdr = dens >= g_alpha
    n_modos = 0
    en_seg = False
    ini = 0
    for i, flag in enumerate(in_hdr):
        if flag and not en_seg:
            en_seg = True
            ini = i
        elif not flag and en_seg:
            en_seg = False
            if float(np.sum(dens[ini:i]) * dx) >= 0.05:
                n_modos += 1
    if en_seg and float(np.sum(dens[ini:]) * dx) >= 0.05:
        n_modos += 1
    return max(n_modos, 1)


def _girf_neg_amplification(rets: np.ndarray) -> bool:
    """Evalúa vía asAR/SETAR (GLS) si un choque negativo se amplifica (persistencia bajista)."""
    r = np.asarray(rets, dtype=float)
    r = r[np.isfinite(r)]
    if len(r) < 50:
        return False
    r_lag, r_cur = r[:-1], r[1:]
    s_lag = (r_lag > 0.0).astype(float)
    _, phi_pos, phi_neg = _resolver_gls_asar(r_cur, r_lag, s_lag, np.ones_like(r_cur), ridge=1e-4)
    # Propagación determinista de choque de -1 sigma durante 3 días en rama negativa
    if phi_neg <= 0.08:
        return False
    resp = 1.0 + phi_neg + phi_neg * phi_neg
    return bool(resp > 1.12 and phi_neg > phi_pos + 0.05)


def _compute_m5_tail_caps(
    rets_sel: np.ndarray,
    atr_sel: np.ndarray,
    ub_base: float,
) -> np.ndarray:
    """Calcula topes individuales u_eff[i] integrando EVT/GPD ES, HDR bimodal y GIRF (Ec. 3.4)."""
    k = rets_sel.shape[1]
    u_eff = np.full(k, float(ub_base), dtype=float)
    for i in range(k):
        ri = rets_sel[:, i]
        ai = max(float(atr_sel[i]), 1e-4)
        # 1. EVT/GPD Expected Shortfall en unidades de ATR(14)
        losses_atr = np.maximum(-ri, 0.0) / ai
        es_gpd_atr = _ajustar_evt_gpd_es(losses_atr, q=EVT_QUANTILE, min_excesos=10)
        rc_pct = max(es_gpd_atr * ai, 0.005)
        u_evt = float(np.clip(EVT_LOSS_BUDGET / rc_pct, 0.02, ub_base))

        # 2. HDR de Hyndman: penalizar retornos bimodales / saltos de régimen
        n_modos = _calcular_hdr_modos(ri, alpha=0.80, n_grid=96)
        u_hdr = ub_base * (HDR_BIMODAL_PENALTY if n_modos > 1 else 1.0)

        # 3. GIRF asAR: penalizar amplificación de choques bajistas
        u_girf = ub_base * (GIRF_NEG_PENALTY if _girf_neg_amplification(ri) else 1.0)

        u_eff[i] = min(ub_base, u_evt, u_hdr, u_girf)
    return u_eff


# =============================================================================
# 3. ENSAMBLE STACKING MULTI-FAMILIA CON OUT-OF-FOLD PURGED CV
# =============================================================================
def _make_base_models(seed: int = RANDOM_SEED):
    m_ridge = make_pipeline(
        StandardScaler(),
        Ridge(alpha=50.0),
    )
    if MODEL_MODE == "ridge":
        return [("ridge", m_ridge)]
    m_gbr = HistGradientBoostingRegressor(
        max_iter=80,
        max_depth=3,
        max_leaf_nodes=8,
        min_samples_leaf=80,
        learning_rate=0.03,
        l2_regularization=5.0,
        random_state=seed,
    )
    m_mlp = make_pipeline(
        StandardScaler(),
        MLPRegressor(
            hidden_layer_sizes=(16, 8),
            alpha=2.0,
            learning_rate_init=0.003,
            max_iter=150,
            early_stopping=True,
            n_iter_no_change=10,
            random_state=seed,
        ),
    )
    return [("ridge", m_ridge), ("gbr", m_gbr), ("mlp", m_mlp)]


def _build_training_matrix(
    features_z: dict[str, pd.DataFrame],
    close: pd.DataFrame,
    liquid: pd.DataFrame,
    horizon: int = HORIZON_DAYS,
) -> tuple[np.ndarray, np.ndarray, np.ndarray, list[str]]:
    feat_names = list(features_z.keys())
    dates = close.index
    if len(dates) <= horizon + 60:
        return np.empty((0, len(feat_names))), np.empty(0), np.empty(0, dtype=int), feat_names

    end_idx = len(dates) - 1 - horizon
    start_idx = max(60, end_idx - TRAIN_WINDOW_DAYS)

    vol20 = np.log(close.where(close > 0) / close.shift(1).where(close.shift(1) > 0)).rolling(20).std()
    fwd_ret = close.shift(-horizon) / close - 1.0
    fwd_voladj = fwd_ret / (vol20 * np.sqrt(horizon)).replace(0.0, np.nan)
    target_df = fwd_voladj.sub(fwd_voladj.where(liquid).median(axis=1), axis=0).clip(-3.0, 3.0)

    X_blocks, y_blocks, d_blocks = [], [], []
    for t_idx in range(start_idx, end_idx + 1, 5):
        liq_row = liquid.iloc[t_idx].values
        y_row = target_df.iloc[t_idx].values
        mat = np.column_stack([features_z[f].iloc[t_idx].values for f in feat_names])

        valid = liq_row & np.isfinite(y_row) & np.all(np.isfinite(mat), axis=1)
        if np.sum(valid) < 15:
            continue
        X_blocks.append(mat[valid])
        y_blocks.append(y_row[valid])
        d_blocks.append(np.full(int(np.sum(valid)), t_idx, dtype=int))

    if not X_blocks:
        return np.empty((0, len(feat_names))), np.empty(0), np.empty(0, dtype=int), feat_names

    return (
        np.vstack(X_blocks),
        np.concatenate(y_blocks),
        np.concatenate(d_blocks),
        feat_names,
    )


def _fit_purged_stacking(X: np.ndarray, y: np.ndarray, date_idx: np.ndarray):
    unique_dates = np.sort(np.unique(date_idx))
    base_spec = _make_base_models(RANDOM_SEED)
    n_models = len(base_spec)
    if n_models == 1:
        _, only_mdl = base_spec[0]
        only_mdl.fit(X, y)
        return base_spec, np.array([1.0], dtype=float)
    default_weights = np.full(n_models, 1.0 / n_models, dtype=float)

    if len(unique_dates) >= 24:
        oof_preds = []
        oof_y = []
        fold_edges = np.linspace(int(len(unique_dates) * 0.4), len(unique_dates), N_OOF_SPLITS + 1, dtype=int)

        for k in range(N_OOF_SPLITS):
            val_start_date = unique_dates[min(fold_edges[k], len(unique_dates) - 1)]
            val_end_date = unique_dates[min(fold_edges[k + 1] - 1, len(unique_dates) - 1)]
            train_mask = date_idx <= (val_start_date - PURGE_DAYS)
            val_mask = (date_idx >= val_start_date) & (date_idx <= val_end_date)

            if np.sum(train_mask) < 200 or np.sum(val_mask) < 40:
                continue

            fold_models = _make_base_models(RANDOM_SEED + k)
            preds_k = []
            for _, mdl in fold_models:
                mdl.fit(X[train_mask], y[train_mask])
                preds_k.append(mdl.predict(X[val_mask]))
            oof_preds.append(np.column_stack(preds_k))
            oof_y.append(y[val_mask])

        if oof_preds:
            P_oof = np.vstack(oof_preds)
            y_oof = np.concatenate(oof_y)
            meta = Ridge(alpha=10.0, positive=True, fit_intercept=False)
            meta.fit(P_oof, y_oof)
            raw_w = np.maximum(meta.coef_, 0.0)
            if float(np.sum(raw_w)) > 1e-6:
                learned_w = raw_w / np.sum(raw_w)
                meta_weights = 0.5 * learned_w + 0.5 * default_weights
            else:
                meta_weights = default_weights
        else:
            meta_weights = default_weights
    else:
        meta_weights = default_weights

    final_models = _make_base_models(RANDOM_SEED)
    for _, mdl in final_models:
        mdl.fit(X, y)

    return final_models, meta_weights


# =============================================================================
# 4. CONSTRUCCIÓN DE PORTAFOLIO M6 (LEDOIT-WOLF, GVB F-TEST, REF ELÍPTICO, d2)
# =============================================================================
def _ledoit_wolf_const_corr(X: np.ndarray) -> np.ndarray:
    T, N = X.shape
    Xc = X - np.mean(X, axis=0, keepdims=True)
    S = (Xc.T @ Xc) / max(T, 1)
    var = np.maximum(np.diag(S), 1e-10)
    sd = np.sqrt(var)
    corr = S / np.outer(sd, sd)
    r_bar = float(np.clip((np.sum(corr) - N) / max(N * (N - 1), 1), -0.5, 0.99))
    F = r_bar * np.outer(sd, sd)
    np.fill_diagonal(F, var)
    Xc2 = Xc ** 2
    phi_mat = (Xc2.T @ Xc2) / max(T, 1) - S ** 2
    phi_hat = float(np.sum(np.maximum(phi_mat, 0.0)))
    gamma_hat = float(np.sum((F - S) ** 2))
    delta = float(np.clip((phi_hat / max(T, 1)) / max(gamma_hat, 1e-12), 0.0, 1.0))
    Sigma = 0.5 * ((1.0 - delta) * S + delta * F + ((1.0 - delta) * S + delta * F).T)
    eig_min = float(np.min(np.linalg.eigvalsh(Sigma)))
    if eig_min < 1e-8:
        Sigma += np.eye(N) * (1e-7 - eig_min)
    return Sigma


def _estimate_cov_rmt(X: np.ndarray) -> np.ndarray:
    """Limpieza espectral de covarianza vía Marčenko–Pastur (RMT) preservando traza."""
    T, N = X.shape
    Xc = X - np.mean(X, axis=0, keepdims=True)
    S = (Xc.T @ Xc) / max(T, 1)
    sd = np.sqrt(np.maximum(np.diag(S), 1e-10))
    corr = np.clip(S / np.outer(sd, sd), -1.0, 1.0)
    corr = 0.5 * (corr + corr.T)
    eigvals, eigvecs = np.linalg.eigh(corr)
    q = max(float(T) / max(float(N), 1.0), 1.05)
    lam_max = (1.0 + np.sqrt(1.0 / q)) ** 2
    noise_mask = eigvals <= lam_max
    if np.any(noise_mask) and np.sum(~noise_mask) >= 1:
        noise_mean = float(np.mean(eigvals[noise_mask]))
        eigvals_clean = np.where(noise_mask, max(noise_mean, 1e-4), eigvals)
    else:
        eigvals_clean = np.maximum(eigvals, 1e-4)
    # Rescalar para mantener la traza original (N)
    eigvals_clean *= float(N) / max(float(np.sum(eigvals_clean)), 1e-8)
    corr_clean = (eigvecs * eigvals_clean) @ eigvecs.T
    d_inv = 1.0 / np.sqrt(np.maximum(np.diag(corr_clean), 1e-10))
    corr_clean = corr_clean * np.outer(d_inv, d_inv)
    Sigma = corr_clean * np.outer(sd, sd)
    Sigma = 0.5 * (Sigma + Sigma.T)
    eig_min = float(np.min(np.linalg.eigvalsh(Sigma)))
    if eig_min < 1e-8:
        Sigma += np.eye(N) * (1e-7 - eig_min)
    return Sigma


def _estimate_cov_tyler(X: np.ndarray, shrink: float = 0.15, max_iter: int = 40) -> np.ndarray:
    """M-estimador de Tyler regularizado (robusto a colas pesadas / outliers elípticos)."""
    T, N = X.shape
    Xc = X - np.mean(X, axis=0, keepdims=True)
    S_sample = (Xc.T @ Xc) / max(T, 1)
    scale_tr = max(float(np.trace(S_sample)) / max(N, 1), 1e-10)
    eye = np.eye(N, dtype=float)
    M = S_sample / scale_tr + 1e-4 * eye
    M = M / max(float(np.trace(M)) / max(N, 1), 1e-10)
    for _ in range(max_iter):
        try:
            Minv = np.linalg.inv(M)
        except np.linalg.LinAlgError:
            Minv = np.linalg.pinv(M)
        quad = np.einsum("ij,jk,ik->i", Xc, Minv, Xc)
        w = float(N) / np.maximum(quad, 1e-10)
        M_new = (Xc.T * w) @ Xc / max(T, 1)
        M_new = (1.0 - shrink) * M_new + shrink * eye
        M_new = 0.5 * (M_new + M_new.T)
        M_new = M_new / max(float(np.trace(M_new)) / max(N, 1), 1e-10)
        if float(np.linalg.norm(M_new - M)) < 1e-5:
            M = M_new
            break
        M = M_new
    # Rescalar varianzas marginales a escala robusta (MAD/std acotada)
    target_var = np.maximum(np.diag(S_sample), 1e-10)
    d_m = np.sqrt(np.maximum(np.diag(M), 1e-10))
    corr_t = np.clip(M / np.outer(d_m, d_m), -1.0, 1.0)
    sd = np.sqrt(target_var)
    Sigma = corr_t * np.outer(sd, sd)
    Sigma = 0.5 * (Sigma + Sigma.T)
    eig_min = float(np.min(np.linalg.eigvalsh(Sigma)))
    if eig_min < 1e-8:
        Sigma += np.eye(N) * (1e-7 - eig_min)
    return Sigma


def _estimate_cov(X: np.ndarray) -> np.ndarray:
    """Despachador causal de estimador de covarianza (M6 multi-plataforma)."""
    mode = str(COV_ESTIMATOR).lower()
    if mode == "rmt":
        return _estimate_cov_rmt(X)
    if mode == "tyler":
        return _estimate_cov_tyler(X)
    return _ledoit_wolf_const_corr(X)


def _solve_hrp(Sigma: np.ndarray, ub: float | np.ndarray, target_sum: float = 1.0) -> np.ndarray:
    """Hierarchical Risk Parity (López de Prado) sin invertir la matriz de covarianza."""
    N = Sigma.shape[0]
    if N <= 1:
        return np.array([target_sum], dtype=float)
    sd = np.sqrt(np.maximum(np.diag(Sigma), 1e-10))
    corr = np.clip(Sigma / np.outer(sd, sd), -1.0, 1.0)
    dist = np.sqrt(np.maximum(0.5 * (1.0 - corr), 0.0))
    np.fill_diagonal(dist, 0.0)

    # Clustering aglomerativo single-linkage puro NumPy para mantener orden cuasi-diagonal
    clusters: list[list[int]] = [[i] for i in range(N)]
    while len(clusters) > 1:
        best_d = 1e9
        best_pair = (0, 1)
        for i in range(len(clusters)):
            for j in range(i + 1, len(clusters)):
                d_ij = float(np.min(dist[np.ix_(clusters[i], clusters[j])]))
                if d_ij < best_d:
                    best_d = d_ij
                    best_pair = (i, j)
        a, b = best_pair
        merged = clusters[a] + clusters[b]
        clusters = [c for idx_c, c in enumerate(clusters) if idx_c not in (a, b)]
        clusters.append(merged)
    order = clusters[0]

    # Bisección recursiva usando varianza inversa-varianza (IVP) de cada sub-clúster
    w = np.ones(N, dtype=float)
    queue: list[list[int]] = [order]
    while queue:
        sub = queue.pop(0)
        if len(sub) <= 1:
            continue
        mid = len(sub) // 2
        left, right = sub[:mid], sub[mid:]

        def _cluster_var(idxs: list[int]) -> float:
            sub_cov = Sigma[np.ix_(idxs, idxs)]
            ivp = 1.0 / np.maximum(np.diag(sub_cov), 1e-10)
            ivp = ivp / np.sum(ivp)
            return float(ivp @ sub_cov @ ivp)

        vl = _cluster_var(left)
        vr = _cluster_var(right)
        alpha = 1.0 - vl / max(vl + vr, 1e-12)
        w[left] *= alpha
        w[right] *= (1.0 - alpha)
        queue.append(left)
        queue.append(right)

    w = (w / max(float(np.sum(w)), 1e-12)) * target_sum
    return _proj_boxed_simplex(w, ub=ub, target_sum=target_sum)


def _solve_erc(Sigma: np.ndarray, ub: float | np.ndarray, target_sum: float = 1.0, max_iter: int = 200) -> np.ndarray:
    """Equal Risk Contribution (Risk Parity) vía punto fijo amortiguado."""
    N = Sigma.shape[0]
    if N <= 1:
        return np.array([target_sum], dtype=float)
    sd = np.sqrt(np.maximum(np.diag(Sigma), 1e-10))
    w = (1.0 / sd)
    w = w / np.sum(w)
    for _ in range(max_iter):
        Sw = Sigma @ w
        port_var = max(float(w @ Sw), 1e-12)
        rc = w * Sw
        target_rc = port_var / float(N)
        ratio = np.sqrt(np.clip(target_rc / np.maximum(rc, 1e-12), 0.25, 4.0))
        w_new = w * ratio
        w_new = w_new / np.sum(w_new)
        if float(np.linalg.norm(w_new - w)) < 1e-6:
            w = w_new
            break
        w = 0.5 * w + 0.5 * w_new
    return _proj_boxed_simplex(w * target_sum, ub=ub, target_sum=target_sum)


def _solve_mean_cvar(
    rets: np.ndarray,
    mu_h: np.ndarray,
    ub: float | np.ndarray,
    target_sum: float = 1.0,
    alpha: float = 0.95,
    risk_aversion: float = 3.0,
    max_iter: int = 120,
) -> np.ndarray:
    """Mean-CVaR (Rockafellar-Uryasev) vía subgradiente proyectado en simplex acotado."""
    T, N = rets.shape
    w = np.full(N, target_sum / max(N, 1), dtype=float)
    w = _proj_boxed_simplex(w, ub=ub, target_sum=target_sum)
    tail_frac = max(1.0 - alpha, 0.01)
    best_w = w.copy()
    best_obj = -1e18
    for it in range(max_iter):
        port_r = rets @ w
        losses = -port_r
        var_q = float(np.quantile(losses, alpha))
        tail_mask = losses >= var_q
        if not np.any(tail_mask):
            tail_mask[int(np.argmax(losses))] = True
        cvar = var_q + float(np.sum(np.maximum(losses - var_q, 0.0))) / (tail_frac * max(T, 1))
        grad_cvar = -np.mean(rets[tail_mask], axis=0)
        obj = float(mu_h @ w) - risk_aversion * cvar * np.sqrt(HORIZON_DAYS)
        if obj > best_obj:
            best_obj = obj
            best_w = w.copy()
        step = 0.15 / np.sqrt(it + 1.0)
        grad_obj = mu_h - risk_aversion * np.sqrt(HORIZON_DAYS) * grad_cvar
        w = _proj_boxed_simplex(w + step * grad_obj, ub=ub, target_sum=target_sum)
    return best_w


def _solve_mean_cdar(
    rets: np.ndarray,
    mu_h: np.ndarray,
    ub: float | np.ndarray,
    target_sum: float = 1.0,
    alpha: float = 0.95,
    risk_aversion: float = 3.0,
    max_iter: int = 80,
) -> np.ndarray:
    """Mean-CDaR (Conditional Drawdown at Risk) vía subgradiente proyectado causal."""
    T, N = rets.shape
    w = np.full(N, target_sum / max(N, 1), dtype=float)
    w = _proj_boxed_simplex(w, ub=ub, target_sum=target_sum)
    best_w = w.copy()
    best_obj = -1e18
    for it in range(max_iter):
        cum_r = np.cumsum(rets @ w)
        peaks = np.maximum.accumulate(cum_r)
        peak_idx = np.zeros(T, dtype=int)
        cur_p = 0
        for t in range(T):
            if cum_r[t] >= cum_r[cur_p]:
                cur_p = t
            peak_idx[t] = cur_p
        dds = peaks - cum_r
        q_dd = float(np.quantile(dds, alpha))
        tail_t = np.where(dds >= q_dd)[0]
        if len(tail_t) == 0:
            tail_t = np.array([int(np.argmax(dds))])
        cdar = float(np.mean(dds[tail_t]))
        grad_dd = np.zeros(N, dtype=float)
        for t in tail_t:
            p_t = peak_idx[t]
            if t > p_t:
                grad_dd -= np.sum(rets[p_t + 1 : t + 1], axis=0)
        grad_dd /= float(len(tail_t))
        obj = float(mu_h @ w) - risk_aversion * cdar
        if obj > best_obj:
            best_obj = obj
            best_w = w.copy()
        step = 0.12 / np.sqrt(it + 1.0)
        w = _proj_boxed_simplex(w + step * (mu_h - risk_aversion * grad_dd), ub=ub, target_sum=target_sum)
    return best_w


def _solve_black_litterman(
    Sigma_h: np.ndarray,
    mu_views: np.ndarray,
    w_prior: np.ndarray,
    risk_aversion: float = 3.0,
    tau: float = 0.05,
) -> np.ndarray:
    """Retornos posteriores de Black-Litterman combinando prior de equilibrio y vistas ML."""
    N = len(mu_views)
    pi = risk_aversion * (Sigma_h @ w_prior)
    tauS = max(tau, 1e-4) * Sigma_h
    Omega = np.diag(np.maximum(np.diag(tauS), 1e-6))
    try:
        tauS_inv = np.linalg.inv(tauS)
        O_inv = np.linalg.inv(Omega)
        mu_bl = np.linalg.solve(tauS_inv + O_inv, tauS_inv @ pi + O_inv @ mu_views)
    except np.linalg.LinAlgError:
        mu_bl = 0.5 * pi + 0.5 * mu_views
    return mu_bl


def _portfolio_enb(w: np.ndarray, Sigma: np.ndarray) -> float:
    """Effective Number of Bets (ENB) vía descomposición espectral de contribución al riesgo."""
    eigvals, eigvecs = np.linalg.eigh(Sigma)
    eigvals = np.maximum(eigvals, 1e-12)
    port_var = max(float(w @ Sigma @ w), 1e-12)
    bet_load = (eigvecs.T @ w)
    p = (bet_load ** 2) * eigvals / port_var
    p = np.maximum(p, 1e-12)
    p = p / np.sum(p)
    return float(np.exp(-np.sum(p * np.log(p))))


def _proj_boxed_simplex(v: np.ndarray, ub: float | np.ndarray, target_sum: float = 1.0) -> np.ndarray:
    """Proyección euclidiana exacta sobre {w : sum(w)=target_sum, 0 <= w_i <= ub_i}."""
    ub_vec = np.full(len(v), float(ub), dtype=float) if np.ndim(ub) == 0 else np.asarray(ub, dtype=float)
    s_ub = float(np.sum(ub_vec))
    ts = float(np.clip(target_sum, 0.0, s_ub))
    if ts <= 1e-12:
        return np.zeros_like(v)
    if abs(ts - s_ub) <= 1e-12:
        return ub_vec.copy()

    lo = float(np.min(v - ub_vec) - 1.0)
    hi = float(np.max(v) + 1.0)
    for _ in range(55):
        mid = 0.5 * (lo + hi)
        w = np.clip(v - mid, 0.0, ub_vec)
        s = float(np.sum(w))
        if abs(s - ts) < 1e-9:
            return w
        if s > ts:
            lo = mid
        else:
            hi = mid
    return np.clip(v - 0.5 * (lo + hi), 0.0, ub_vec)


def _solve_mv_turnover_simplex(
    mu_h: np.ndarray,
    Sigma_h: np.ndarray,
    cost_vec: np.ndarray,
    w_prev_sel: np.ndarray,
    w_init: np.ndarray,
    ub: float | np.ndarray,
    target_sum: float = 1.0,
    risk_aversion: float = 3.0,
    max_iter: int = 100,
) -> np.ndarray:
    """FISTA para utilidad media-varianza con fricción ATR pseudo-Huber en el simplex acotado."""
    n = len(mu_h)
    gamma = max(float(risk_aversion), 0.1)
    eps = 0.005
    trace_avg = float(np.trace(Sigma_h)) / max(n, 1)
    Sigma_reg = Sigma_h + np.eye(n) * (1e-4 * max(trace_avg, 1e-8))
    eig_max = float(np.max(np.linalg.eigvalsh(Sigma_reg)))
    L = max(gamma * eig_max + float(np.max(cost_vec)) / eps, 1e-5)
    step = 1.0 / L

    w = _proj_boxed_simplex(w_init.copy(), ub=ub, target_sum=target_sum)
    z = w.copy()
    t_fista = 1.0

    for _ in range(max_iter):
        diff = z - w_prev_sel
        grad = gamma * (Sigma_reg @ z) - mu_h + cost_vec * (diff / np.sqrt(diff * diff + eps * eps))
        w_next = _proj_boxed_simplex(z - step * grad, ub=ub, target_sum=target_sum)
        if float(np.max(np.abs(w_next - w))) < 1e-6:
            w = w_next
            break
        t_next = 0.5 * (1.0 + np.sqrt(1.0 + 4.0 * t_fista * t_fista))
        z = w_next + ((t_fista - 1.0) / t_next) * (w_next - w)
        w = w_next
        t_fista = t_next

    return w


def _gvb_efficiency_test(rets_sel: np.ndarray, Sigma: np.ndarray, Sigma_inv: np.ndarray) -> tuple[bool, float, float]:
    """
    Matriz Q de Gupta–Varga–Bodnar y prueba F exacta (H0: s = mu' Q mu = 0).
    Retorna: (colapso_gmvp, F_stat, pval_F).
    """
    n_obs, k_act = rets_sel.shape
    ones = np.ones(k_act, dtype=float)
    mu_hat = np.mean(rets_sel, axis=0)
    denom_gmv = max(float(ones @ Sigma_inv @ ones), 1e-12)
    w_gmv = (Sigma_inv @ ones) / denom_gmv
    V_gmv = 1.0 / denom_gmv
    R_gmv = float(mu_hat @ w_gmv)
    theta_gmv_sq = float((R_gmv * R_gmv) / max(V_gmv, 1e-12))

    s_inv_1 = Sigma_inv @ ones
    Q_mat = Sigma_inv - np.outer(s_inv_1, s_inv_1) / denom_gmv
    s_hat = float(max(mu_hat @ Q_mat @ mu_hat, 0.0))

    df1 = k_act - 1
    df2 = n_obs - k_act + 1
    if df2 > 2 and df1 >= 1:
        F_stat = float((df2 / df1) * (s_hat / (1.0 + theta_gmv_sq)))
        pval_F = _f_sf(F_stat, df1, df2)
    else:
        F_stat, pval_F = 0.0, 1.0
    colapso = bool(pval_F >= float(ALPHA_F_TEST))
    return colapso, F_stat, pval_F


def _estimate_elliptical_params(rets_sel: np.ndarray, Sigma: np.ndarray) -> tuple[float, np.ndarray, np.ndarray, np.ndarray]:
    """Calcula (nu_est, std_ind, L_corr, delta_vec) para muestreo t-Student / Skew-t."""
    mu_emp = np.mean(rets_sel, axis=0)
    std_ind = np.sqrt(np.maximum(np.diag(Sigma), 1e-12))
    Z_emp = (rets_sel - mu_emp[None, :]) / std_ind[None, :]
    kurt_exc = float(np.median(np.mean(Z_emp ** 4, axis=0) - 3.0))
    if kurt_exc > 0.25:
        nu_est = float(np.clip(4.0 + 6.0 / kurt_exc, 5.0, 25.0))
    else:
        nu_est = float(NU_DEFAULT_T)

    skew_emp = np.mean(Z_emp ** 3, axis=0)
    delta_vec = np.clip(np.tanh(skew_emp), -0.65, 0.65)
    delta_norm = float(np.linalg.norm(delta_vec))
    if delta_norm > 0.85:
        delta_vec = delta_vec * (0.85 / delta_norm)

    corr_hat = Sigma / np.outer(std_ind, std_ind)
    corr_hat = 0.5 * (corr_hat + corr_hat.T)
    eig_c, vec_c = np.linalg.eigh(corr_hat)
    eig_c = np.maximum(eig_c, 1e-6)
    L_corr = (vec_c * np.sqrt(eig_c)) @ vec_c.T
    return nu_est, std_ind, L_corr, delta_vec


def _simular_muestra_multiv(
    mu: np.ndarray,
    std_ind: np.ndarray,
    L_corr: np.ndarray,
    nu: float,
    delta_v: np.ndarray,
    family: str,
    n: int,
    rng: np.random.Generator,
) -> np.ndarray:
    """Genera muestra (n, k) t-Student elíptica o Skew-t de Azzalini (exacta de M6)."""
    k = len(mu)
    chi2_draws = rng.chisquare(df=nu, size=n)
    scale_t = np.sqrt(nu / np.maximum(chi2_draws, 1e-6))[:, None]
    Z = rng.standard_normal((n, k))

    if family == "skew_t":
        z0 = np.abs(rng.standard_normal((n, 1))) - math.sqrt(2.0 / math.pi)
        rem_scale = np.sqrt(np.maximum(1.0 - delta_v ** 2, 0.10))[None, :]
        eps_skew = z0 * delta_v[None, :] + rem_scale * (Z @ L_corr.T)
        std_eps = np.maximum(eps_skew.std(axis=0, keepdims=True), 1e-6)
        raw = (eps_skew / std_eps) * scale_t
    else:
        raw = (Z @ L_corr.T) * scale_t

    t_norm = math.sqrt(max((nu - 2.0) / nu, 0.25))
    return mu[None, :] + raw * t_norm * std_ind[None, :]


def _run_michaud_ref(
    rets_sel: np.ndarray,
    mu_h: np.ndarray,
    Sigma: np.ndarray,
    cost_vec: np.ndarray,
    w_prev_sel: np.ndarray,
    w_init: np.ndarray,
    ub: float | np.ndarray,
    target_sum: float,
    risk_aversion: float,
    n_boot: int,
    seed: int,
) -> tuple[np.ndarray, np.ndarray]:
    """
    Frontera Eficiente Remuestreada (REF) de Michaud bajo familia elíptica / Skew-t.
    Retorna: (w_ref, W_boot) donde W_boot tiene forma (n_boot, k_act).
    """
    n_obs, k_act = rets_sel.shape
    mu_emp = np.mean(rets_sel, axis=0)
    nu_est, std_ind, L_corr, delta_vec = _estimate_elliptical_params(rets_sel, Sigma)
    rng = np.random.default_rng(seed)

    W_boot = np.zeros((n_boot, k_act), dtype=float)
    sqrt_h = math.sqrt(float(HORIZON_DAYS))
    for b in range(n_boot):
        X_b = _simular_muestra_multiv(
            mu_emp, std_ind, L_corr, nu_est, delta_vec, REF_FAMILY, n_obs, rng
        )
        # Inyectar incertidumbre elíptica alrededor de la señal ML mu_h
        mu_b = np.clip(mu_h + 0.5 * (np.mean(X_b, axis=0) - mu_emp) * sqrt_h, -0.30, 0.30)
        Sigma_b_h = _ledoit_wolf_const_corr(X_b) * float(HORIZON_DAYS)
        W_boot[b] = _solve_mv_turnover_simplex(
            mu_h=mu_b,
            Sigma_h=Sigma_b_h,
            cost_vec=cost_vec,
            w_prev_sel=w_prev_sel,
            w_init=w_init,
            ub=ub,
            target_sum=target_sum,
            risk_aversion=risk_aversion,
            max_iter=65,
        )

    w_ref = _proj_boxed_simplex(np.mean(W_boot, axis=0), ub=ub, target_sum=target_sum)
    return w_ref, W_boot


def _compute_mu_h(mu_raw: np.ndarray, Sigma_h: np.ndarray) -> np.ndarray:
    """Construye el vector de retornos esperados a horizonte HORIZON_DAYS con contracción Grinold-Kahn."""
    sigma_h = np.sqrt(np.maximum(np.diag(Sigma_h), 1e-8))
    mu_std = float(np.std(mu_raw))
    mu_z = (
        np.clip((mu_raw - float(np.mean(mu_raw))) / max(mu_std, 1e-6), -3.0, 3.0)
        if mu_std > 1e-6
        else np.zeros_like(mu_raw)
    )
    return np.clip((0.5 * np.maximum(mu_raw, 0.0) + 0.5 * mu_z) * sigma_h * IC_SCALE, -0.25, 0.25)


def _allocate_m6_m7(
    mu_ml: np.ndarray,
    close_win: np.ndarray,
    atr_pct: np.ndarray,
    liquid_mask: np.ndarray,
    w_prev: np.ndarray | None = None,
    rebalance_id: int = 0,
    regime_liquid_mask: np.ndarray | None = None,
) -> np.ndarray:
    """Asigna pesos con Ledoit-Wolf (M6), fricción ATR (M7) y módulos opcionales v1.4/v1.4.1."""
    n_all = len(mu_ml)
    w_out = np.zeros(n_all, dtype=float)

    # Ventana de covarianza (y eventualmente más larga si Hamilton está activo)
    cov_win = close_win[-COV_LOOKBACK:, :] if close_win.shape[0] > COV_LOOKBACK else close_win
    finite_price = np.all(np.isfinite(cov_win) & (cov_win > 0), axis=0)
    valid = liquid_mask & np.isfinite(mu_ml) & np.isfinite(atr_pct) & finite_price
    idx = np.where(valid)[0]
    if len(idx) < 5:
        return w_out

    # Régimen macro causal de Hamilton MS-AR + asAR/SETAR (M5 v1.4)
    # Usa todo el universo líquido en cada sesión para reducir sesgo de sobrevivencia en mkt_ret.
    gamma_eff = float(RISK_AVERSION)
    target_exposure = 1.0
    if USE_M5_REGIME_GATE and close_win.shape[0] >= 65:
        reg_mask = liquid_mask if regime_liquid_mask is None else regime_liquid_mask
        reg_prices = close_win[-REGIME_LOOKBACK:, :][:, reg_mask]
        reg_prices = np.where(np.isfinite(reg_prices) & (reg_prices > 0), reg_prices, np.nan)
        reg_rets = np.diff(np.log(reg_prices), axis=0)
        with np.errstate(all="ignore"):
            mkt_ret = np.nanmean(reg_rets, axis=1)
        mkt_ret = mkt_ret[np.isfinite(mkt_ret)]
        if len(mkt_ret) >= 60:
            hm = _estimar_ms_asar_hamilton(mkt_ret, max_iter_em=25)
            xi_s = float(hm["xi_stress"])
            p11_s = float(hm["p11_stress"])
            stress_score = float(np.clip(xi_s * (0.5 + 0.5 * p11_s), 0.0, 1.0))
            gamma_eff = float(RISK_AVERSION) * (1.0 + float(REGIME_DEFENSE_MULT) * stress_score)
            min_exp = float(np.clip(MIN_EQUITY_EXPOSURE, 0.25, 1.0))
            target_exposure = 1.0 - (1.0 - min_exp) * stress_score

    has_prev = w_prev is not None and len(w_prev) == n_all and float(np.sum(np.abs(w_prev))) > 0.05

    # Control causal de volatilidad objetivo (v1.4.1 — reduce MaxDD sin lookahead)
    if USE_VOL_TARGET and close_win.shape[0] >= max(22, int(VOL_TARGET_LOOKBACK) + 1):
        vt_win = close_win[-(int(VOL_TARGET_LOOKBACK) + 1) :, :]
        vt_mask = finite_price & (liquid_mask if not has_prev else (liquid_mask | (np.abs(w_prev) > 1e-6)))
        if has_prev:
            w_vt = np.where(vt_mask, np.maximum(w_prev, 0.0), 0.0)
            s_vt = float(np.sum(w_vt))
            if s_vt > 1e-6:
                vt_prices = vt_win[:, vt_mask]
                vt_rets = np.diff(np.log(np.maximum(vt_prices, 1e-8)), axis=0)
                w_norm = w_vt[vt_mask] / s_vt
                port_rets = vt_rets @ w_norm
                port_rets = port_rets[np.isfinite(port_rets)]
                if len(port_rets) >= 20:
                    vol_ann = float(np.std(port_rets, ddof=1) * np.sqrt(252.0))
                    if vol_ann > 1e-6:
                        vt_scale = float(np.clip(float(VOL_TARGET_ANNUAL) / vol_ann, float(VOL_TARGET_MIN_EXP), 1.0))
                        target_exposure = min(target_exposure, vt_scale)
        else:
            vt_prices = vt_win[:, valid]
            vt_rets = np.diff(np.log(np.maximum(vt_prices, 1e-8)), axis=0)
            with np.errstate(all="ignore"):
                mkt_vt = np.nanmean(vt_rets, axis=1)
            mkt_vt = mkt_vt[np.isfinite(mkt_vt)]
            if len(mkt_vt) >= 20:
                vol_ann = float(np.std(mkt_vt, ddof=1) * np.sqrt(252.0))
                if vol_ann > 1e-6:
                    vt_scale = float(np.clip(float(VOL_TARGET_ANNUAL) / vol_ann, float(VOL_TARGET_MIN_EXP), 1.0))
                    target_exposure = min(target_exposure, vt_scale)

    keep_cash_level = bool(USE_M5_REGIME_GATE or USE_M5_TAIL_PENALTY or USE_VOL_TARGET)

    # Compuerta M7: filtrar activos cuya señal no supera fricción estimada relativa
    mu_sub = mu_ml[idx]
    atr_sub = np.maximum(atr_pct[idx], 1e-4)
    expected_ret_21d = np.clip(mu_sub * atr_sub * np.sqrt(HORIZON_DAYS) * IC_SCALE, -0.5, 0.5)
    friction_cost = 0.04 * atr_sub

    score_net = expected_ret_21d - KAPPA_COST * friction_cost
    pos_order = np.argsort(score_net)[::-1]
    keep_local = [k for k in pos_order[:TOP_K_CAP] if score_net[k] > 0.0]

    fallback_gmvp = False
    if len(keep_local) < 5:
        keep_local = list(np.argsort(atr_sub)[: min(TOP_K_CAP, len(idx))])
        fallback_gmvp = True

    sel_idx = idx[keep_local]
    ub_scalar = max(U_MAX, 1.0 / max(len(sel_idx), 1) + 1e-4)
    ones = np.ones(len(sel_idx), dtype=float)
    prices_sel = cov_win[:, sel_idx]
    rets_sel = np.diff(np.log(prices_sel), axis=0)

    # Topes efectivos por activo (EVT/GPD + HDR + GIRF, Ec. 3.4 de M6) si v1.4 tail activo
    if USE_M5_TAIL_PENALTY:
        ub_vec = _compute_m5_tail_caps(rets_sel, atr_pct[sel_idx], ub_base=ub_scalar)
        target_sum = min(target_exposure, float(np.sum(ub_vec)))
    else:
        ub_vec = np.full(len(sel_idx), ub_scalar, dtype=float)
        target_sum = min(target_exposure, float(np.sum(ub_vec)))

    W_boot: np.ndarray | None = None

    if ALLOC_MODE == "top_k_eq" and not fallback_gmvp:
        w_sel = _proj_boxed_simplex(ones / len(sel_idx), ub=ub_vec, target_sum=target_sum)
    else:
        Sigma = _estimate_cov(rets_sel)
        try:
            Sinv = np.linalg.inv(Sigma)
        except np.linalg.LinAlgError:
            Sinv = np.linalg.pinv(Sigma)
        w_gmv = np.maximum(Sinv @ ones, 0.0)
        w_gmv = (w_gmv / np.sum(w_gmv)) * target_sum if float(np.sum(w_gmv)) > 1e-8 else (ones / len(sel_idx)) * target_sum

        # Prueba F exacta de Gupta–Varga–Bodnar (M6 v1.4): usa covarianza MUESTRAL (ddof=1),
        # no la matriz con shrinkage Ledoit-Wolf, para preservar la distribución F exacta.
        colapso_gmvp = False
        if USE_GVB_FTEST and not fallback_gmvp:
            Sigma_sample = np.cov(rets_sel, rowvar=False, ddof=1)
            if Sigma_sample.ndim == 2:
                jitter = 1e-8 * max(float(np.trace(Sigma_sample)) / max(len(sel_idx), 1), 1e-8)
                Sigma_sample_reg = Sigma_sample + np.eye(len(sel_idx)) * jitter
                try:
                    Sinv_sample = np.linalg.inv(Sigma_sample_reg)
                except np.linalg.LinAlgError:
                    Sinv_sample = np.linalg.pinv(Sigma_sample_reg)
                colapso_gmvp, _, _ = _gvb_efficiency_test(rets_sel, Sigma_sample_reg, Sinv_sample)

        if fallback_gmvp or colapso_gmvp:
            w_sel = _proj_boxed_simplex(w_gmv, ub=ub_vec, target_sum=target_sum)
        elif ALLOC_MODE == "hrp":
            w_sel = _solve_hrp(Sigma, ub=ub_vec, target_sum=target_sum)
        elif ALLOC_MODE == "erc":
            w_sel = _solve_erc(Sigma, ub=ub_vec, target_sum=target_sum)
        elif ALLOC_MODE == "cvar":
            Sigma_h = Sigma * float(HORIZON_DAYS)
            mu_h = _compute_mu_h(mu_ml[sel_idx], Sigma_h)
            w_sel = _solve_mean_cvar(
                rets_sel, mu_h, ub=ub_vec, target_sum=target_sum,
                alpha=float(TAIL_ALPHA), risk_aversion=gamma_eff,
            )
        elif ALLOC_MODE == "cdar":
            Sigma_h = Sigma * float(HORIZON_DAYS)
            mu_h = _compute_mu_h(mu_ml[sel_idx], Sigma_h)
            w_sel = _solve_mean_cdar(
                rets_sel, mu_h, ub=ub_vec, target_sum=target_sum,
                alpha=float(TAIL_ALPHA), risk_aversion=gamma_eff,
            )
        elif ALLOC_MODE == "black_litterman":
            Sigma_h = Sigma * float(HORIZON_DAYS)
            mu_views = _compute_mu_h(mu_ml[sel_idx], Sigma_h)
            mu_bl = _solve_black_litterman(
                Sigma_h, mu_views, w_prior=w_gmv / max(float(np.sum(w_gmv)), 1e-8),
                risk_aversion=gamma_eff, tau=float(BL_TAU),
            )
            if has_prev:
                w_prev_sel = np.maximum(w_prev[sel_idx], 0.0)
                cost_vec = float(TURNOVER_PENALTY) * (0.04 * np.maximum(atr_pct[sel_idx], 1e-4))
            else:
                w_prev_sel = w_gmv.copy()
                cost_vec = np.zeros(len(sel_idx), dtype=float)
            w_sel = _solve_mv_turnover_simplex(
                mu_h=mu_bl, Sigma_h=Sigma_h, cost_vec=cost_vec,
                w_prev_sel=w_prev_sel, w_init=w_gmv, ub=ub_vec,
                target_sum=target_sum, risk_aversion=gamma_eff,
            )
        elif ALLOC_MODE == "max_sharpe_mv":
            Sigma_h = Sigma * float(HORIZON_DAYS)
            mu_h = _compute_mu_h(mu_ml[sel_idx], Sigma_h)

            if has_prev:
                w_prev_sel = np.maximum(w_prev[sel_idx], 0.0)
                cost_vec = float(TURNOVER_PENALTY) * (0.04 * np.maximum(atr_pct[sel_idx], 1e-4))
            else:
                w_prev_sel = w_gmv.copy()
                cost_vec = np.zeros(len(sel_idx), dtype=float)

            if USE_MICHAUD_REF:
                w_sel, W_boot = _run_michaud_ref(
                    rets_sel=rets_sel,
                    mu_h=mu_h,
                    Sigma=Sigma,
                    cost_vec=cost_vec,
                    w_prev_sel=w_prev_sel,
                    w_init=w_gmv,
                    ub=ub_vec,
                    target_sum=target_sum,
                    risk_aversion=gamma_eff,
                    n_boot=max(20, int(REF_BOOTSTRAPS)),
                    seed=RANDOM_SEED + int(rebalance_id),
                )
            else:
                w_sel = _solve_mv_turnover_simplex(
                    mu_h=mu_h,
                    Sigma_h=Sigma_h,
                    cost_vec=cost_vec,
                    w_prev_sel=w_prev_sel,
                    w_init=w_gmv,
                    ub=ub_vec,
                    target_sum=target_sum,
                    risk_aversion=gamma_eff,
                )
        else:
            mu_pos = np.maximum(mu_ml[sel_idx], 0.0)
            w_ml = (mu_pos / np.sum(mu_pos)) * target_sum if float(np.sum(mu_pos)) > 1e-8 else w_gmv.copy()
            w_raw = SIGNAL_BLEND_GMVP * w_ml + (1.0 - SIGNAL_BLEND_GMVP) * w_gmv
            w_sel = _proj_boxed_simplex(w_raw, ub=ub_vec, target_sum=target_sum)

        # Compuerta estadística de rebalanceo d2 de Michaud (M6 v1.4)
        if USE_MICHAUD_D2 and has_prev and not fallback_gmvp:
            if W_boot is None:
                Sigma_h = Sigma * float(HORIZON_DAYS)
                mu_h = _compute_mu_h(mu_ml[sel_idx], Sigma_h)
                w_prev_sel_d2 = np.maximum(w_prev[sel_idx], 0.0)
                cost_d2 = float(TURNOVER_PENALTY) * (0.04 * np.maximum(atr_pct[sel_idx], 1e-4))
                _, W_boot = _run_michaud_ref(
                    rets_sel=rets_sel,
                    mu_h=mu_h,
                    Sigma=Sigma,
                    cost_vec=cost_d2,
                    w_prev_sel=w_prev_sel_d2,
                    w_init=w_sel,
                    ub=ub_vec,
                    target_sum=target_sum,
                    risk_aversion=gamma_eff,
                    n_boot=25,
                    seed=RANDOM_SEED + 10000 + int(rebalance_id),
                )

            k_act = len(sel_idx)
            w_curr_sel = np.maximum(w_prev[sel_idx], 0.0)
            retained_frac = float(np.sum(w_curr_sel)) / max(float(np.sum(np.maximum(w_prev, 0.0))), 1e-8)
            Sigma_w = np.cov(W_boot, rowvar=False) + 1e-5 * np.eye(k_act)
            dw = w_sel - w_curr_sel
            try:
                d2_stat = float(dw @ np.linalg.solve(Sigma_w, dw))
            except np.linalg.LinAlgError:
                d2_stat = float(dw @ np.linalg.pinv(Sigma_w) @ dw)
            # En el simplex (sum(w)=1 sin caja libre), los grados de libertad efectivos son k_act - 1
            df_d2 = max(k_act - 1, 1) if target_sum >= 0.999 else max(k_act, 1)
            chi2_crit = _chi2_ppf(1.0 - float(ALPHA_REBALANCE_D2), df_d2)
            # Si d2 no supera el umbral, conservar la cartera previa pero SIEMPRE respetando target_exposure
            if retained_frac >= 0.50 and d2_stat <= chi2_crit:
                w_keep = np.where(liquid_mask, np.maximum(w_prev, 0.0), 0.0)
                s_k = float(np.sum(w_keep))
                if s_k > 0.05:
                    if keep_cash_level:
                        return w_keep * (target_sum / s_k)
                    return w_keep / s_k

    w_out[sel_idx] = w_sel

    # Suavizado de turnover respecto al estado anterior (conserva exposición objetivo/caja)
    if TURNOVER_SMOOTH < 0.999 and has_prev:
        w_blend = (1.0 - TURNOVER_SMOOTH) * w_prev + TURNOVER_SMOOTH * w_out
        w_blend = np.where(liquid_mask, np.maximum(w_blend, 0.0), 0.0)
        s_b = float(np.sum(w_blend))
        if s_b > 1e-8:
            w_out = w_blend * (target_sum / s_b) if keep_cash_level else w_blend / s_b

    return w_out


# =============================================================================
# 5. CONTRATO OFICIAL QUANTIACS: train(data) y predict(models, data)
# =============================================================================
def train(data):
    """Entrena el Ensamble Stacking OOF Purgado estrictamente con datos <= t."""
    features_z, close, _, liquid = build_feature_panels(data)
    X, y, date_idx, feat_names = _build_training_matrix(features_z, close, liquid, HORIZON_DAYS)
    if len(y) < 120:
        return {"ready": False, "feat_names": feat_names, "models": [], "meta_weights": np.array([])}

    models, meta_weights = _fit_purged_stacking(X, y, date_idx)
    return {
        "ready": True,
        "feat_names": feat_names,
        "models": models,
        "meta_weights": meta_weights,
        "n_train": int(len(y)),
    }


_STATE_PREV: dict[str, object] = {
    "w": None,
    "cols": None,
    "last_ts": None,
    "days_held": 0,
    "rebalance_count": 0,
    "has_pos": False,
    "w_hist": {},
}


def reset_state() -> None:
    """Limpia el estado de tenencia/pesos previos antes de iniciar un nuevo backtest."""
    _STATE_PREV["w"] = None
    _STATE_PREV["cols"] = None
    _STATE_PREV["last_ts"] = None
    _STATE_PREV["days_held"] = 0
    _STATE_PREV["rebalance_count"] = 0
    _STATE_PREV["has_pos"] = False
    _STATE_PREV["w_hist"] = {}


def predict(models, data):
    """
    Genera pesos causales para el bloque de evaluación.
    Mantiene posiciones entre rebalanceos (REBALANCE_STEP_DAYS) conservando
    el buffer de caja cuando el freno de régimen Hamilton reduce la exposición.
    """
    features_z, close, atr14_pct, liquid = build_feature_panels(data)
    feat_names = models.get("feat_names", list(features_z.keys()))
    n_times, n_assets = close.shape
    cols_list = list(close.columns)
    weights_mat = np.zeros((n_times, n_assets), dtype=float)

    cur_ts_end = close.index[-1]
    prev_ts_end = _STATE_PREV.get("last_ts")
    if prev_ts_end is None or cur_ts_end < prev_ts_end:
        reset_state()

    w_hist = _STATE_PREV.get("w_hist")
    if not isinstance(w_hist, dict):
        w_hist = {}
        _STATE_PREV["w_hist"] = w_hist

    prev_w_obj = _STATE_PREV.get("w")
    prev_cols = _STATE_PREV.get("cols")
    if isinstance(prev_w_obj, np.ndarray) and isinstance(prev_cols, list) and len(prev_w_obj) == len(prev_cols):
        if prev_cols == cols_list:
            w_prev = prev_w_obj.copy()
        else:
            w_prev = pd.Series(prev_w_obj, index=prev_cols).reindex(cols_list, fill_value=0.0).to_numpy(dtype=float)
    else:
        w_prev = None

    days_held = int(_STATE_PREV.get("days_held") or 0)
    rebalance_count = int(_STATE_PREV.get("rebalance_count") or 0)
    has_pos = bool(_STATE_PREV.get("has_pos", False))
    step_days = max(1, int(REBALANCE_STEP_DAYS))
    win_needed = max(
        COV_LOOKBACK,
        REGIME_LOOKBACK if USE_M5_REGIME_GATE else COV_LOOKBACK,
        (int(VOL_TARGET_LOOKBACK) + 1) if USE_VOL_TARGET else COV_LOOKBACK,
    )

    if PREDICT_LAST_ONLY:
        start_t = n_times - 1
    else:
        start_t = max(20, n_times - 30) if n_times > 20 else n_times - 1

    for t_idx in range(start_t, n_times):
        ts_t = close.index[t_idx]
        liq_row = liquid.iloc[t_idx].values

        cached_entry = w_hist.get(ts_t)
        if cached_entry is not None:
            c_cols, c_w = cached_entry
            if c_cols == cols_list:
                w_t = c_w
            else:
                w_t = pd.Series(c_w, index=c_cols).reindex(cols_list, fill_value=0.0).to_numpy(dtype=float)
            weights_mat[t_idx] = w_t
            w_prev = w_t
            has_pos = bool(np.sum(w_t) > 0.05)
            days_held = days_held + 1 if has_pos else 0
            continue

        should_rebalance = (not has_pos) or (w_prev is None) or (float(np.sum(w_prev)) < 0.05) or (days_held >= step_days)
        if not should_rebalance:
            w_hold = np.where(liq_row, np.maximum(w_prev, 0.0), 0.0)
            s_h = float(np.sum(w_hold))
            if s_h > 0.05:
                if USE_M5_REGIME_GATE or USE_M5_TAIL_PENALTY or USE_VOL_TARGET:
                    # Preservar el nivel de caja exacto fijado en el último rebalanceo
                    s_prev = float(np.sum(np.maximum(w_prev, 0.0)))
                    w_t = w_hold * (s_prev / s_h) if s_prev > 0.05 else w_hold / s_h
                else:
                    w_t = w_hold / s_h
                weights_mat[t_idx] = w_t
                w_prev = w_t
                days_held += 1
                w_hist[ts_t] = (cols_list, w_t)
                continue

        atr_row = atr14_pct.iloc[t_idx].values
        c_win_start = max(0, t_idx - win_needed + 1)
        close_win = close.iloc[c_win_start : t_idx + 1].values
        if close_win.shape[0] < 15:
            continue

        if models.get("ready", False):
            cols_t = [
                features_z[f].iloc[t_idx].values if f in features_z else np.zeros(n_assets, dtype=float)
                for f in feat_names
            ]
            mat_t = np.column_stack(cols_t)
            mu_ml = np.full(n_assets, np.nan, dtype=float)
            ok = np.all(np.isfinite(mat_t), axis=1)
            if np.any(ok):
                preds = [mdl.predict(mat_t[ok]) for _, mdl in models["models"]]
                P = np.column_stack(preds)
                mu_ml[ok] = P @ models["meta_weights"]
        else:
            mu_ml = features_z["m4_ret_60d_voladj"].iloc[t_idx].values

        w_t = _allocate_m6_m7(
            mu_ml,
            close_win,
            atr_row,
            liq_row,
            w_prev=w_prev,
            rebalance_id=rebalance_count,
            regime_liquid_mask=liq_row,
        )
        weights_mat[t_idx] = w_t
        w_prev = w_t
        has_pos = bool(np.sum(w_t) > 0.05)
        days_held = 1
        rebalance_count += 1
        w_hist[ts_t] = (cols_list, w_t)

    if len(w_hist) > 90:
        keep_keys = sorted(w_hist.keys())[-90:]
        _STATE_PREV["w_hist"] = {k: w_hist[k] for k in keep_keys}

    _STATE_PREV["w"] = w_prev
    _STATE_PREV["cols"] = cols_list
    _STATE_PREV["last_ts"] = cur_ts_end
    _STATE_PREV["days_held"] = days_held
    _STATE_PREV["rebalance_count"] = rebalance_count
    _STATE_PREV["has_pos"] = has_pos

    if HAS_XARRAY and hasattr(data, "sel"):
        return xr.DataArray(
            weights_mat,
            dims=["time", "asset"],
            coords={"time": close.index, "asset": close.columns},
        )
    return pd.DataFrame(weights_mat, index=close.index, columns=close.columns)


# =============================================================================
# 6. PUNTO DE ENTRADA: QUANTIACS OFICIAL O PRUEBA DE HUMO LOCAL
# =============================================================================
if __name__ == "__main__":
    if HAS_QNT:
        print(
            f"[+] Ejecutando qnt.backtester.backtest_ml ({RUN_VERSION}, {COMPETITION_TYPE}, "
            f"modo={MODEL_MODE}, alloc={ALLOC_MODE}, paso={REBALANCE_STEP_DAYS}d | "
            f"GVB_F={USE_GVB_FTEST}, REF={USE_MICHAUD_REF}({REF_FAMILY}), d2={USE_MICHAUD_D2}, "
            f"M5_feat={USE_M5_FEATURES}, Hamilton={USE_M5_REGIME_GATE}, Tail={USE_M5_TAIL_PENALTY})..."
        )
        weights = qnbt.backtest_ml(
            train=train,
            predict=predict,
            train_period=2 * 365,
            retrain_interval=21,
            retrain_interval_after_submit=21,
            predict_each_day=False,
            competition_type=COMPETITION_TYPE,
            lookback_period=400,
            start_date="2006-01-01",
            build_plots=True,
        )
    else:
        print("[!] 'qnt' no está instalado localmente; ejecutando prueba de humo causal...")
        rng = np.random.default_rng(42)
        n_days, n_assets = 420, 40
        dates = pd.bdate_range("2024-01-02", periods=n_days)
        cols = [f"TEST_{i:02d}" for i in range(n_assets)]
        rets = rng.normal(0.0004, 0.018, size=(n_days, n_assets))
        close_df = pd.DataFrame(100.0 * np.exp(np.cumsum(rets, axis=0)), index=dates, columns=cols)
        high_df = close_df * (1.0 + np.abs(rng.normal(0.006, 0.004, size=(n_days, n_assets))))
        low_df = close_df * (1.0 - np.abs(rng.normal(0.006, 0.004, size=(n_days, n_assets))))
        vol_df = pd.DataFrame(rng.uniform(5e5, 5e6, size=(n_days, n_assets)), index=dates, columns=cols)
        liq_df = pd.DataFrame(1.0, index=dates, columns=cols)

        class _MockXR:
            def __init__(self):
                self.coords = {"field": type("C", (), {"values": ["close", "high", "low", "vol", "is_liquid"]})()}
                self._map = {"close": close_df, "high": high_df, "low": low_df, "vol": vol_df, "is_liquid": liq_df}

            def sel(self, field: str):
                df = self._map[field]
                return type("DA", (), {"to_pandas": lambda self=df: self.copy()})()

        mock_data = _MockXR()
        bundle = train(mock_data)
        print(f"    -> Train OK: ready={bundle['ready']} | muestras={bundle.get('n_train', 0)}")
        print(f"    -> Pesos Meta-Stacker OOF (no negativos): {np.round(bundle['meta_weights'], 4)}")
        w_out = predict(bundle, mock_data)
        last_w = w_out.iloc[-1]
        print(f"    -> Última fecha: activos > 0 = {(last_w > 0).sum()} | suma = {last_w.sum():.4f} | max = {last_w.max():.4f}")
