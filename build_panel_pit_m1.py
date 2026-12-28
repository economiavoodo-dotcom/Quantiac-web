# -*- coding: utf-8 -*-
"""
===============================================================================
EXTRACTOR POINT-IN-TIME (PIT) RÁPIDO DESDE LA CACHÉ SEC EDGAR DE MÓDULO 1
===============================================================================
Archivo: build_panel_pit_m1.py
Propósito:
  Reutiliza los archivos 'companyfacts.json' YA descargados por tu Módulo 1
  (NO vuelve a descargar informes de internet) y construye un panel histórico
  mensual (fecha_corte x asset) respetando estrictamente la fecha real de
  publicación:
      filed <= fecha_corte   (NUNCA end <= fecha_corte)

Optimización v2:
  - Escaneo lineal O(N) con tuplas (end, filed, -prio) y fechas ISO sin
    ordenar DataFrames dentro del bucle (de ~15+ min a pocos segundos).
  - Pre-alineación vectorizada de precios .nc para todas las fechas de corte.
  - Progreso en tiempo real (flush=True) empresa por empresa.

Entregable:
  data/sec_quantiacs/processed/m1_panel_fundamental_pit.csv
===============================================================================
"""

from __future__ import annotations

import json
import os
import time
from datetime import date
from pathlib import Path

import numpy as np
import pandas as pd

try:
    import xarray as xr
    HAS_XARRAY = True
except ImportError:
    HAS_XARRAY = False


# Rutas prioritarias del proyecto local
BASE_CANDIDATES = [
    os.environ.get("QUANTIC_BASE_PATH", "").strip(),
    r"C:\Users\socra\Desktop\Jupyter Notebook\Quantic Fundamental",
    ".",
    "..",
]

START_DATE = "2019-01-31"
FREQ = "ME"  # Mensual (fin de mes); usa "QE" si prefieres trimestral

# Etiquetas US-GAAP en orden de prioridad (alineadas con Modulo 1)
TAGS: dict[str, list[tuple[str, str]]] = {
    "revenue": [
        ("us-gaap", "RevenueFromContractWithCustomerExcludingAssessedTax"),
        ("us-gaap", "Revenues"),
        ("us-gaap", "SalesRevenueNet"),
    ],
    "operating_income": [
        ("us-gaap", "OperatingIncomeLoss"),
    ],
    "net_income": [
        ("us-gaap", "NetIncomeLoss"),
    ],
    "assets": [
        ("us-gaap", "Assets"),
    ],
    "liabilities": [
        ("us-gaap", "Liabilities"),
    ],
    "equity": [
        ("us-gaap", "StockholdersEquity"),
        ("us-gaap", "StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest"),
    ],
    "cash": [
        ("us-gaap", "CashAndCashEquivalentsAtCarryingValue"),
    ],
    "long_term_debt": [
        ("us-gaap", "LongTermDebtNoncurrent"),
        ("us-gaap", "LongTermDebt"),
    ],
    "ocf": [
        ("us-gaap", "NetCashProvidedByUsedInOperatingActivities"),
    ],
    "capex": [
        ("us-gaap", "PaymentsToAcquirePropertyPlantAndEquipment"),
    ],
    "shares": [
        ("dei", "EntityCommonStockSharesOutstanding"),
        ("us-gaap", "CommonStockSharesOutstanding"),
        ("us-gaap", "WeightedAverageNumberOfDilutedSharesOutstanding"),
    ],
}

FLOW_METRICS = {"revenue", "operating_income", "net_income", "ocf", "capex"}
VALID_FORMS = {"10-K", "10-K/A", "10-Q", "10-Q/A"}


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


def _parse_iso_days(s: str) -> int | None:
    try:
        return date.fromisoformat(s[:10]).toordinal()
    except Exception:
        return None


def _extract_raw_rows(facts_root: dict, metric: str) -> list[tuple[str, str, int, float, int | None]]:
    """
    Devuelve lista de tuplas (filed_iso, end_iso, neg_prio, val, dur_days)
    filtrando solo formularios 10-K / 10-Q (y enmiendas) con datos válidos.
    """
    unit_pref = "shares" if metric == "shares" else "USD"
    rows: list[tuple[str, str, int, float, int | None]] = []
    for prio, (ns, tag) in enumerate(TAGS[metric]):
        entries = facts_root.get(ns, {}).get(tag, {}).get("units", {}).get(unit_pref)
        if not entries:
            continue
        neg_prio = -prio
        for e in entries:
            form = e.get("form")
            if form not in VALID_FORMS:
                continue
            filed = e.get("filed")
            end = e.get("end")
            val = e.get("val")
            if not filed or not end or val is None:
                continue
            try:
                f_val = float(val)
            except (TypeError, ValueError):
                continue
            filed_s = str(filed)[:10]
            end_s = str(end)[:10]
            dur: int | None = None
            start = e.get("start")
            if start:
                d_end = _parse_iso_days(end_s)
                d_start = _parse_iso_days(str(start)[:10])
                if d_end is not None and d_start is not None:
                    dur = d_end - d_start
            rows.append((filed_s, end_s, neg_prio, f_val, dur))
    return rows


