# Quantic Pipeline Studio — Guía Completa

Esta guía explica cada pestaña de **Quantic Pipeline Studio** y la ruta paso a paso para ejecutar tu modelo de Machine Learning (`M9`) en **Jupyter Notebook** o **Quantiacs Cloud** sin necesidad de programar.

---

## 1. Mapa de las 8 pestañas

1. **Resumen Pipeline (`M1–M8`)** — Visión general de todo el flujo (`214` empresas → `28` candidatas → `15` posiciones activas → backtest causal de `1,260` sesiones OOS), gráfico de ablación y atajos a cada módulo.
2. **Selección y Valoración (`M1–M2`)** — Distribución por 12 arquetipos industriales, auditoría de saneamiento contable (ROIC, watchlist, acciones diluidas) y calculadora DCF de 3 etapas en vivo.
3. **Markov y Reverse DCF (`M3–M4`)** — Simulador estocástico de Puente de Markov (referencia real CVS) y calculadora inversa de crecimiento implícito `g_imp` (referencia real DVA).
4. **Filtro Econométrico (`M5`)** — Diagnóstico real de BRK.B (Hamilton MS-AR, asAR/SETAR, EVT/GPD), simulador GIRF asimétrico y explorador de las 28 candidatas.
5. **Portafolio Michaud (`M6`)** — Pesos reales de las 15 posiciones activas, contribución de riesgo, simulador de tope por activo (`u_eff`) y reserva de caja con exportación CSV.
6. **Técnico y Costos (`M7`)** — Simulador de la compuerta estadística (`d²`) y de costos (`4% × ATR(14)/P`), más tabla filtrable por `G_entry`.
7. **Backtest Quantiacs (`M8`)** — Ablaciones reales (`A0–A3`), bucle de aprendizaje lento (`beta_red: 0.350 → 0.387`) y adaptador `strategy_quantiacs_m8.py`.
8. **Centro ML (`M9`)** — Configurador visual sin código para `strategy_quantiacs_ml.py`, registro comparativo de experimentos A/B, descarga de notebook Jupyter listo para ejecutar y visor local de archivos CSV.

---

## 2. Archivos ejecutables (Python y Jupyter)

| Archivo | Dónde se corre | Qué hace |
| :--- | :--- | :--- |
| `Modulo_9_ML_Quantiacs_v1_0.ipynb` | Jupyter / Colab / Quantiacs | Notebook guiado celda por celda (ejecución visual). |
| `strategy_quantiacs_ml.py` | Quantiacs Cloud / Jupyter | Ensamble Stacking OOF Purgado (`Ridge + GBR + MLP`), `Ledoit-Wolf`, `GMVP` y compuerta `4% × ATR(14)/P` con soporte nativo para `qnt.data.secgov_fundamental`. |
| `build_panel_pit_m1.py` | Tu PC local | Reutiliza los `companyfacts.json` ya descargados por `M1` y crea `m1_panel_fundamental_pit.csv` usando estrictamente `filed <= fecha_corte`. |
| `entrenar_ml_causal_real.py` | Tu PC local | Compara `EW_BENCH`, `RIDGE`, `GBR`, `MLP` y `STACK_OOF` sobre tu `.nc` con fricción real. |

---

## 3. Ruta recomendada para tu primera prueba real

1. En **Centro ML (M9)**, deja el interruptor en **Solo precio** y pulsa **Descargar ML personalizado** (`strategy_quantiacs_ml_precio.py`).
2. Cambia a **Precio + SEC** y vuelve a descargar (`strategy_quantiacs_ml_sec.py`).
3. Ejecuta ambos en **Quantiacs Cloud** (o abre `Modulo_9_ML_Quantiacs_v1_0.ipynb` y pulsa `Shift + Enter` en cada celda).
4. Registra los resultados reales (Sharpe, CAGR, Max DD, Turnover, Costo bps) en el **Comparador de Experimentos A/B** de **Centro ML (M9)** para ver si los fundamentales SEC *point-in-time* superan al modelo de solo precio y a tus referencias `M8`.
5. Sube cualquier `.csv` generado en la sección **Visualiza tus resultados CSV aquí mismo**.

---

## 4. Notas de rigor cuantitativo

- Los pesos y métricas `M1–M8` mostrados en la app provienen directamente de las salidas guardadas de tus 8 notebooks originales.
- Ningún experimento ML nuevo viene con números inventados: el comparador A/B parte únicamente de tus referencias verificadas (`A0–A3`) y espera tus ejecuciones reales.
- Causalidad temporal estricta: el entrenamiento usa únicamente etiquetas cerradas (`fecha <= t - HORIZON_DAYS`) con purga/embargo de `21` sesiones.
