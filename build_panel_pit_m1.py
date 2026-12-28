# -*- coding: utf-8 -*-
"""
===============================================================================
EXTRACTOR POINT-IN-TIME (PIT) DESDE LA CACHÉ SEC EDGAR DE MÓDULO 1
===============================================================================
Archivo: build_panel_pit_m1.py
Propósito:
  Reutiliza los archivos 'companyfacts.json' YA descargados por tu Módulo 1
  (NO vuelve a descargar informes de internet) y construye un panel histórico
  mensual (fecha_corte x asset) respetando estrictamente la fecha real de
  publicación:
      filed <= fecha_corte   (NUNCA end <= fecha_corte)

Entregable:
  data/sec_quantiacs/processed/m1_panel_fundamental_pit.csv
  Listo para entrenar Machine Learning sin sesgo look-ahead junto con los
  precios diarios de tu archivo quantiacs_base_18_indicadores.nc.
===============================================================================
"""

from __future__ import annotations

import json
import os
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
]

START_DATE = "2019-01-31"
FREQ = "ME"  # Mensual (fin de mes); usa "QE" si prefieres trimestral
MIN_FILING_AGE_CHECK = 0  # filed <= corte (estricto)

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
        if (p / "data" / "sec_quantiacs").exists() or list(p.glob("*.nc")):
            return p
    return Path(".")


def _extract_fact_series(facts_root: dict, metric: str) -> pd.DataFrame:
    """Extrae todos los registros históricos USD/shares con su fecha 'filed'."""
    rows = []
    unit_pref = "shares" if metric == "shares" else "USD"
    for ns, tag in TAGS[metric]:
        node = facts_root.get(ns, {}).get(tag, {})
        units = node.get("units", {})
        entries = units.get(unit_pref, [])
        if not entries:
            continue
        for e in entries:
            form = str(e.get("form", ""))
            if form not in VALID_FORMS:
                continue
            filed = e.get("filed")
            end = e.get("end")
            val = e.get("val")
            if not filed or not end or val is None:
                continue
            # Duración aproximada en días para distinguir anual (~365d) de trimestral (~90d)
            start = e.get("start")
            dur = None
            if start:
                try:
                    dur = (pd.Timestamp(end) - pd.Timestamp(start)).days
                except Exception:
                    dur = None
            rows.append(
                {
                    "filed": pd.Timestamp(filed),
                    "end": pd.Timestamp(end),
                    "val": float(val),
                    "dur": dur,
                    "form": form,
                    "prio": TAGS[metric].index((ns, tag)),
                }
            )
    if not rows:
        return pd.DataFrame(columns=["filed", "end", "val", "dur", "form", "prio"])
    return pd.DataFrame(rows)


def _pit_value(df_fact: pd.DataFrame, cutoff: pd.Timestamp, is_flow: bool) -> float:
    """
    Devuelve el valor más reciente conocido en 'cutoff' (filed <= cutoff).
    Para flujos (revenue, EBIT, net_income, OCF, capex), prioriza ejercicios
    anuales (330..390 días) para mantener escala comparable entre empresas.
    """
    if df_fact.empty:
        return np.nan
    sub = df_fact[df_fact["filed"] <= cutoff]
    if sub.empty:
        return np.nan

    if is_flow:
        annual = sub[sub["dur"].between(330, 390, inclusive="both")]
        if not annual.empty:
            sub = annual
        else:
            # Si solo hay trimestral (80..100d), anualiza x4 como aproximación trazable
            quarterly = sub[sub["dur"].between(80, 100, inclusive="both")]
            if not quarterly.empty:
                best = quarterly.sort_values(["end", "filed", "prio"], ascending=[False, False, True]).iloc[0]
                return float(best["val"]) * 4.0

    best = sub.sort_values(["end", "filed", "prio"], ascending=[False, False, True]).iloc[0]
    return float(best["val"])


def _find_companyfacts_path(raw_dir: Path, cik_val) -> Path | None:
    cik_str = str(cik_val).strip().split(".")[0].zfill(10)
    direct = raw_dir / cik_str / "companyfacts.json"
    if direct.is_file():
        return direct
    alt = raw_dir / f"CIK{cik_str}.json"
    if alt.is_file():
        return alt
    return None


