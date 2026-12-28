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
    2) Detecta automáticamente el archivo .nc que REALMENTE contiene precios
       ('close', 'high', 'low') aunque haya varios .nc en la carpeta.
    3) Audita cada familia del ensamble (Ridge, GBR, MLP y STACK_OOF) con
       Purged Walk-Forward y fricción real 4% * ATR(14)/P.
===============================================================================
"""

from __future__ import annotations

import os
import time
import warnings
from pathlib import Path

import numpy as np
import pandas as pd

warnings.filterwarnings("ignore", category=FutureWarning)

try:
    import xarray as xr
    HAS_XARRAY = True
except ImportError:
    HAS_XARRAY = False


BASE_CANDIDATES = [
    os.environ.get("QUANTIC_BASE_PATH", "").strip(),
    r"C:\Users\socra\Desktop\Jupyter Notebook\Quantic Fundamental",
    ".",
    "..",
]

HORIZON = 21
PURGE = 21
WARMUP_START = "2020-01-01"       # 1.5-2 años de historia previa para features (EMA/vol/skew)
START_EVAL_DATE = "2021-12-13"    # Misma ventana OOS exacta que M8 (A0..A3)
USE_M1_UNIVERSE = True            # Filtra los 963 activos a tus ~214 de M1 (~4.5x más rápido)


def detectar_raiz() -> Path:
    for cand in BASE_CANDIDATES:
        if not cand:
            continue
        p = Path(cand)
        if (p / "data" / "sec_quantiacs" / "processed" / "m1_empresas_m2.csv").is_file():
            return p.resolve()
    for cand in BASE_CANDIDATES:
        if not cand:
            continue
        p = Path(cand)
        if (p / "data" / "sec_quantiacs").exists() or list(p.glob("*.nc")):
            return p.resolve()
    return Path(".").resolve()


def cargar_snapshot_m1_m5(base_dir: Path) -> pd.DataFrame:
    """
    Lee SOLO las columnas reales que exportan tus notebooks M1..M5.
    Nota metodológica: como M1..M5 actuales son un snapshot puntual,
    NO deben mezclarse hacia atrás en un backtest histórico sin fecha
    'ultimo_filed <= t'.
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

    df = (
        s1.merge(s2, on=key, how="inner")
        .merge(s3, on=key, how="inner")
        .merge(s4, on=key, how="inner")
        .merge(s5, on=key, how="inner")
    )
    print(f"[+] Snapshot real M1..M5 consolidado: {len(df)} empresas x {df.shape[1]} columnas.", flush=True)
    return df


def _to_time_asset_df(da) -> pd.DataFrame:
    df = da.to_pandas()
    if not isinstance(df, pd.DataFrame):
        df = df.to_frame()
    # Si viene transpuesto (asset x time), transponer a time x asset
    if not isinstance(df.index, pd.DatetimeIndex) and isinstance(df.columns, pd.DatetimeIndex):
        df = df.T
    df.index = pd.to_datetime(df.index)
    return df.sort_index().astype(float)


def _try_extract_ohlcv(nc_path: Path):
    """
    Intenta extraer (close, high, low, vol) desde un archivo .nc
    (soporta DataArray con coordenada 'field' o Dataset con variables).
    """
    try:
        da = xr.open_dataarray(nc_path)
        if "field" in da.coords:
            fields_raw = [str(f) for f in da.coords["field"].values]
            fmap = {f.lower(): f for f in fields_raw}
            c_key = next((fmap[k] for k in ("close", "adj_close", "adjclose") if k in fmap), None)
            if c_key is not None:
                c = _to_time_asset_df(da.sel(field=c_key))
                h = _to_time_asset_df(da.sel(field=fmap["high"])) if "high" in fmap else c.copy()
                l = _to_time_asset_df(da.sel(field=fmap["low"])) if "low" in fmap else c.copy()
                v = _to_time_asset_df(da.sel(field=fmap["vol"])) if "vol" in fmap else (
                    _to_time_asset_df(da.sel(field=fmap["volume"])) if "volume" in fmap else pd.DataFrame(1.0, index=c.index, columns=c.columns)
                )
                return c, h, l, v, fields_raw
            return None, None, None, None, fields_raw
    except Exception:
        pass

    try:
        ds = xr.open_dataset(nc_path)
        vars_raw = [str(v) for v in ds.data_vars]
        vmap = {v.lower(): v for v in vars_raw}

        # Caso A: variables top-level ('close', 'high', 'low', ...)
        c_key = next((vmap[k] for k in ("close", "adj_close", "adjclose") if k in vmap), None)
        if c_key is not None:
            c = _to_time_asset_df(ds[c_key])
            h = _to_time_asset_df(ds[vmap["high"]]) if "high" in vmap else c.copy()
            l = _to_time_asset_df(ds[vmap["low"]]) if "low" in vmap else c.copy()
            v = _to_time_asset_df(ds[vmap["vol"]]) if "vol" in vmap else (
                _to_time_asset_df(ds[vmap["volume"]]) if "volume" in vmap else pd.DataFrame(1.0, index=c.index, columns=c.columns)
            )
            return c, h, l, v, vars_raw

        # Caso B: formato Quantiacs empaquetado con ds['market'] (coordenada 'field')
        for m_name in ("market", "stocks", "prices", "ohlcv"):
            if m_name in vmap:
                mk = ds[vmap[m_name]]
                for coord_name in ("market_field", "field", "indicator", "fields"):
                    if coord_name in mk.coords:
                        f_raw = [str(f) for f in mk.coords[coord_name].values]
                        fmap = {f.lower(): f for f in f_raw}
                        mc_key = next((fmap[k] for k in ("close", "adj_close", "adjclose") if k in fmap), None)
                        if mc_key is not None:
                            c = _to_time_asset_df(mk.sel({coord_name: mc_key}))
                            h = _to_time_asset_df(mk.sel({coord_name: fmap["high"]})) if "high" in fmap else c.copy()
                            l = _to_time_asset_df(mk.sel({coord_name: fmap["low"]})) if "low" in fmap else c.copy()
                            v = _to_time_asset_df(mk.sel({coord_name: fmap["vol"]})) if "vol" in fmap else (
                                _to_time_asset_df(mk.sel({coord_name: fmap["volume"]})) if "volume" in fmap else pd.DataFrame(1.0, index=c.index, columns=c.columns)
                            )
                            return c, h, l, v, [f"{m_name}:{f}" for f in f_raw]
                return None, None, None, None, [f"{m_name} dims={mk.dims} coords={list(mk.coords)}"]

        return None, None, None, None, vars_raw
    except Exception as exc:
        return None, None, None, None, [f"error: {exc}"]


