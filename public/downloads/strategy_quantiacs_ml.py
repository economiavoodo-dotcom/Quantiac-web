# -*- coding: utf-8 -*-
"""
===============================================================================
QUANTIC M9 — ENSAMBLE ML CAUSAL + LEDOIT-WOLF (M6) + COMPUERTA 4% ATR (M7)
===============================================================================
Archivo: strategy_quantiacs_ml.py
Propósito:
  Reemplaza la maqueta strategy_quantiacs_m8.py por una estrategia 100% causal
  compatible con qnt.backtester.backtest_ml (entrenamiento/predicción periódica
  sin look-ahead bias, sin fuga in-sample, sin pesos hardcodeados invertidos).

Arquitectura (filosofía multi-familia de Quantic):
  Nivel 0:
    1) Ridge (lineal regularizado L2 — estable ante colinealidad)
    2) HistGradientBoostingRegressor (no lineal podado, max_depth=3)
    3) MLPRegressor tabular ligero (early_stopping + alpha L2 alto)
  Nivel 1:
    Meta-Stacker Ridge NO NEGATIVO (positive=True) entrenado ÚNICAMENTE con
    predicciones fuera de muestra (Out-of-Fold Purged Time-Series CV con
    embargo = HORIZON sesiones). Si el stacker no supera validación, hace
    shrinkage hacia pesos iguales (1/3, 1/3, 1/3).

M6 (Portafolio):
  - Covarianza Ledoit-Wolf analítica hacia correlación constante (real).
  - Mezcla entre portafolio óptimo por señal ML y GMVP según confianza.
  - Proyección exacta al simplex acotado (long-only, tope u_max por activo).

M7 (Fricción real Quantiacs):
  - True Range completo (3 términos) y ATR(14)/P real.
  - Filtro obligatorio is_liquid de Quantiacs.
  - Compuerta económica contra fricción 4% * ATR(14)/P y control de turnover.

Uso en Quantiacs Cloud:
  Subir este archivo y ejecutar con qnt.backtester.backtest_ml(...)
===============================================================================
"""

from __future__ import annotations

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
RUN_VERSION = "v1.3"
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
ALLOC_MODE = "max_sharpe_mv"  # "max_sharpe_mv" (v1.3), "blend_gmvp" (v1.2) o "top_k_eq" (local)
RISK_AVERSION = 3.0         # γ en max μ'w - (γ/2)w'Σw - costo*|w-w_prev| (mayor = más defensivo)
TURNOVER_PENALTY = 1.5      # Multiplicador del costo real 4%*ATR/P dentro del optimizador MV
IC_SCALE = 0.25             # Contracción Grinold-Kahn: E[r_21d] = IC_SCALE * σ_21d * score_ML
SIGNAL_BLEND_GMVP = 0.35    # Solo en mode="blend_gmvp": peso señal ML vs GMVP
TURNOVER_SMOOTH = 0.35      # Fracción de cartera nueva en cada rebalanceo (0.35 = 35% nueva / 65% previa)
REBALANCE_STEP_DAYS = 21    # Cada cuántos días hábiles rebalancear (1=diario, 5=semanal, 21=mensual)
PREDICT_LAST_ONLY = False   # False = obligatorio en backtest_ml para no dejar días en efectivo
RANDOM_SEED = 42


# =============================================================================
# 1. UTILIDADES CAUSALES (TRUE RANGE, ATR, RSI, Z-SCORE TRANSVERSAL)
# =============================================================================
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


