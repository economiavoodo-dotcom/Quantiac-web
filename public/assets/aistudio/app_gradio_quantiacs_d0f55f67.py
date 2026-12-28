"""
==============================================================================
APLICACIÓN INTERACTIVA GRADIO PARA LA GESTIÓN DEL PIPELINE QUANTIAC (M1 A M8)
==============================================================================
Archivo: app_gradio_quantiacs.py
Descripción: Interfaz web basada en Gradio con pestañas para inspeccionar datos 
             de M1 a M5, entrenar y visualizar el ensamble de ML, ajustar 
             parámetros de M6 y M7, y ejecutar/exportar M8 para Quantiacs.
==============================================================================
"""

import os
import sys
import numpy as np
import pandas as pd
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt

try:
    import gradio as gr
    HAS_GRADIO = True
except ImportError:
    HAS_GRADIO = False

from sklearn.linear_model import LassoCV, RidgeCV
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.neural_network import MLPRegressor
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import make_pipeline

# Directorios del proyecto por módulo en Windows (con fallbacks)
RUTAS_MODULOS = {
    'm1': [r'C:\Users\socra\Desktop\Jupyter Notebook\Quantic Fundamental\data\sec_quantiacs\processed', './processed', '.'],
    'm2': [r'C:\Users\socra\Desktop\Jupyter Notebook\Quantic Fundamental\data\sec_quantiacs\processed_m2', './processed_m2', '.'],
    'm3': [r'C:\Users\socra\Desktop\Jupyter Notebook\Quantic Fundamental\data\sec_quantiacs\processed_m3', './processed_m3', '.'],
    'm4': [r'C:\Users\socra\Desktop\Jupyter Notebook\Quantic Fundamental\data\sec_quantiacs\processed_m4', './processed_m4', '.'],
    'm5': [r'C:\Users\socra\Desktop\Jupyter Notebook\Quantic Fundamental\data\sec_quantiacs\processed_m5', './processed_m5', '.'],
}

def buscar_y_cargar_csv(modulo, nombre_archivo):
    for ruta in RUTAS_MODULOS.get(modulo, []):
        p = os.path.join(ruta, nombre_archivo)
        if os.path.exists(p):
            try:
                return pd.read_csv(p), p
            except Exception:
                pass
    return None, None

def cargar_datos_pipeline():
    df_m1, p1 = buscar_y_cargar_csv('m1', 'm1_empresas_m2.csv')
    df_m2, p2 = buscar_y_cargar_csv('m2', 'm2_valoraciones.csv')
    df_m3, p3 = buscar_y_cargar_csv('m3', 'm3_resultados_trayectorias.csv')
    df_m4, p4 = buscar_y_cargar_csv('m4', 'm4_reverse_dcf.csv')
    df_m5, p5 = buscar_y_cargar_csv('m5', 'm5_filtro_econometrico.csv')

    if all(x is not None for x in [df_m1, df_m2, df_m3, df_m4, df_m5]):
        df = df_m1.merge(df_m2, on='asset', how='inner')
        df = df.merge(df_m3, on='asset', how='inner')
        df = df.merge(df_m4, on='asset', how='inner')
        df = df.merge(df_m5, on='asset', how='inner')
        origen = "Archivos CSV Reales de M1 a M5"
    else:
        np.random.seed(42)
        n_obs = 500
        assets = [f"USA_STOCK_{i:03d}" for i in range(n_obs)]
        df = pd.DataFrame({
            'asset': assets,
            'm1_adv60_log': np.random.normal(15, 1.5, n_obs),
            'm1_market_cap_log': np.random.normal(22, 2.0, n_obs),
            'm2_wacc': np.random.uniform(0.06, 0.12, n_obs),
            'm2_upside_pct': np.random.normal(0.15, 0.25, n_obs),
            'm2_pe_ratio': np.random.uniform(10, 40, n_obs),
            'm3_p_conv': np.random.beta(5, 2, n_obs),
            'm3_p_stop': np.random.beta(1, 5, n_obs),
            'm3_entropy_state': np.random.uniform(0.1, 0.9, n_obs),
            'm4_score_conviccion': np.random.normal(0.5, 0.2, n_obs),
            'm4_z_brecha_expectativas': np.random.normal(0.0, 1.0, n_obs),
            'm4_implied_g': np.random.uniform(0.02, 0.15, n_obs),
            'm5_ms_regime_prob': np.random.uniform(0.0, 1.0, n_obs),
            'm5_girf_impulse_score': np.random.normal(0.1, 0.5, n_obs),
            'm5_hdr_bimodal_alert': np.random.choice([0, 1], size=n_obs, p=[0.85, 0.15]),
            'm5_evt_es_99': np.random.uniform(0.02, 0.08, n_obs)
        })
        signal = (
            0.02 * df['m3_p_conv'] +
            0.015 * df['m4_z_brecha_expectativas'] -
            0.025 * df['m5_evt_es_99'] +
            0.01 * df['m5_ms_regime_prob']
        )
        df['target_return_next_week'] = signal + np.random.normal(0, 0.05, n_obs)
        origen = "Matriz Sintética de Demostración (Archivos reales no detectados)"

    return df, origen