def cargar_ohlcv_local(root: Path):
    """
    Busca todos los archivos .nc bajo root y elige automáticamente el primero
    que contenga precios OHLC ('close').
    """
    candidates = []
    seen = set()
    for p in list(root.glob("*.nc")) + list(root.rglob("*.nc")):
        rp = p.resolve()
        if rp not in seen:
            seen.add(rp)
            candidates.append(rp)

    # Priorizar nombres que suelen contener precios de mercado
    def _rank(p: Path) -> tuple[int, str]:
        name = p.name.lower()
        if "close" in name or "price" in name or "ohlc" in name or "market" in name or "ndx" in name or "stocks" in name:
            return (0, name)
        if "base" in name or "quantiacs" in name:
            return (1, name)
        return (2, name)

    candidates.sort(key=_rank)
    if not candidates:
        print("[!] No se encontró ningún archivo .nc bajo:", root, flush=True)
        return None

    print(f"[i] Archivos .nc encontrados ({len(candidates)}):", flush=True)
    for p in candidates:
        c, h, l, v, info = _try_extract_ohlcv(p)
        if c is not None and len(c) > 300:
            print(f"    -> USANDO {p.name} | shape={c.shape} | rango={c.index.min().date()} -> {c.index.max().date()}", flush=True)
            return c, h, l, v
        print(f"    -> Omitido {p.name} (campos={info[:8]})", flush=True)

    print("[!] Ningún .nc encontrado contiene un campo 'close' válido con >300 días.", flush=True)
    return None


class _DAWrapper:
    def __init__(self, df: pd.DataFrame):
        self._df = df

    def to_pandas(self) -> pd.DataFrame:
        return self._df.copy()


class _PanelWrapper:
    def __init__(self, c: pd.DataFrame, h: pd.DataFrame, l: pd.DataFrame, v: pd.DataFrame):
        self._m = {"close": c, "high": h, "low": l, "vol": v}
        self.coords = {"field": type("C", (), {"values": list(self._m.keys())})()}

    def sel(self, field: str) -> _DAWrapper:
        return _DAWrapper(self._m[field])