def build_feature_panels(data) -> tuple[dict[str, pd.DataFrame], pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    """
    Construye paneles 100% causales (time x asset) usando únicamente datos <= t.
    Inspirados en las familias de M1 (liquidez), M3/M5 (riesgo/régimen/cola)
    y M4/M7 (momentum ajustado por vol y sobreextensión técnica).
    """
    close = _extract_panel(data, "close")
    high = _extract_panel(data, "high", fallback=close)
    low = _extract_panel(data, "low", fallback=close)
    vol_field = _extract_panel(data, "vol", fallback=pd.DataFrame(1.0, index=close.index, columns=close.columns))

    if HAS_XARRAY and hasattr(data, "sel") and "is_liquid" in data.coords["field"].values:
        liquid = data.sel(field="is_liquid").to_pandas().fillna(0.0) > 0.5
    else:
        liquid = close.notna() & (close > 0)

    # Retornos log diarios causales
    log_ret = np.log(close.where(close > 0) / close.shift(1).where(close.shift(1) > 0))
    ret_1d = close.pct_change()

    # True Range completo & ATR(14) / ATR(5)
    tr = _compute_true_range(high, low, close)
    atr14 = tr.ewm(alpha=1.0 / 14.0, min_periods=14, adjust=False).mean()
    atr5 = tr.ewm(alpha=1.0 / 5.0, min_periods=5, adjust=False).mean()
    atr14_pct = (atr14 / close.replace(0.0, np.nan)).replace([np.inf, -np.inf], np.nan)

    # Volatilidades y cola (proxy M3 / M5)
    vol10 = log_ret.rolling(10, min_periods=8).std()
    vol20 = log_ret.rolling(20, min_periods=14).std()
    vol60 = log_ret.rolling(60, min_periods=35).std()
    downside20 = log_ret.clip(upper=0.0).pow(2).rolling(20, min_periods=14).mean().pow(0.5)
    es95_60 = ret_1d.rolling(60, min_periods=35).quantile(0.05).abs()
    skew60 = log_ret.rolling(60, min_periods=35).skew()

    # Tendencia y sobreextensión (proxy M5 / M7)
    ema20 = close.ewm(span=20, min_periods=15, adjust=False).mean()
    ema50 = close.ewm(span=50, min_periods=35, adjust=False).mean()
    rolling_max60 = close.rolling(60, min_periods=20).max()
    rsi14 = _compute_rsi(close, 14)

    # Liquidez relativa (proxy M1)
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

    # Fundamentales point-in-time nativos de Quantiacs (SEC EDGAR alineados por filed_date)
    if USE_FUNDAMENTALS and HAS_QNT_FUND and HAS_XARRAY and hasattr(data, "sel"):
        sec_feats = _load_sec_fundamentals_pit(data, close)
        raw_features.update(sec_feats)

    # Enmascarar activos ilíquidos y normalizar transversalmente en cada fecha t
    features_z: dict[str, pd.DataFrame] = {}
    for name, df in raw_features.items():
        clean = df.replace([np.inf, -np.inf], np.nan).where(liquid)
        z = _cs_zscore(clean, clip=3.0)
        # Para fundamentales (que pueden faltar en bancos o reportes retrasados),
        # imputar 0.0 (neutral transversal) para no perder activos del universo.
        if name.startswith("sec_"):
            z = z.fillna(0.0).where(liquid)
        features_z[name] = z

    return features_z, close, atr14_pct, liquid


_SEC_CACHE: dict[str, object] = {"ind": None}


def preload_sec_cache(full_data) -> bool:
    """
    Descarga los fundamentales SEC point-in-time UNA sola vez en memoria antes
    de backtest_ml. En cada train()/predict() se recorta estrictamente hasta
    close.index.max() (sin look-ahead). Evita bajar 7 chunks 100+ veces.
    """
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
    """
    Carga indicadores SEC point-in-time oficiales de Quantiacs (qnt.data.secgov_fundamental)
    y calcula ratios fundamentales alineados a la fecha real de publicación (sin look-ahead).
    """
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
                    # Recorte causal estricto: jamás usar filas posteriores a cutoff_dt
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
        # Si la competencia o entorno no expone secgov_fundamental, opera solo con precio/riesgo
        return {}
    return out


# =============================================================================
# 2. ENSAMBLE STACKING MULTI-FAMILIA CON OUT-OF-FOLD PURGED CV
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
    """
    Construye matriz tabular (N_samples, n_features) usando únicamente etiquetas
    maduras (t + horizon <= última fecha disponible en train_data).
    Target: retorno forward a 'horizon' días ajustado por vol y centrado en el
    universo líquido de la fecha t (exceso transversal).
    """
    feat_names = list(features_z.keys())
    dates = close.index
    if len(dates) <= horizon + 60:
        return np.empty((0, len(feat_names))), np.empty(0), np.empty(0, dtype=int), feat_names

    # Ventana móvil reciente para evitar regímenes obsoletos
    end_idx = len(dates) - 1 - horizon
    start_idx = max(60, end_idx - TRAIN_WINDOW_DAYS)

    # Target causal dentro del rango de train_data
    vol20 = np.log(close.where(close > 0) / close.shift(1).where(close.shift(1) > 0)).rolling(20).std()
    fwd_ret = close.shift(-horizon) / close - 1.0
    fwd_voladj = fwd_ret / (vol20 * np.sqrt(horizon)).replace(0.0, np.nan)
    # Exceso transversal por fecha (evita apostar solo a beta del índice)
    target_df = fwd_voladj.sub(fwd_voladj.where(liquid).median(axis=1), axis=0).clip(-3.0, 3.0)

    X_blocks, y_blocks, d_blocks = [], [], []
    # Submuestreo cada 5 sesiones para reducir autocorrelación de etiquetas solapadas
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
    """
    Entrena los 3 modelos base y calcula pesos NO NEGATIVOS del meta-stacker
    usando exclusivamente predicciones Out-of-Fold con purga temporal.
    """
    unique_dates = np.sort(np.unique(date_idx))
    base_spec = _make_base_models(RANDOM_SEED)
    n_models = len(base_spec)
    if n_models == 1:
        _, only_mdl = base_spec[0]
        only_mdl.fit(X, y)
        return base_spec, np.array([1.0], dtype=float)
    default_weights = np.full(n_models, 1.0 / n_models, dtype=float)

    if len(unique_dates) >= 24:
        # Expansive purged time-series CV
        oof_preds = []
        oof_y = []
        fold_edges = np.linspace(int(len(unique_dates) * 0.4), len(unique_dates), N_OOF_SPLITS + 1, dtype=int)

        for k in range(N_OOF_SPLITS):
            val_start_date = unique_dates[min(fold_edges[k], len(unique_dates) - 1)]
            val_end_date = unique_dates[min(fold_edges[k + 1] - 1, len(unique_dates) - 1)]
            # Purga / embargo estricto de PURGE_DAYS sesiones antes de validación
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
                # Shrinkage 50/50 hacia equal-weight para máxima robustez OOS
                meta_weights = 0.5 * learned_w + 0.5 * default_weights
            else:
                meta_weights = default_weights
        else:
            meta_weights = default_weights
    else:
        meta_weights = default_weights

    # Ajuste final de los 3 modelos base sobre todo el bloque maduro (<= t - HORIZON)
    final_models = _make_base_models(RANDOM_SEED)
    for _, mdl in final_models:
        mdl.fit(X, y)

    return final_models, meta_weights


# =============================================================================
# 3. CONSTRUCCIÓN DE PORTAFOLIO M6 (LEDOIT-WOLF + GMVP + SIMPLEX ACOTADO)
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


def _proj_boxed_simplex(v: np.ndarray, ub: float, target_sum: float = 1.0) -> np.ndarray:
    lo = float(np.min(v - ub) - 1.0)
    hi = float(np.max(v) + 1.0)
    for _ in range(50):
        mid = 0.5 * (lo + hi)
        w = np.clip(v - mid, 0.0, ub)
        s = float(np.sum(w))
        if abs(s - target_sum) < 1e-9:
            return w
        if s > target_sum:
            lo = mid
        else:
            hi = mid
    return np.clip(v - 0.5 * (lo + hi), 0.0, ub)


def _solve_mv_turnover_simplex(
    mu_h: np.ndarray,
    Sigma_h: np.ndarray,
    cost_vec: np.ndarray,
    w_prev_sel: np.ndarray,
    w_init: np.ndarray,
    ub: float,
    risk_aversion: float = 3.0,
    max_iter: int = 100,
) -> np.ndarray:
    """
    Resuelve el problema convexo de utilidad media-varianza (proxy Máximo Sharpe)
    con fricción real ATR aproximada mediante pseudo-Huber suave en el simplex acotado:
        min_w  0.5 * γ * w' Σ w  -  μ' w  +  Σ_i c_i * sqrt((w_i - w_prev_i)^2 + ε^2)
        s.a.   0 <= w_i <= ub,   Σ w_i = 1
    Usa gradiente proyectado acelerado (FISTA) con constante de Lipschitz exacta.
    """
    n = len(mu_h)
    gamma = max(float(risk_aversion), 0.1)
    eps = 0.005
    trace_avg = float(np.trace(Sigma_h)) / max(n, 1)
    Sigma_reg = Sigma_h + np.eye(n) * (1e-4 * max(trace_avg, 1e-8))
    eig_max = float(np.max(np.linalg.eigvalsh(Sigma_reg)))
    L = max(gamma * eig_max + float(np.max(cost_vec)) / eps, 1e-5)
    step = 1.0 / L

    w = _proj_boxed_simplex(w_init.copy(), ub=ub, target_sum=1.0)
    z = w.copy()
    t_fista = 1.0

    for _ in range(max_iter):
        diff = z - w_prev_sel
        grad = gamma * (Sigma_reg @ z) - mu_h + cost_vec * (diff / np.sqrt(diff * diff + eps * eps))
        w_next = _proj_boxed_simplex(z - step * grad, ub=ub, target_sum=1.0)
        if float(np.max(np.abs(w_next - w))) < 1e-6:
            w = w_next
            break
        t_next = 0.5 * (1.0 + np.sqrt(1.0 + 4.0 * t_fista * t_fista))
        z = w_next + ((t_fista - 1.0) / t_next) * (w_next - w)
        w = w_next
        t_fista = t_next

    return w


def _allocate_m6_m7(
    mu_ml: np.ndarray,
    close_win: np.ndarray,
    atr_pct: np.ndarray,
    liquid_mask: np.ndarray,
    w_prev: np.ndarray | None = None,
) -> np.ndarray:
    """Asigna pesos con Ledoit-Wolf (M6) y compuerta/fricción 4% ATR (M7) según ALLOC_MODE."""
    n_all = len(mu_ml)
    w_out = np.zeros(n_all, dtype=float)

    # Elegibilidad: líquido, señal válida y datos suficientes para covarianza
    finite_price = np.all(np.isfinite(close_win) & (close_win > 0), axis=0)
    valid = liquid_mask & np.isfinite(mu_ml) & np.isfinite(atr_pct) & finite_price
    idx = np.where(valid)[0]
    if len(idx) < 5:
        return w_out

    # Compuerta M7: filtrar activos cuya señal no supera fricción estimada relativa
    mu_sub = mu_ml[idx]
    atr_sub = np.maximum(atr_pct[idx], 1e-4)
    expected_ret_21d = np.clip(mu_sub * atr_sub * np.sqrt(HORIZON_DAYS) * IC_SCALE, -0.5, 0.5)
    friction_cost = 0.04 * atr_sub

    # Preselección top-K con señal positiva que supera la compuerta de costo
    score_net = expected_ret_21d - KAPPA_COST * friction_cost
    pos_order = np.argsort(score_net)[::-1]
    keep_local = [k for k in pos_order[:TOP_K_CAP] if score_net[k] > 0.0]

    fallback_gmvp = False
    if len(keep_local) < 5:
        keep_local = list(np.argsort(atr_sub)[: min(TOP_K_CAP, len(idx))])
        fallback_gmvp = True

    sel_idx = idx[keep_local]
    ub = max(U_MAX, 1.0 / max(len(sel_idx), 1) + 1e-4)
    ones = np.ones(len(sel_idx), dtype=float)

    if ALLOC_MODE == "top_k_eq" and not fallback_gmvp:
        w_sel = _proj_boxed_simplex(ones / len(sel_idx), ub=ub, target_sum=1.0)
    else:
        prices_sel = close_win[:, sel_idx]
        rets_sel = np.diff(np.log(prices_sel), axis=0)
        Sigma = _ledoit_wolf_const_corr(rets_sel)

        # GMVP real (punto de partida estable y respaldo defensivo)
        try:
            Sinv = np.linalg.inv(Sigma)
        except np.linalg.LinAlgError:
            Sinv = np.linalg.pinv(Sigma)
        w_gmv = np.maximum(Sinv @ ones, 0.0)
        w_gmv = w_gmv / np.sum(w_gmv) if float(np.sum(w_gmv)) > 1e-8 else ones / len(sel_idx)

        if fallback_gmvp:
            w_sel = _proj_boxed_simplex(w_gmv, ub=ub, target_sum=1.0)
        elif ALLOC_MODE == "max_sharpe_mv":
            # Escala mensual consistente entre μ (Grinold-Kahn: IC * σ_21d * z) y Σ_21d
            Sigma_h = Sigma * float(HORIZON_DAYS)
            sigma_h = np.sqrt(np.maximum(np.diag(Sigma_h), 1e-8))
            mu_raw = mu_ml[sel_idx]
            mu_std = float(np.std(mu_raw))
            mu_z = np.clip((mu_raw - float(np.mean(mu_raw))) / max(mu_std, 1e-6), -3.0, 3.0) if mu_std > 1e-6 else np.zeros_like(mu_raw)
            # Inclinación positiva conservadora preservando el ranking de mu_ML
            mu_h = np.clip((0.5 * np.maximum(mu_raw, 0.0) + 0.5 * mu_z) * sigma_h * IC_SCALE, -0.25, 0.25)
            if w_prev is not None and len(w_prev) == n_all and float(np.sum(np.abs(w_prev))) > 0.5:
                w_prev_sel = np.maximum(w_prev[sel_idx], 0.0)
                cost_vec = float(TURNOVER_PENALTY) * (0.04 * np.maximum(atr_pct[sel_idx], 1e-4))
            else:
                w_prev_sel = w_gmv.copy()
                cost_vec = np.zeros(len(sel_idx), dtype=float)
            w_sel = _solve_mv_turnover_simplex(
                mu_h=mu_h,
                Sigma_h=Sigma_h,
                cost_vec=cost_vec,
                w_prev_sel=w_prev_sel,
                w_init=w_gmv,
                ub=ub,
                risk_aversion=RISK_AVERSION,
            )
        else:
            # Modo clásico v1.2: mezcla lineal entre señal ML normalizada y GMVP
            mu_pos = np.maximum(mu_ml[sel_idx], 0.0)
            w_ml = mu_pos / np.sum(mu_pos) if float(np.sum(mu_pos)) > 1e-8 else w_gmv.copy()
            w_raw = SIGNAL_BLEND_GMVP * w_ml + (1.0 - SIGNAL_BLEND_GMVP) * w_gmv
            w_sel = _proj_boxed_simplex(w_raw, ub=ub, target_sum=1.0)

    w_out[sel_idx] = w_sel

    # Suavizado de turnover respecto al estado anterior (si existe)
    if TURNOVER_SMOOTH < 0.999 and w_prev is not None and len(w_prev) == n_all and float(np.sum(np.abs(w_prev))) > 0.5:
        w_blend = (1.0 - TURNOVER_SMOOTH) * w_prev + TURNOVER_SMOOTH * w_out
        w_blend = np.where(liquid_mask, np.maximum(w_blend, 0.0), 0.0)
        s_b = float(np.sum(w_blend))
        if s_b > 1e-8:
            w_out = w_blend / s_b

    return w_out


# =============================================================================
# 4. CONTRATO OFICIAL QUANTIACS: train(data) y predict(models, data)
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
    "w_hist": {},
}