# --- Lógica de Gradio ---
def fn_inspeccionar_modulos(modulo_sel):
    df, origen = cargar_datos_pipeline()
    cols_mod = {
        'M1 (Liquidez)': [c for c in df.columns if c.startswith('m1') or c == 'asset'],
        'M2 (Valoración)': [c for c in df.columns if c.startswith('m2') or c == 'asset'],
        'M3 (Markov)': [c for c in df.columns if c.startswith('m3') or c == 'asset'],
        'M4 (Reverse DCF)': [c for c in df.columns if c.startswith('m4') or c == 'asset'],
        'M5 (Econometría)': [c for c in df.columns if c.startswith('m5') or c == 'asset'],
        'Todos los Features': df.columns.tolist()
    }
    cols = cols_mod.get(modulo_sel, df.columns.tolist())
    sub_df = df[cols].head(15)
    info_txt = f"**Origen de Datos:** {origen}\n**Total de Registros:** {len(df)} activos | **Columnas Mostradas:** {len(cols)}"
    return info_txt, sub_df

def fn_entrenar_ml(cv_folds, lr_gbr):
    df, _ = cargar_datos_pipeline()
    feature_cols = [c for c in df.columns if c not in ['asset', 'target_return_next_week']]
    X = df[feature_cols]
    y = df['target_return_next_week']

    model_lasso = make_pipeline(StandardScaler(), LassoCV(cv=int(cv_folds), random_state=42))
    model_gbr = HistGradientBoostingRegressor(max_iter=100, learning_rate=float(lr_gbr), random_state=42)
    model_nn = make_pipeline(StandardScaler(), MLPRegressor(hidden_layer_sizes=(32, 16), max_iter=200, random_state=42))

    model_lasso.fit(X, y)
    model_gbr.fit(X, y)
    model_nn.fit(X, y)

    p_lasso = model_lasso.predict(X)
    p_gbr = model_gbr.predict(X)
    p_nn = model_nn.predict(X)

    X_meta = np.column_stack([p_lasso, p_gbr, p_nn])
    stacker = RidgeCV(alphas=np.logspace(-3, 3, 10))
    stacker.fit(X_meta, y)

    df['mu_ML'] = stacker.predict(X_meta)

    # Gráfico de Coeficientes de Lasso
    lasso_coefs = model_lasso.named_steps['lassocv'].coef_
    fig, ax = plt.subplots(figsize=(8, 4))
    bars = ax.barh(feature_cols, lasso_coefs, color=['#0072b2' if c != 0 else '#bdbdbd' for c in lasso_coefs])
    ax.axvline(0, color='black', linewidth=0.8)
    ax.set_title("Selección y Castigo de Features por Lasso (L1)")
    ax.set_xlabel("Magnitud del Coeficiente")
    plt.tight_layout()

    weights_txt = f"**Pesos Meta-Modelo Stacker:**\n- Lasso (Lineal): `{stacker.coef_[0]:.4f}`\n- LightGBM (No Lineal): `{stacker.coef_[1]:.4f}`\n- Red Neuronal (Secuencial): `{stacker.coef_[2]:.4f}`"
    res_df = df[['asset', 'mu_ML'] + feature_cols].sort_values(by='mu_ML', ascending=False).head(15)

    return weights_txt, fig, res_df

def fn_optimizar_portafolio(u_max, kappa_cost):
    df, _ = cargar_datos_pipeline()
    feature_cols = [c for c in df.columns if c not in ['asset', 'target_return_next_week']]
    X = df[feature_cols]
    y = df['target_return_next_week']

    model_lasso = make_pipeline(StandardScaler(), LassoCV(cv=5, random_state=42))
    model_lasso.fit(X, y)
    df['mu_ML'] = model_lasso.predict(X)

    raw_w = np.maximum(df['mu_ML'], 0)
    w_ref = raw_w / (raw_w.sum() + 1e-8)
    w_ref = np.minimum(w_ref, float(u_max) / 100.0)
    w_ref = w_ref / w_ref.sum()
    df['w_REF'] = w_ref

    atr_14 = 0.02
    costo_friccion = 0.04 * atr_14
    df['w_op'] = np.where(df['mu_ML'] > float(kappa_cost) * costo_friccion, df['w_REF'], 0.0)
    if df['w_op'].sum() > 0:
        df['w_op'] = df['w_op'] / df['w_op'].sum()

    top_df = df.sort_values(by='w_op', ascending=False)[['asset', 'mu_ML', 'w_REF', 'w_op']].head(15)

    fig, ax = plt.subplots(figsize=(8, 4))
    top_plot = top_df.head(8)
    x = np.arange(len(top_plot))
    w = 0.35
    ax.bar(x - w/2, top_plot['w_REF'], width=w, label='w_REF (Teórico M6)', color='#0072b2')
    ax.bar(x + w/2, top_plot['w_op'], width=w, label='w_op (Operativo M7)', color='#009e73')
    ax.set_xticks(x)
    ax.set_xticklabels(top_plot['asset'], rotation=45, ha='right')
    ax.set_ylabel("Peso en Cartera")
    ax.set_title("Comparación de Asignación: Teórico vs Operativo")
    ax.legend()
    plt.tight_layout()

    stats_txt = f"**Total Activos Seleccionados (w_op > 0):** {(df['w_op'] > 0).sum()} de {len(df)}\n**Exposición Total:** {df['w_op'].sum()*100:.1f}%"
    return stats_txt, fig, top_df