def evaluar_ablacion_walk_forward(
    close: pd.DataFrame,
    high: pd.DataFrame,
    low: pd.DataFrame,
    vol: pd.DataFrame,
    universe_assets: list[str] | None = None,
) -> None:
    """
    Evalúa cada familia por separado + Ensamble Stacking OOF Purgado sobre
    datos históricos OHLC estrictamente causales (sin look-ahead).
    """
    import strategy_quantiacs_ml as m9

    # Recortar a la ventana con warmup + universo de M1 (comparación justa con M8)
    close = close.loc[WARMUP_START:].copy()
    high = high.loc[WARMUP_START:].copy()
    low = low.loc[WARMUP_START:].copy()
    vol = vol.loc[WARMUP_START:].copy()

    if USE_M1_UNIVERSE and universe_assets:
        keep_cols = [c for c in close.columns if str(c) in set(universe_assets)]
        if len(keep_cols) >= 30:
            close = close[keep_cols]
            high = high[keep_cols]
            low = low[keep_cols]
            vol = vol[keep_cols]
            print(f"[i] Universo filtrado a M1: {len(keep_cols)} activos (mismo universo que M1..M8).", flush=True)

    m9.USE_FUNDAMENTALS = False  # En local usamos _PanelWrapper OHLCV sin llamadas remotas
    t0 = time.perf_counter()
    feats_z, c_df, atr_pct, liq_df = m9.build_feature_panels(_PanelWrapper(close, high, low, vol))
    _fit_purged_stacking = m9._fit_purged_stacking
    _build_training_matrix = m9._build_training_matrix
    feat_names = list(feats_z.keys())
    ret_1d = c_df.pct_change(fill_method=None).fillna(0.0)
    dates = c_df.index

    strat_names = ["EW_BENCH", "RIDGE", "GBR", "MLP", "STACK_OOF"]
    equity = {k: [1.0] for k in strat_names}
    prev_w = {k: np.zeros(c_df.shape[1]) for k in strat_names}
    eval_start_ts = pd.Timestamp(START_EVAL_DATE)
    start_pos = int(np.searchsorted(dates, eval_start_ts))
    start_pos = max(start_pos, 300)
    rebal_indices = list(range(start_pos, len(dates) - 2, 21))
    print(
        f"[i] Corriendo Walk-Forward causal: {len(rebal_indices)} rebalanceos mensuales "
        f"({dates[rebal_indices[0]].date()} -> {dates[-1].date()}, {c_df.shape[1]} activos)...",
        flush=True,
    )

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
        for name, mdl in models:
            vec = np.full(c_df.shape[1], np.nan)
            if np.any(ok):
                vec[ok] = mdl.predict(mat_t[ok])
            preds_dict[name.upper()] = vec

        stack_vec = np.full(c_df.shape[1], np.nan)
        if np.any(ok):
            P = np.column_stack([preds_dict["RIDGE"][ok], preds_dict["GBR"][ok], preds_dict["MLP"][ok]])
            stack_vec[ok] = P @ meta_w
        preds_dict["STACK_OOF"] = stack_vec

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

        for k in strat_names:
            turnover_vec = np.abs(target_weights[k] - prev_w[k])
            cost_rebal = float(np.sum(turnover_vec * 0.04 * atr_t))
            prev_w[k] = target_weights[k]
            for d in range(t_idx + 1, end_t + 1):
                r_port = float(np.nansum(target_weights[k] * ret_1d.iloc[d].values))
                if d == t_idx + 1:
                    r_port -= cost_rebal
                equity[k].append(equity[k][-1] * (1.0 + r_port))

        if idx_pos == 0 or (idx_pos + 1) % 5 == 0 or (idx_pos + 1) == len(rebal_indices):
            print(f"    -> Rebalanceo {idx_pos + 1}/{len(rebal_indices)} ({dates[t_idx].date()}) · {time.perf_counter() - t0:.1f}s", flush=True)

    print("\n=== ABLACIÓN WALK-FORWARD CAUSAL (Fricción real 4% * ATR(14)/P) ===", flush=True)
    rows_out = []
    for k in strat_names:
        eq = np.array(equity[k])
        if len(eq) < 30:
            continue
        r = np.diff(eq) / eq[:-1]
        vol_a = float(np.std(r) * np.sqrt(252))
        cagr = float((eq[-1] ** (252.0 / len(r))) - 1.0)
        sharpe = float((np.mean(r) * 252.0) / max(vol_a, 1e-8))
        peak = np.maximum.accumulate(eq)
        max_dd = float(np.min(eq / peak - 1.0))
        print(f"  {k:<12} | Sharpe={sharpe:+.3f} | CAGR={cagr*100:+6.2f}% | Vol={vol_a*100:5.2f}% | MaxDD={max_dd*100:6.2f}%", flush=True)
        rows_out.append({
            "estrategia": k,
            "sharpe_neto": round(sharpe, 4),
            "cagr_pct": round(cagr * 100.0, 2),
            "vol_pct": round(vol_a * 100.0, 2),
            "max_dd_pct": round(max_dd * 100.0, 2),
        })

    if rows_out:
        pd.DataFrame(rows_out).to_csv("m9_ablacion_local.csv", index=False, encoding="utf-8-sig")
        print("\n[+] Guardado m9_ablacion_local.csv — súbelo en Quantic Pipeline Studio -> Centro ML (M9).", flush=True)


if __name__ == "__main__":
    root = detectar_raiz()
    print(f"[+] Raíz detectada: {root}", flush=True)
    m1_assets = None
    try:
        df_snap = cargar_snapshot_m1_m5(root)
        print(df_snap.head(3).to_string(index=False), flush=True)
        if "asset" in df_snap.columns:
            m1_assets = df_snap["asset"].astype(str).tolist()
    except FileNotFoundError as exc:
        print(f"[AVISO] {exc}", flush=True)

    if not HAS_XARRAY:
        raise ImportError("xarray no está instalado en este entorno.")

    ohlcv = cargar_ohlcv_local(root)
    if ohlcv is not None:
        c, h, l, v = ohlcv
        evaluar_ablacion_walk_forward(c, h, l, v, universe_assets=m1_assets)