def _scan_pit_best(
    rows: list[tuple[str, str, int, float]],
    cutoffs_iso: list[str],
) -> np.ndarray:
    """
    Escaneo lineal O(N_rows + N_cutoffs) respetando estrictamente filed <= cutoff.
    Prioridad exacta: mayor end, luego mayor filed, luego menor prio (mayor neg_prio).
    """
    n_cut = len(cutoffs_iso)
    out = np.full(n_cut, np.nan, dtype=np.float64)
    if not rows:
        return out

    rows.sort(key=lambda r: r[0])  # ordenar una sola vez por filed ascendente
    n_rows = len(rows)
    i = 0
    best_key: tuple[str, str, int] | None = None
    best_val = np.nan

    for k, cutoff in enumerate(cutoffs_iso):
        while i < n_rows and rows[i][0] <= cutoff:
            filed_s, end_s, neg_prio, val = rows[i]
            key = (end_s, filed_s, neg_prio)
            if best_key is None or key > best_key:
                best_key = key
                best_val = val
            i += 1
        out[k] = best_val

    return out


def _compute_metric_series(
    facts_root: dict,
    metric: str,
    cutoffs_iso: list[str],
) -> np.ndarray:
    raw = _extract_raw_rows(facts_root, metric)
    if not raw:
        return np.full(len(cutoffs_iso), np.nan, dtype=np.float64)

    all_rows = [(f, e, np_, v) for (f, e, np_, v, _) in raw]
    if metric not in FLOW_METRICS:
        return _scan_pit_best(all_rows, cutoffs_iso)

    annual_rows = [(f, e, np_, v) for (f, e, np_, v, d) in raw if d is not None and 330 <= d <= 390]
    quarterly_rows = [(f, e, np_, v) for (f, e, np_, v, d) in raw if d is not None and 80 <= d <= 100]

    best_ann = _scan_pit_best(annual_rows, cutoffs_iso)
    best_qtr = _scan_pit_best(quarterly_rows, cutoffs_iso) * 4.0
    best_all = _scan_pit_best(all_rows, cutoffs_iso)

    # Prioridad idéntica a la v1: anual > trimestral anualizado (x4) > último reporte disponible
    res = np.where(np.isfinite(best_ann), best_ann, np.where(np.isfinite(best_qtr), best_qtr, best_all))
    return res


def _find_companyfacts_path(raw_dir: Path, cik_val) -> Path | None:
    cik_str = str(cik_val).strip().split(".")[0].zfill(10)
    direct = raw_dir / cik_str / "companyfacts.json"
    if direct.is_file():
        return direct
    alt = raw_dir / f"CIK{cik_str}.json"
    if alt.is_file():
        return alt
    return None


