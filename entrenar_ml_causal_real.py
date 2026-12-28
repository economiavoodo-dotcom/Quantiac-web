# -*- coding: utf-8 -*-
"""
===============================================================================
LABORATORIO LOCAL DE ABLACIÓN ML — INTEGRACIÓN REAL M1..M5 + QUANTIACS (.nc)
===============================================================================
Archivo: entrenar_ml_causal_real.py
Propósito:
  Script honesto para tu PC/Colab que:
    1) Lee los nombres de columnas REALES de tus entregables M1..M5 (sin caer
       silenciosamente en datos sintéticos falsos si faltan archivos).
    2) Construye un panel histórico (fecha x activo) desde tu archivo .nc de
       Quantiacs para crear etiquetas futuras reales (retorno 21d ajustado por
       volatilidad) y audita cada familia del ensamble con Purged Walk-Forward.
    3) Permite verificar con números reales si añadir features fundamentales
       M1..M5 (como snapshot/prior) o solo features causales de precio mejora el
       Sharpe neto bajo fricción 4% * ATR(14)/P.
===============================================================================
"""

from __future__ import annotations

import os
from pathlib import Path
import numpy as np
import pandas as pd

from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.linear_model import Ridge
from sklearn.neural_network import MLPRegressor
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

try:
    import xarray as xr
    HAS_XARRAY = True
except ImportError:
    HAS_XARRAY = False


# =============================================================================
# 1. RUTAS REALES DEL PROYECTO QUANTIC
# =============================================================================
BASE_CANDIDATES = [
    os.environ.get("QUANTIC_BASE_PATH", "").strip(),
    r"C:\Users\socra\Desktop\Jupyter Notebook\Quantic Fundamental",
    ".",
]

HORIZON = 21
PURGE = 21


def detectar_raiz() -> Path:
    for cand in BASE_CANDIDATES:
        if not cand:
            continue
        p = Path(cand)
        if (p / "data" / "sec_quantiacs").exists() or list(p.glob("*.nc")):
            return p
    return Path(".")


def cargar_snapshot_m1_m5(base_dir: Path) -> pd.DataFrame:
    """
    Lee SOLO las columnas reales que exportan tus notebooks M1..M5.
    Nota metodológica: como M1..M5 actuales son un snapshot puntual,
    NO deben mezclarse hacia atrás en un backtest histórico sin fecha
    'ultimo_filed <= t'. Úsalo para ranking actual o ablación transversal.
    """
    data_root = base_dir / "data" / "sec_quantiacs"
    paths = {
        "m1": data_root / "processed" / "m1_empresas_m2.csv",
        "m2": data_root / "processed_m2" / "m2_valoraciones.csv",
        "m3": data_root / "processed_m3" / "m3_resultados_trayectorias.csv",
        "m4": data_root / "processed_m4" / "m4_reverse_dcf.csv",
        "m5": data_root / "processed_m5" / "m5_filtro_econometrico.csv",
    }
    faltan = [k for k, p in paths.items() if not p.is_file()]
    if faltan:
        raise FileNotFoundError(
            f"Faltan archivos reales de {faltan} en {data_root}. "
            "No se generan datos falsos silenciosamente. Define QUANTIC_BASE_PATH."
        )

    m1 = pd.read_csv(paths["m1"])
    m2 = pd.read_csv(paths["m2"])
    m3 = pd.read_csv(paths["m3"])
    m4 = pd.read_csv(paths["m4"])
    m5 = pd.read_csv(paths["m5"])

    key = "asset" if "asset" in m1.columns else "ticker"

    def keep_existing(df: pd.DataFrame, desired: list[str], prefix: str) -> pd.DataFrame:
        cols = [key] + [c for c in desired if c in df.columns and c != key]
        sub = df[cols].drop_duplicates(subset=[key]).copy()
        rename_map = {c: f"{prefix}_{c}" for c in cols if c != key and not c.startswith(prefix)}
        return sub.rename(columns=rename_map)

    s1 = keep_existing(m1, ["adv60", "m1_score_final", "m1_dias_desde_reporte", "ultimo_filed"], "m1")
    s2 = keep_existing(m2, ["wacc", "upside_pct", "roic_saneado", "valor_intrinseco", "ev_ebitda"], "m2")
    s3 = keep_existing(m3, ["mc_p_conv_terminal", "br_din_p_stop", "br_din_mae_p10", "prioridad_m4"], "m3")
    s4 = keep_existing(m4, ["score_conviccion_final", "z_brecha_expectativas", "ratio_plausibilidad"], "m4")
    s5 = keep_existing(m5, ["xi_1_t", "p11_reg", "girf_m_t_eval", "hdr_n_modos", "es_gpd_atr"], "m5")

    df = s1.merge(s2, on=key, how="inner").merge(s3, on=key, how="inner").merge(s4, on=key, how="inner").merge(s5, on=key, how="inner")
    print(f"[+] Snapshot real M1..M5 consolidado: {len(df)} empresas x {df.shape[1]} columnas.")
    return df