def main():
    root = detectar_raiz()
    data_root = root / "data" / "sec_quantiacs"
    proc_dir = data_root / "processed"
    raw_dir = data_root / "raw" / "sec"
    if not raw_dir.exists():
        # Fallback común de carpetas raw en M1
        for cand in [data_root / "raw", data_root / "sec_raw", root / "raw"]:
            if cand.exists():
                raw_dir = cand
                break

    m1_path = proc_dir / "m1_empresas_m2.csv"
    if not m1_path.is_file():
        raise FileNotFoundError(f"No se encontró {m1_path}. Ejecuta primero tu Módulo 1 o define QUANTIC_BASE_PATH.")

    df_m1 = pd.read_csv(m1_path)
    if "cik" not in df_m1.columns:
        raise ValueError("m1_empresas_m2.csv debe contener la columna 'cik'.")

    # Precios opcionales para calcular ratios de valoración (FCF yield, Earnings yield, Book/Price)
    close_df = None
    nc_files = list(root.glob("*.nc")) + list(data_root.glob("*.nc"))
    if HAS_XARRAY and nc_files:
        try:
            ds = xr.open_dataarray(nc_files[0])
            close_df = ds.sel(field="close").to_pandas().sort_index()
            print(f"[+] Precios cargados desde {nc_files[0].name}: {close_df.shape}")
        except Exception as exc:
            print(f"[AVISO] No se pudo leer precios .nc: {exc}")

    cutoffs = pd.date_range(START_DATE, pd.Timestamp.today().normalize(), freq=FREQ)
    records = []
    procesadas = 0
    sin_cache = 0

    for _, row in df_m1.iterrows():
        asset = str(row.get("asset", row.get("ticker", "")))
        ticker = str(row.get("ticker", asset))
        cf_path = _find_companyfacts_path(raw_dir, row["cik"])
        if cf_path is None:
            sin_cache += 1
            continue

        try:
            data = json.loads(cf_path.read_text(encoding="utf-8"))
        except Exception:
            sin_cache += 1
            continue

        facts_root = data.get("facts", {})
        cache = {m: _extract_fact_series(facts_root, m) for m in TAGS}
        procesadas += 1

        for cutoff in cutoffs:
            vals = {m: _pit_value(cache[m], cutoff, m in FLOW_METRICS) for m in TAGS}
            if all(np.isnan(v) for v in vals.values()):
                continue

            rev = vals["revenue"]
            ebit = vals["operating_income"]
            ni = vals["net_income"]
            assets = vals["assets"]
            liab = vals["liabilities"]
            eq = vals["equity"]
            cash = vals["cash"] if np.isfinite(vals["cash"]) else 0.0
            debt = vals["long_term_debt"] if np.isfinite(vals["long_term_debt"]) else 0.0
            ocf = vals["ocf"]
            capex = abs(vals["capex"]) if np.isfinite(vals["capex"]) else 0.0
            shares = vals["shares"]
            fcf = (ocf - capex) if np.isfinite(ocf) else np.nan

            # Precio estricto <= cutoff (sin look-ahead)
            price = np.nan
            if close_df is not None and asset in close_df.columns:
                ser = close_df[asset].loc[:cutoff].dropna()
                if not ser.empty:
                    price = float(ser.iloc[-1])

            mkt_cap = (price * shares) if (np.isfinite(price) and np.isfinite(shares) and shares > 0) else np.nan
            net_debt = debt - cash
            ev = (mkt_cap + net_debt) if np.isfinite(mkt_cap) else np.nan
            invested_capital = (eq + debt - cash) if (np.isfinite(eq) and (eq + debt - cash) > 0) else np.nan

            rec = {
                "date": cutoff.strftime("%Y-%m-%d"),
                "asset": asset,
                "ticker": ticker,
                "price_pit": price,
                "mkt_cap_pit": mkt_cap,
                "ev_pit": ev,
                "revenue_pit": rev,
                "ebit_pit": ebit,
                "net_income_pit": ni,
                "fcf_pit": fcf,
                "ebit_margin_pit": (ebit / rev) if (np.isfinite(ebit) and np.isfinite(rev) and rev > 0) else np.nan,
                "net_margin_pit": (ni / rev) if (np.isfinite(ni) and np.isfinite(rev) and rev > 0) else np.nan,
                "roe_pit": (ni / eq) if (np.isfinite(ni) and np.isfinite(eq) and eq > 0) else np.nan,
                "roic_pit": (ebit * 0.79 / invested_capital) if (np.isfinite(ebit) and np.isfinite(invested_capital)) else np.nan,
                "leverage_pit": (liab / assets) if (np.isfinite(liab) and np.isfinite(assets) and assets > 0) else np.nan,
                "earnings_yield_pit": (ni / mkt_cap) if (np.isfinite(ni) and np.isfinite(mkt_cap) and mkt_cap > 0) else np.nan,
                "fcf_yield_pit": (fcf / ev) if (np.isfinite(fcf) and np.isfinite(ev) and ev > 0) else np.nan,
                "book_to_price_pit": (eq / mkt_cap) if (np.isfinite(eq) and np.isfinite(mkt_cap) and mkt_cap > 0) else np.nan,
            }
            records.append(rec)

    if not records:
        raise RuntimeError(
            f"No se generó ninguna fila PIT (procesadas={procesadas}, sin_cache={sin_cache}, raw_dir={raw_dir}). "
            "Verifica la ruta de tus companyfacts.json."
        )

    out_df = pd.DataFrame(records).sort_values(["asset", "date"]).reset_index(drop=True)
    # Crecimientos interanuales estrictamente PIT (12 meses atrás)
    out_df["rev_growth_yoy_pit"] = out_df.groupby("asset")["revenue_pit"].pct_change(12)
    out_df["ebit_growth_yoy_pit"] = out_df.groupby("asset")["ebit_pit"].pct_change(12)

    out_path = proc_dir / "m1_panel_fundamental_pit.csv"
    out_df.to_csv(out_path, index=False, encoding="utf-8-sig")
    print(f"[+] Panel PIT exportado: {out_path}")
    print(f"    -> Empresas procesadas: {procesadas} | Omitidas sin caché: {sin_cache}")
    print(f"    -> Filas totales (date x asset): {len(out_df)} | Rango: {out_df['date'].min()} -> {out_df['date'].max()}")


if __name__ == "__main__":
    main()