def reset_state() -> None:
    """Limpia el estado de tenencia/pesos previos antes de iniciar un nuevo backtest."""
    _STATE_PREV["w"] = None
    _STATE_PREV["cols"] = None
    _STATE_PREV["last_ts"] = None
    _STATE_PREV["days_held"] = 0
    _STATE_PREV["w_hist"] = {}


def predict(models, data):
    """
    Genera pesos causales para el bloque de evaluación.
    Mantiene posiciones entre rebalanceos (REBALANCE_STEP_DAYS) sin caer a efectivo,
    reduciendo drásticamente la rotación diaria y la fricción en Quantiacs.
    """
    features_z, close, atr14_pct, liquid = build_feature_panels(data)
    feat_names = models.get("feat_names", list(features_z.keys()))
    n_times, n_assets = close.shape
    cols_list = list(close.columns)
    weights_mat = np.zeros((n_times, n_assets), dtype=float)

    cur_ts_end = close.index[-1]
    prev_ts_end = _STATE_PREV.get("last_ts")
    # Detectar si Quantiacs reinició la simulación (ej. tras "Run the last iteration")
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
    step_days = max(1, int(REBALANCE_STEP_DAYS))

    if PREDICT_LAST_ONLY:
        start_t = n_times - 1
    else:
        start_t = max(20, n_times - 30) if n_times > 20 else n_times - 1

    for t_idx in range(start_t, n_times):
        ts_t = close.index[t_idx]
        liq_row = liquid.iloc[t_idx].values

        # Reutilizar peso ya calculado en días solapados entre bloques de backtest_ml
        cached_entry = w_hist.get(ts_t)
        if cached_entry is not None:
            c_cols, c_w = cached_entry
            if c_cols == cols_list:
                w_t = c_w
            else:
                w_t = pd.Series(c_w, index=c_cols).reindex(cols_list, fill_value=0.0).to_numpy(dtype=float)
            weights_mat[t_idx] = w_t
            w_prev = w_t
            continue

        should_rebalance = (w_prev is None) or (float(np.sum(w_prev)) < 0.5) or (days_held >= step_days)
        if not should_rebalance:
            # Mantener posiciones previas (respetando is_liquid), sin caer a efectivo
            w_hold = np.where(liq_row, np.maximum(w_prev, 0.0), 0.0)
            s_h = float(np.sum(w_hold))
            if s_h > 1e-8:
                w_t = w_hold / s_h
                weights_mat[t_idx] = w_t
                w_prev = w_t
                days_held += 1
                w_hist[ts_t] = (cols_list, w_t)
                continue

        atr_row = atr14_pct.iloc[t_idx].values
        c_win_start = max(0, t_idx - COV_LOOKBACK + 1)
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

        w_t = _allocate_m6_m7(mu_ml, close_win, atr_row, liq_row, w_prev=w_prev)
        weights_mat[t_idx] = w_t
        w_prev = w_t
        days_held = 1
        w_hist[ts_t] = (cols_list, w_t)

    # Limitar caché histórica en memoria (~90 sesiones recientes)
    if len(w_hist) > 90:
        keep_keys = sorted(w_hist.keys())[-90:]
        _STATE_PREV["w_hist"] = {k: w_hist[k] for k in keep_keys}

    _STATE_PREV["w"] = w_prev
    _STATE_PREV["cols"] = cols_list
    _STATE_PREV["last_ts"] = cur_ts_end
    _STATE_PREV["days_held"] = days_held

    if HAS_XARRAY and hasattr(data, "sel"):
        return xr.DataArray(
            weights_mat,
            dims=["time", "asset"],
            coords={"time": close.index, "asset": close.columns},
        )
    return pd.DataFrame(weights_mat, index=close.index, columns=close.columns)


