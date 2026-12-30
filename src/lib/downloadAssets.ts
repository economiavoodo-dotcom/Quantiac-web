import strategyQuantiacsMl from '../../strategy_quantiacs_ml.py?raw';
import entrenarMlCausalReal from '../../entrenar_ml_causal_real.py?raw';
import buildPanelPitM1 from '../../build_panel_pit_m1.py?raw';
import modulo9V12Notebook from '../../Modulo_9_v1_2_Limpio.ipynb?raw';
import modulo9V13Notebook from '../../Modulo_9_v1_3_Experimentos.ipynb?raw';
import modulo9V14Notebook from '../../Modulo_9_v1_4_Experimentos.ipynb?raw';
import readmeGuiaQuantic from '../../README_GUIA_QUANTIC.md?raw';

export const ASSET_CONTENTS = {
  'strategy_quantiacs_ml.py': strategyQuantiacsMl,
  'entrenar_ml_causal_real.py': entrenarMlCausalReal,
  'build_panel_pit_m1.py': buildPanelPitM1,
  'Modulo_9_v1_2_Limpio.ipynb': modulo9V12Notebook,
  'Modulo_9_v1_3_Experimentos.ipynb': modulo9V13Notebook,
  'Modulo_9_v1_4_Experimentos.ipynb': modulo9V14Notebook,
  'README_GUIA_QUANTIC.md': readmeGuiaQuantic,
} as const;

export type DownloadAssetKey = keyof typeof ASSET_CONTENTS;

export function triggerTextDownload(
  filename: string,
  content: string,
  mimeType = 'text/plain;charset=utf-8',
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadProjectAsset(filename: DownloadAssetKey, mimeType?: string): void {
  const resolvedMime =
    mimeType ??
    (filename.endsWith('.py')
      ? 'text/x-python;charset=utf-8'
      : filename.endsWith('.ipynb')
        ? 'application/x-ipynb+json;charset=utf-8'
        : filename.endsWith('.md')
          ? 'text/markdown;charset=utf-8'
          : 'text/plain;charset=utf-8');
  triggerTextDownload(filename, ASSET_CONTENTS[filename], resolvedMime);
}
