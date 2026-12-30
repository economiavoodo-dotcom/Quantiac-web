# Quantic Pipeline Studio — Guía Completa (`v1.4.1`)

Esta guía resume el mapa de las 8 pestañas de **Quantic Pipeline Studio**, los archivos ejecutables para **Jupyter / Quantiacs Cloud** y las correcciones de rigor cuantitativo aplicadas en `v1.4.1`.

---

## 1. Mapa de las 8 pestañas (conectadas por activo en estudio)

1. **Resumen Pipeline (`M1–M9`)** — Visión general del flujo (`214` empresas → `28` candidatas → `15` posiciones activas → backtest causal `M8` y evolución `M9`).
2. **Selección y Valoración (`M1–M2`)** — Estación DCF aplicable a cualquier empresa (ticker editable o carga de `m2_valoraciones.csv`), escenarios **Bear / Base / Bull**, sensibilidad **5×5 WACC × g∞**, cruce por múltiplos del arquetipo (`EV/EBITDA`, `EV/Ventas`), auditoría `M1` y botón de envío directo a `M3–M4` o `M5`.
3. **Markov y Reverse DCF (`M3–M4`)** — Tablas interactivas con las salidas reales de tus notebooks (`M3` y `M4`) + carga de `m3_resultados_trayectorias.csv` y `m4_reverse_dcf.csv`, simulador de Puente de Markov (stop sugerido, `P_stop`, `Upside/Riesgo`, Kelly ¼ prudente), brecha de expectativas `g_base − g_imp` y matriz `WACC × Precio`.
4. **Filtro Econométrico (`M5`)** — Tabla real `M5` + carga de `m5_filtro_econometrico.csv`, **laboratorio CSV local** para analizar cualquier acción o índice (`date, close` o `OHLC` → Runs Test, `asAR(1)`, ATR(14), ES95 y MaxDD), simulador GIRF y universo clicable de las 28 candidatas.
5. **Portafolio y Pesos (`M6`)** — Incluye `Snapshot M6` (15 posiciones activas, tope `u_eff`, caja), **Laboratorio de Pesos** (`Michaud M6` vs `HRP`, `ERC`, `Mean–CVaR`, `Mean–CDaR` y `Black–Litterman` con limpieza de covarianza `Ledoit–Wolf`, `RMT Marčenko–Pastur` y `Tyler M-estimador`, espectro de autovalores, `ENB`, estrés de correlación, `MRC/RC%` y carga de CSV local de retornos) y **Exportar Plataforma** (`Quantiacs`, `WorldQuant BRAIN` y `CSV estándar`).
6. **Técnico y Costos (`M7`)** — Las 15 posiciones clicables con diagnóstico individual (`G_entry`, `delta_J`, `IC90`, margen de racha), barras comparativas `ΔU` vs `κ × Costo` y calculadora en dólares de fricción Quantiacs (`4% × ATR(14)/P`) y días de equilibrio ida/vuelta.
7. **Backtest Quantiacs (`M8`)** — Ablaciones reales (`A0–A3`), bucle de aprendizaje lento (`beta_red: 0.350 → 0.387`) y adaptador `strategy_quantiacs_m8.py`.
8. **Centro ML (`M9`)** — Configurador visual, cola de experimentos A/B, descarga de `strategy_quantiacs_ml.py` y notebooks `v1.2–v1.4`, y visor local de CSV.

---

## 2. Archivos ejecutables (Python y Jupyter)

| Archivo | Dónde se corre | Qué hace |
| :--- | :--- | :--- |
| `Modulo_9_v1_4_Experimentos.ipynb` | Jupyter / Quantiacs | Ablación 1-variable-a-la-vez de los módulos `M5`, `M6` y `USE_VOL_TARGET` reutilizando la caché SEC en RAM. |
| `strategy_quantiacs_ml.py` (`v1.4.1`) | Quantiacs Cloud / Jupyter | Ensamble causal (`Ridge` / `Ridge+GBR+MLP OOF`), `Ledoit-Wolf`, `GVB F-test`, `Michaud REF`, `d²`, `Hamilton MS-AR + asAR`, `EVT/GPD + HDR + GIRF` y `USE_VOL_TARGET` causal. |
| `build_panel_pit_m1.py` | Tu PC local | Crea `m1_panel_fundamental_pit.csv` usando estrictamente `filed <= fecha_corte`. |
| `entrenar_ml_causal_real.py` | Tu PC local | Compara `EW_BENCH`, `RIDGE`, `GBR`, `MLP` y `STACK_OOF` sobre `.nc` con fricción real. |

---

## 3. Línea base verificada y correcciones `v1.4.1`

* **Línea base oficial de 20 años (`v13_RIDGE_MV_G30_42D`, `stocks_nasdaq100`, `2006-01-01 → 2026-12-23`):**
  Sharpe neto **1.0540** | Retorno **23.70%** | Volatilidad **22.49%** | MaxDD **-49.57%** | Turnover **2.89%** | **26.8 min**.
* **Todos los interruptores `v1.4`/`v1.4.1` vienen en `False` por defecto** para preservar exactamente esta línea base en ablaciones limpias.
* **Correcciones aplicadas en `v1.4.1`:**
  1. **Conflicto `Hamilton` vs `d²`:** cuando `d²` decide conservar `w_prev`, ahora sí respeta `target_exposure` (freno de caja de Hamilton, límites de cola EVT o *vol targeting*).
  2. **Prueba `F` de Gupta–Varga–Bodnar:** ahora recibe la **covarianza muestral (`ddof=1`)** en vez de la matriz con *shrinkage* Ledoit–Wolf, preservando la distribución `F` exacta.
  3. **Grados de libertad de `d²`:** usa `k - 1` cuando los pesos operan en el simplex completo (`sum(w) = 1`).
  4. **Sesgo de sobrevivencia en Hamilton:** `mkt_ret` promedia todo el universo líquido (`liq_row`) en lugar de restringirse solo a activos con `mu_ml` finito en toda la ventana.
  5. **Helper único `_compute_mu_h`**, sincronización de `days_held` en hits de caché de `predict()` y nuevo interruptor opcional **`USE_VOL_TARGET`** (`VOL_TARGET_ANNUAL=0.16`, `VOL_TARGET_LOOKBACK=63`, `VOL_TARGET_MIN_EXP=0.35`) para atacar el drawdown `-49.57%` de forma estrictamente causal.