def main() -> None:
    t0 = time.perf_counter()
    root = detectar_raiz()
    data_root = root / "data" / "sec_quantiacs"
    proc_dir = data_root / "processed"
    raw_dir = data_root / "raw" / "sec"
    if not raw_dir.exists():
        for cand in [data_root / "raw", data_root / "sec_raw", root / "raw"]:
            if cand.exists():
                raw_dir = cand
                break

    print(f"[i] Carpeta raíz detectada: {root}", flush=True)
    print(f"[i] Carpeta caché SEC     : {raw_dir}", flush=True)

    m1_path = proc_dir / "m1_empresas_m2.csv"
    if not m1_path.is_file():
        raise FileNotFoundError(
            f"No se encontró {m1_path}. Ejecuta primero tu Módulo 1 o define QUANTIC_BASE_PATH."
        )

    df_m1 = pd.read_csv(m1_path)
    if "cik" not in df_m1.columns:
        raise ValueError("m1_empresas_m2.csv debe contener la columna 'cik'.")

    total_emp = len(df_m1)
    cutoffs = pd.date_range(START_DATE, pd.Timestamp.today().normalize(), freq=FREQ)
    cutoffs_iso = [c.strftime("%Y-%m-%d") for c in cutoffs]
    n_cut = len(cutoffs_iso)
    print(f"[i] Empresas en M1: {total_emp} | Cortes mensuales: {n_cut} ({cutoffs_iso[0]} -> {cutoffs_iso[-1]})", flush=True)

    # Pre-alineación vectorizada de precios .nc (soporta DataArray y Dataset['market'] con market_field)
    price_at_cutoffs: pd.DataFrame | None = None
    nc_files = list(root.glob("*.nc")) + list(data_root.glob("*.nc")) + list(root.rglob("*.nc"))
    if HAS_XARRAY and nc_files:
        seen_nc: set[Path] = set()
        for nc_p in nc_files:
            rp = nc_p.resolve()
            if rp in seen_nc:
                continue
            seen_nc.add(rp)
            close_df: pd.DataFrame | None = None
            try:
                da = xr.open_dataarray(rp)
                for cn in ("market_field", "field", "indicator", "fields"):
                    if cn in da.coords:
                        fmap = {str(f).lower(): str(f) for f in da.coords[cn].values}
                        if "close" in fmap:
                            close_df = da.sel({cn: fmap["close"]}).to_pandas()
                            break
            except Exception:
                pass
            if close_df is None:
                try:
                    ds = xr.open_dataset(rp)
                    vmap = {str(v).lower(): str(v) for v in ds.data_vars}
                    if "close" in vmap:
                        close_df = ds[vmap["close"]].to_pandas()
                    elif "market" in vmap:
                        mk = ds[vmap["market"]]
                        for cn in ("market_field", "field", "indicator", "fields"):
                            if cn in mk.coords:
                                fmap = {str(f).lower(): str(f) for f in mk.coords[cn].values}
                                if "close" in fmap:
                                    close_df = mk.sel({cn: fmap["close"]}).to_pandas()
                                    break
                except Exception:
                    pass
            if close_df is not None:
                if not isinstance(close_df.index, pd.DatetimeIndex) and isinstance(close_df.columns, pd.DatetimeIndex):
                    close_df = close_df.T
                close_df.index = pd.to_datetime(close_df.index)
                close_df = close_df.sort_index().astype(float)
                price_at_cutoffs = close_df.reindex(close_df.index.union(cutoffs)).sort_index().ffill().reindex(cutoffs)
                print(f"[+] Precios cargados y alineados desde {rp.name}: {close_df.shape}", flush=True)
                break
        if price_at_cutoffs is None:
            print("[AVISO] Ningún archivo .nc contenía un campo 'close' legible; se exportarán solo métricas contables.", flush=True)
    else:
        print("[i] Sin archivo .nc de precios; se calcularán solo métricas contables.", flush=True)

    chunks: list[pd.DataFrame] = []
    procesadas = 0
    sin_cache = 0
    nan_arr = np.full(n_cut, np.nan, dtype=np.float64)

    for idx, row_dict in enumerate(df_m1.to_dict("records"), start=1):
        asset = str(row_dict.get("asset", row_dict.get("ticker", "")))
        ticker = str(row_dict.get("ticker", asset))
        cf_path = _find_companyfacts_path(raw_dir, row_dict["cik"])
        if cf_path is None:
            sin_cache += 1
            continue

        try:
            with cf_path.open("r", encoding="utf-8") as fh:
                facts_root = json.load(fh).get("facts", {})
        except Exception:
            sin_cache += 1
            continue

        vals = {m: _compute_metric_series(facts_root, m, cutoffs_iso) for m in TAGS}

        # Máscara de fechas donde existe al menos un dato fundamental
        valid_mask = np.zeros(n_cut, dtype=bool)
        for arr in vals.values():
            valid_mask |= np.isfinite(arr)
        if not np.any(valid_mask):
            procesadas += 1
            continue

        rev = vals["revenue"]
        ebit = vals["operating_income"]
        ni = vals["net_income"]
        assets = vals["assets"]
        liab = vals["liabilities"]
        eq = vals["equity"]
        cash = np.where(np.isfinite(vals["cash"]), vals["cash"], 0.0)
        debt = np.where(np.isfinite(vals["long_term_debt"]), vals["long_term_debt"], 0.0)
        ocf = vals["ocf"]
        capex = np.where(np.isfinite(vals["capex"]), np.abs(vals["capex"]), 0.0)
        shares = vals["shares"]
        fcf = np.where(np.isfinite(ocf), ocf - capex, np.nan)

        if price_at_cutoffs is not None and asset in price_at_cutoffs.columns:
            price = price_at_cutoffs[asset].to_numpy(dtype=np.float64)
        else:
            price = nan_arr

        mkt_cap = np.where(np.isfinite(price) & np.isfinite(shares) & (shares > 0), price * shares, np.nan)
        net_debt = debt - cash
        ev = np.where(np.isfinite(mkt_cap), mkt_cap + net_debt, np.nan)
        inv_cap_raw = eq + debt - cash
        invested_capital = np.where(np.isfinite(eq) & (inv_cap_raw > 0), inv_cap_raw, np.nan)

        with np.errstate(divide="ignore", invalid="ignore"):
            ebit_margin = np.where(np.isfinite(ebit) & np.isfinite(rev) & (rev > 0), ebit / rev, np.nan)
            net_margin = np.where(np.isfinite(ni) & np.isfinite(rev) & (rev > 0), ni / rev, np.nan)
            roe = np.where(np.isfinite(ni) & np.isfinite(eq) & (eq > 0), ni / eq, np.nan)
            roic = np.where(np.isfinite(ebit) & np.isfinite(invested_capital), ebit * 0.79 / invested_capital, np.nan)
            leverage = np.where(np.isfinite(liab) & np.isfinite(assets) & (assets > 0), liab / assets, np.nan)
            earnings_yield = np.where(np.isfinite(ni) & np.isfinite(mkt_cap) & (mkt_cap > 0), ni / mkt_cap, np.nan)
            fcf_yield = np.where(np.isfinite(fcf) & np.isfinite(ev) & (ev > 0), fcf / ev, np.nan)
            book_to_price = np.where(np.isfinite(eq) & np.isfinite(mkt_cap) & (mkt_cap > 0), eq / mkt_cap, np.nan)

        chunk = pd.DataFrame(
            {
                "date": np.array(cutoffs_iso, dtype=object)[valid_mask],
                "asset": asset,
                "ticker": ticker,
                "price_pit": price[valid_mask],
                "mkt_cap_pit": mkt_cap[valid_mask],
                "ev_pit": ev[valid_mask],
                "revenue_pit": rev[valid_mask],
                "ebit_pit": ebit[valid_mask],
                "net_income_pit": ni[valid_mask],
                "fcf_pit": fcf[valid_mask],
                "ebit_margin_pit": ebit_margin[valid_mask],
                "net_margin_pit": net_margin[valid_mask],
                "roe_pit": roe[valid_mask],
                "roic_pit": roic[valid_mask],
                "leverage_pit": leverage[valid_mask],
                "earnings_yield_pit": earnings_yield[valid_mask],
                "fcf_yield_pit": fcf_yield[valid_mask],
                "book_to_price_pit": book_to_price[valid_mask],
            }
        )
        chunks.append(chunk)
        procesadas += 1

        if procesadas % 20 == 0 or idx == total_emp:
            elapsed = time.perf_counter() - t0
            print(f"    -> Progreso: {idx}/{total_emp} empresas ({procesadas} con caché, {elapsed:.1f}s)", flush=True)

    if not chunks:
        raise RuntimeError(
            f"No se generó ninguna fila PIT (procesadas={procesadas}, sin_cache={sin_cache}, raw_dir={raw_dir}). "
            "Verifica la ruta de tus companyfacts.json."
        )

    out_df = pd.concat(chunks, ignore_index=True).sort_values(["asset", "date"]).reset_index(drop=True)
    out_df["rev_growth_yoy_pit"] = out_df.groupby("asset")["revenue_pit"].pct_change(12, fill_method=None)
    out_df["ebit_growth_yoy_pit"] = out_df.groupby("asset")["ebit_pit"].pct_change(12, fill_method=None)

    out_path = proc_dir / "m1_panel_fundamental_pit.csv"
    out_df.to_csv(out_path, index=False, encoding="utf-8-sig")
    elapsed_total = time.perf_counter() - t0
    print(f"\n[+] Panel PIT exportado en {elapsed_total:.1f}s: {out_path}", flush=True)
    print(f"    -> Empresas procesadas: {procesadas} | Omitidas sin caché: {sin_cache}", flush=True)
    print(f"    -> Filas totales (date x asset): {len(out_df)} | Rango: {out_df['date'].min()} -> {out_df['date'].max()}", flush=True)


if __name__ == "__main__":
    main()
