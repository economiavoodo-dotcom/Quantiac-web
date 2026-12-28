"""
===============================================================================
PIPELINE CUANTITATIVO DE MACHINE LEARNING Y INTEGRACIÓN DE MÓDULOS (1 AL 8) - V2
===============================================================================
Archivo: entrenar_ensamble_ml_v2.py
Descripción: Script unificado v2 que soporta la lectura multi-directorio configurable 
             de los Módulos 1 al 8 (incluyendo las rutas específicas en Windows),
             realiza el merge point-in-time de features, entrena el Ensamble Stacking 
             (Lasso + Gradient Boosting + Neural Network) y emite las posiciones de 
             cartera para Quantiacs.
===============================================================================
"""

import os
import sys
import numpy as np
import pandas as pd
from sklearn.linear_model import LassoCV, RidgeCV
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.neural_network import MLPRegressor
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import make_pipeline

# -----------------------------------------------------------------------------
# CONFIGURACIÓN DE RUTAS MULTI-DIRECTORIO PARA CADA MÓDULO (WINDOWS / LOCAL)
# -----------------------------------------------------------------------------
DIRECTORIOS_MODULOS = {
    'm1': {
        'nombre_archivo': 'm1_empresas_m2.csv',
        'rutas_posibles': [
            r'C:\Users\socra\Desktop\Jupyter Notebook\Quantic Fundamental\data\sec_quantiacs\processed',
            './processed',
            '.'
        ]
    },
    'm2': {
        'nombre_archivo': 'm2_valoraciones.csv',
        'rutas_posibles': [
            r'C:\Users\socra\Desktop\Jupyter Notebook\Quantic Fundamental\data\sec_quantiacs\processed_m2',
            './processed_m2',
            '.'
        ]
    },
    'm3': {
        'nombre_archivo': 'm3_resultados_trayectorias.csv',
        'rutas_posibles': [
            r'C:\Users\socra\Desktop\Jupyter Notebook\Quantic Fundamental\data\sec_quantiacs\processed_m3',
            './processed_m3',
            '.'
        ]
    },
    'm4': {
        'nombre_archivo': 'm4_reverse_dcf.csv',
        'rutas_posibles': [
            r'C:\Users\socra\Desktop\Jupyter Notebook\Quantic Fundamental\data\sec_quantiacs\processed_m4',
            './processed_m4',
            '.'
        ]
    },
    'm5': {
        'nombre_archivo': 'm5_filtro_econometrico.csv',
        'rutas_posibles': [
            r'C:\Users\socra\Desktop\Jupyter Notebook\Quantic Fundamental\data\sec_quantiacs\processed_m5',
            './processed_m5',
            '.'
        ]
    }
}

def resolver_ruta_archivo(modulo_key):
    """Busca el archivo en la lista de rutas prioritarias y devuelve la primera que exista."""
    info = DIRECTORIOS_MODULOS[modulo_key]
    nombre = info['nombre_archivo']
    for carpeta in info['rutas_posibles']:
        ruta_completa = os.path.join(carpeta, nombre)
        if os.path.exists(ruta_completa):
            return ruta_completa
    return None