# =============================================================================
# 5. PUNTO DE ENTRADA: QUANTIACS OFICIAL O PRUEBA DE HUMO LOCAL
# =============================================================================
if __name__ == "__main__":
    if HAS_QNT:
        print(f"[+] Ejecutando qnt.backtester.backtest_ml ({RUN_VERSION}, {COMPETITION_TYPE}, modo={MODEL_MODE}, alloc={ALLOC_MODE}, paso={REBALANCE_STEP_DAYS}d)...")
        weights = qnbt.backtest_ml(
            train=train,
            predict=predict,
            train_period=2 * 365,          # 2 años de historia para train(data)
            retrain_interval=21,           # Reentrenamiento mensual (velocidad lenta M8)
            retrain_interval_after_submit=21,
            predict_each_day=False,
            competition_type=COMPETITION_TYPE,
            lookback_period=400,
            start_date="2018-01-01",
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
        print(f"    -> Pesos Meta-Stacker OOF (no negativos) [Ridge, GBR, MLP]: {np.round(bundle['meta_weights'], 4)}")
        w_out = predict(bundle, mock_data)
        last_w = w_out.iloc[-1]
        print(f"    -> Última fecha: activos > 0 = {(last_w > 0).sum()} | suma = {last_w.sum():.4f} | max = {last_w.max():.4f}")