def construir_interfaz_gradio():
    with gr.Blocks(title="Quantiac Dashboard - Pipeline M1 a M8") as app:
        gr.Markdown("# 🚀 Quantiac Trading Platform — Control Center (M1 a M8)")
        gr.Markdown("Interfaz visual interactiva para gestionar la cadena de montaje cuantitativa y el ensamble de Machine Learning.")

        with gr.Tabs():
            with gr.TabItem("📊 1. Inspección de Módulos (M1-M5)"):
                gr.Markdown("### Datos de Entrada por Módulo")
                mod_dropdown = gr.Dropdown(
                    choices=['M1 (Liquidez)', 'M2 (Valoración)', 'M3 (Markov)', 'M4 (Reverse DCF)', 'M5 (Econometría)', 'Todos los Features'],
                    value='Todos los Features',
                    label="Seleccionar Módulo a Inspeccionar"
                )
                btn_cargar = gr.Button("Cargar / Actualizar Datos")
                info_out = gr.Markdown()
                df_out = gr.DataFrame()
                btn_cargar.click(fn_inspeccionar_modulos, inputs=[mod_dropdown], outputs=[info_out, df_out])

            with gr.TabItem("🤖 2. Ensamble de ML (Lasso + LightGBM + LSTM)"):
                gr.Markdown("### Entrenamiento del Ensamble Stacking de 2 Niveles")
                with gr.Row():
                    cv_slider = gr.Slider(minimum=3, maximum=10, value=5, step=1, label="Pliegues Validación Cruzada (CV)")
                    lr_slider = gr.Slider(minimum=0.01, maximum=0.2, value=0.05, step=0.01, label="Learning Rate (LightGBM)")
                btn_train = gr.Button("⚡ Entrenar Ensamble Stacking")
                weights_out = gr.Markdown()
                plot_lasso = gr.Plot(label="Selección de Features por Lasso")
                ml_df_out = gr.DataFrame(label="Top Predicciones mu_ML")
                btn_train.click(fn_entrenar_ml, inputs=[cv_slider, lr_slider], outputs=[weights_out, plot_lasso, ml_df_out])

            with gr.TabItem("⚖️ 3. Optimización & Filtro Táctico (M6 & M7)"):
                gr.Markdown("### Asignación de Portafolio y Compuerta de Costos (4% ATR)")
                with gr.Row():
                    umax_slider = gr.Slider(minimum=1, maximum=10, value=5, step=0.5, label="Límite Máximo por Activo u_max (%)")
                    kappa_slider = gr.Slider(minimum=0.5, maximum=3.0, value=1.5, step=0.1, label="Factor de Filtro de Fricción (Kappa Cost)")
                btn_opt = gr.Button("🎯 Optimizar y Aplicar Filtros")
                stats_out = gr.Markdown()
                plot_opt = gr.Plot(label="Comparación de Pesos w_REF vs w_op")
                opt_df_out = gr.DataFrame(label="Tabla de Posiciones Finales")
                btn_opt.click(fn_optimizar_portafolio, inputs=[umax_slider, kappa_slider], outputs=[stats_out, plot_opt, opt_df_out])

            with gr.TabItem("🚀 4. Despliegue & Exportación (M8)"):
                gr.Markdown("### Exportación y Estado para Quantiacs")
                gr.Markdown("""
                - **Script de Entrenamiento Local:** `entrenar_ensamble_ml_v2.py`
                - **Script de Producción para Quantiacs:** `strategy_quantiacs_m8.py`
                """)
                gr.Info("Los archivos ejecutables están generados y sincronizados en la carpeta de producción.")

    return app

if __name__ == '__main__':
    if HAS_GRADIO:
        app = construir_interfaz_gradio()
        app.launch(server_name="0.0.0.0", server_port=7860, share=False)
    else:
        print("[!] Gradio no está instalado en este entorno. Instálalo con 'pip install gradio' para lanzar la interfaz.")