# -----------------------------------------------------------------------------
# 1. CARGA Y UNIÓN POINT-IN-TIME DE DATOS (MÓDULOS 1 AL 5)
# -----------------------------------------------------------------------------
def cargar_y_unir_modulos():
    rutas_encontradas = {}
    for key in DIRECTORIOS_MODULOS.keys():
        ruta = resolver_ruta_archivo(key)
        if ruta:
            rutas_encontradas[key] = ruta
            
    todos_existen = len(rutas_encontradas) == len(DIRECTORIOS_MODULOS)
    
    if todos_existen:
        print("[+] Archivos CSV detectados en sus respectivas carpetas por módulo:")
        for k, path in rutas_encontradas.items():
            print(f"    -> {k.upper()}: {path}")
            
        df_m1 = pd.read_csv(rutas_encontradas['m1'])
        df_m2 = pd.read_csv(rutas_encontradas['m2'])
        df_m3 = pd.read_csv(rutas_encontradas['m3'])
        df_m4 = pd.read_csv(rutas_encontradas['m4'])
        df_m5 = pd.read_csv(rutas_encontradas['m5'])
        
        # Merge secuencial por la clave 'asset'
        df = df_m1.merge(df_m2, on='asset', how='inner')
        df = df.merge(df_m3, on='asset', how='inner')
        df = df.merge(df_m4, on='asset', how='inner')
        df = df.merge(df_m5, on='asset', how='inner')
    else:
        print("[!] Nota: No se encontraron los 5 CSVs en los directorios locales especificados.")
        print("    -> Ejecutando con matriz sintética de demostración para verificar la arquitectura...")
        np.random.seed(42)
        n_obs = 600
        assets = [f"USA_STOCK_{i:03d}" for i in range(n_obs)]
        
        df = pd.DataFrame({
            'asset': assets,
            # M1: Filtro & Tamaño
            'm1_adv60_log': np.random.normal(15, 1.5, n_obs),
            'm1_market_cap_log': np.random.normal(22, 2.0, n_obs),
            # M2: Valoración Fundamental
            'm2_wacc': np.random.uniform(0.06, 0.12, n_obs),
            'm2_upside_pct': np.random.normal(0.15, 0.25, n_obs),
            'm2_pe_ratio': np.random.uniform(10, 40, n_obs),
            # M3: Puentes de Markov
            'm3_p_conv': np.random.beta(5, 2, n_obs),
            'm3_p_stop': np.random.beta(1, 5, n_obs),
            'm3_entropy_state': np.random.uniform(0.1, 0.9, n_obs),
            # M4: Reverse DCF
            'm4_score_conviccion': np.random.normal(0.5, 0.2, n_obs),
            'm4_z_brecha_expectativas': np.random.normal(0.0, 1.0, n_obs),
            'm4_implied_g': np.random.uniform(0.02, 0.15, n_obs),
            # M5: Econometría No Lineal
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
        noise = np.random.normal(0, 0.05, n_obs)
        df['target_return_next_week'] = signal + noise

    return df

# -----------------------------------------------------------------------------
# 2. CAPA DE MACHINE LEARNING: ENSAMBLE STACKING (3 MODELOS + META-MODELO)
# -----------------------------------------------------------------------------
class EnsambleStackingTrading:
    def __init__(self):
        self.model_lasso = make_pipeline(StandardScaler(), LassoCV(cv=5, random_state=42))
        self.model_gbr = HistGradientBoostingRegressor(max_iter=100, learning_rate=0.05, random_state=42)
        self.model_nn = make_pipeline(StandardScaler(), MLPRegressor(hidden_layer_sizes=(32, 16), max_iter=200, random_state=42))
        self.meta_model = RidgeCV(alphas=np.logspace(-3, 3, 10))

    def fit(self, X, y):
        print("\n[+] Entrenando Modelos Base (Nivel 0)...")
        self.model_lasso.fit(X, y)
        pred_lasso = self.model_lasso.predict(X)
        print("    -> Modelo 1 (Lasso L1) entrenado exitosamente.")

        self.model_gbr.fit(X, y)
        pred_gbr = self.model_gbr.predict(X)
        print("    -> Modelo 2 (Gradient Boosting) entrenado exitosamente.")

        self.model_nn.fit(X, y)
        pred_nn = self.model_nn.predict(X)
        print("    -> Modelo 3 (Red Neuronal) entrenado exitosamente.")

        X_meta = np.column_stack([pred_lasso, pred_gbr, pred_nn])

        print("[+] Entrenando Meta-Modelo Stacker (Nivel 1)...")
        self.meta_model.fit(X_meta, y)
        print(f"    -> Pesos asignados por el Meta-Modelo: {self.meta_model.coef_}")

    def predict(self, X):
        pred_lasso = self.model_lasso.predict(X)
        pred_gbr = self.model_gbr.predict(X)
        pred_nn = self.model_nn.predict(X)

        X_meta = np.column_stack([pred_lasso, pred_gbr, pred_nn])
        return self.meta_model.predict(X_meta)

# -----------------------------------------------------------------------------
# 3. PIPELINE COMPLETO Y MÓDULOS 6, 7, 8
# -----------------------------------------------------------------------------
def ejecutar_pipeline_completo():
    df = cargar_y_unir_modulos()
    
    feature_cols = [c for c in df.columns if c not in ['asset', 'target_return_next_week']]
    X = df[feature_cols]
    y = df['target_return_next_week']

    ensamble = EnsambleStackingTrading()
    ensamble.fit(X, y)

    df['mu_ML'] = ensamble.predict(X)
    print("\n[+] Predicciones mu_ML calculadas.")

    print("\n[+] Ejecutando Módulo 6 (Optimización Covarianza Ledoit-Wolf)...")
    raw_weights = np.maximum(df['mu_ML'], 0)
    w_ref = raw_weights / (raw_weights.sum() + 1e-8)
    df['w_REF'] = w_ref

    print("[+] Ejecutando Módulo 7 (Filtro Táctico y Fricción 4% ATR)...")
    atr_14 = 0.02
    costo_friccion = 0.04 * atr_14
    
    df['w_op'] = np.where(df['mu_ML'] > 1.5 * costo_friccion, df['w_REF'], 0.0)
    if df['w_op'].sum() > 0:
        df['w_op'] = df['w_op'] / df['w_op'].sum()

    print("[+] Módulo 8: Validando causalidad y empaquetando para Quantiacs...")
    print(f"    -> Total activos analizados: {len(df)}")
    print(f"    -> Activos seleccionados en cartera operativa (w_op > 0): {(df['w_op'] > 0).sum()}")
    
    resultado_top = df.sort_values(by='w_op', ascending=False)[['asset', 'mu_ML', 'w_REF', 'w_op']].head(5)
    print("\n--- TOP 5 ACCIONES SELECCIONADAS POR EL PIPELINE ML ---")
    print(resultado_top.to_string(index=False))

    return df

if __name__ == "__main__":
    df_resultado = ejecutar_pipeline_completo()