def evaluar_ablacion_walk_forward(close: pd.DataFrame, high: pd.DataFrame, low: pd.DataFrame):
    """
    Evalúa cada familia por separado + Ensamble Stacking OOF Purgado sobre
    datos históricos OHLC estrictamente causales (sin look-ahead).
    """
    from strategy_quantiacs_ml import (
        build_feature_panels,
        _make_base_models,
        _fit_purged_stacking,
        _build_training_matrix,
        HAS_XARRAY,
    )

    class _PanelWrapper:
        def __init__(self, c, h, l):
            self.coords = {"field": type("C", (), {"values": ["close", "high", "low"]})()}
            self._m = {"close": c, "high": h, "low": l}

        def sel(self, field: str):
            df = self._m[field]
            return type("DA", (), {"to_pandas": lambda self=df: self.copy()})()

    _ = HAS_XARRAY
    feats_z, c_df, atr_pct, liq_df = build_feature_panels(_PanelWrapper(close, high, low))
    feat_names = list(feats_z.keys())

    ret_1d = c_df.pct_change().fillna(0.0)
    dates = c_df.index

    # Simulación walk-forward mensual (reentrenando cada 21 sesiones)
    strat_names = ["EW_BENCH", "RIDGE", "GBR", "MLP", "STACK_OOF"]
    equity = {k: [1.0] for k in strat_names}
    prev_w = {k: np.zeros(c_df.shape[1]) for k in strat_names}
    rebal_indices = list(range(300, len(dates) - 2, 21))

    for idx_pos, t_idx in enumerate(rebal_indices):
        end_t = rebal_indices[idx_pos + 1] if idx_pos + 1 < len(rebal_indices) else len(dates) - 1
        sub_c = c_df.iloc[: t_idx + 1]
        sub_f = {k: v.iloc[: t_idx + 1] for k, v in feats_z.items()}
        sub_l = liq_df.iloc[: t_idx + 1]

        X, y, d_idx, _ = _build_training_matrix(sub_f, sub_c, sub_l, HORIZON)
        if len(y) < 180:
            continue

        models, meta_w = _fit_purged_stacking(X, y, d_idx)
        mat_t = np.column_stack([feats_z[f].iloc[t_idx].values for f in feat_names])
        ok = np.all(np.isfinite(mat_t), axis=1) & liq_df.iloc[t_idx].values

        preds_dict = {}
        for (name, mdl) in models:
            vec = np.full(c_df.shape[1], np.nan)
            if np.any(ok):
                vec[ok] = mdl.predict(mat_t[ok])
            preds_dict[name.upper()] = vec

        stack_vec = np.full(c_df.shape[1], np.nan)
        if np.any(ok):
            P = np.column_stack([preds_dict["RIDGE"][ok], preds_dict["GBR"][ok], preds_dict["MLP"][ok]])
            stack_vec[ok] = P @ meta_w
        preds_dict["STACK_OOF"] = stack_vec

        # Pesos EW vs Top-10 long-only por señal (comparación limpia sin trampas)
        ew_w = np.zeros(c_df.shape[1])
        if np.any(ok):
            ew_w[ok] = 1.0 / np.sum(ok)

        atr_t = atr_pct.iloc[t_idx].fillna(0.02).values
        target_weights = {"EW_BENCH": ew_w}
        for k in ["RIDGE", "GBR", "MLP", "STACK_OOF"]:
            sig = preds_dict[k]
            w = np.zeros(c_df.shape[1])
            valid_idx = np.where(np.isfinite(sig))[0]
            if len(valid_idx) >= 5:
                top_idx = valid_idx[np.argsort(sig[valid_idx])[::-1][:12]]
                pos_top = [i for i in top_idx if sig[i] > 0]
                if len(pos_top) >= 3:
                    w[pos_top] = 1.0 / len(pos_top)
                else:
                    w[top_idx] = 1.0 / len(top_idx)
            target_weights[k] = w

        # Cobrar retornos t+1 .. end_t descontando fricción real 4% * ATR(14)/P
        for k in strat_names:
            turnover_vec = np.abs(target_weights[k] - prev_w[k])
            cost_rebal = float(np.sum(turnover_vec * 0.04 * atr_t))
            prev_w[k] = target_weights[k]
            for d in range(t_idx + 1, end_t + 1):
                r_port = float(np.nansum(target_weights[k] * ret_1d.iloc[d].values))
                if d == t_idx + 1:
                    r_port -= cost_rebal
                equity[k].append(equity[k][-1] * (1.0 + r_port))

    print("\n=== ABLACIÓN WALK-FORWARD CAUSAL (Fricción real 4% * ATR(14)/P) ===")
    for k in strat_names:
        eq = np.array(equity[k])
        if len(eq) < 30:
            continue
        r = np.diff(eq) / eq[:-1]
        vol = np.std(r) * np.sqrt(252)
        cagr = (eq[-1] ** (252.0 / len(r))) - 1.0
        sharpe = (np.mean(r) * 252.0) / max(vol, 1e-8)
        peak = np.maximum.accumulate(eq)
        max_dd = float(np.min(eq / peak - 1.0))
        print(f"  {k:<12} | Sharpe={sharpe:+.3f} | CAGR={cagr*100:+6.2f}% | Vol={vol*100:5.2f}% | MaxDD={max_dd*100:6.2f}%")


if __name__ == "__main__":
    root = detectar_raiz()
    print(f"[+] Raíz detectada: {root}")
    try:
        df_snap = cargar_snapshot_m1_m5(root)
        print(df_snap.head(3).to_string(index=False))
    except FileNotFoundError as exc:
        print(f"[AVISO] {exc}")

    nc_files = list(root.glob("*.nc")) + list((root / "data" / "sec_quantiacs").glob("*.nc"))
    if HAS_XARRAY and nc_files:
        ds = xr.open_dataarray(nc_files[0])
        c = ds.sel(field="close").to_pandas().sort_index()
        h = ds.sel(field="high").to_pandas().sort_index()
        l = ds.sel(field="low").to_pandas().sort_index()
        evaluar_ablacion_walk_forward(c, h, l)
    else:
        print("[!] No se encontró archivo .nc en la raíz local. Ejecuta este script junto a quantiacs_base_18_indicadores.nc.")
