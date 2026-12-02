import { readArchive, textOf } from './archive';
import type { AnalysisResult, Bounds, MaterialInfo, SlicerFamily } from './types';

const safeJson = (text?: string): Record<string, unknown> => { try { return text ? JSON.parse(text) : {}; } catch { return {}; } };
const normalizeColor = (value?: string) => /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(value ?? '') ? value!.slice(0, 7).toUpperCase() : '#E5E7EB';

function detectSource(names: string[]): [SlicerFamily, string] {
  if (names.some(n => /Metadata\/(slice_info|project_settings|model_settings)\.config$/i.test(n))) return ['bambu-orca', 'Bambu Studio / OrcaSlicer'];
  if (names.some(n => /(Slic3r_PE|PrusaSlicer|SuperSlicer)\.config$/i.test(n))) return ['prusa', 'PrusaSlicer / SuperSlicer'];
  if (names.some(n => /^3D\/.*\.model$/i.test(n))) return ['standard', '3MF estándar'];
  return ['unknown', 'Origen desconocido'];
}

// Versión BATBOX: lectura por texto (sin DOMParser), para soportar modelos pintados de cientos de MB.
const attr = (tag: string, name: string) => { const m = tag.match(new RegExp('\\s' + name + '="([^"]*)"')); return m ? m[1] : undefined; };
function analyzeModels(models: string[]): { objects: number; triangles: number; bounds?: Bounds; coreMaterials: MaterialInfo[]; metadata: Record<string, string> } {
  let objects = 0, triangles = 0;
  const mins = [Infinity, Infinity, Infinity], maxs = [-Infinity, -Infinity, -Infinity];
  const coreMaterials: MaterialInfo[] = [];
  const metadata: Record<string, string> = {};
  const vre = /<vertex\s+x="([^"]+)"\s+y="([^"]+)"\s+z="([^"]+)"/g;
  models.forEach((xml) => {
    objects += (xml.match(/<object[\s>]/g) || []).length;
    let t = 0, i = -1; while ((i = xml.indexOf('<triangle ', i + 1)) !== -1) t++; triangles += t;
    let m: RegExpExecArray | null; vre.lastIndex = 0;
    while ((m = vre.exec(xml))) { for (let k = 0; k < 3; k++) { const n = +m[k + 1]; if (n < mins[k]) mins[k] = n; if (n > maxs[k]) maxs[k] = n; } }
    for (const tag of xml.match(/<base\s[^>]*>/g) || []) coreMaterials.push({
      id: coreMaterials.length, name: attr(tag, 'name') || `Material ${coreMaterials.length + 1}`,
      color: normalizeColor(attr(tag, 'displaycolor')), type: 'PLA', source: '3MF core'
    });
    for (const mm of xml.slice(0, 200000).matchAll(/<metadata\s+name="([^"]+)"[^>]*>([^<]*)<\/metadata>/g)) metadata[mm[1]] = mm[2];
  });
  const bounds = mins.every(Number.isFinite) ? { min: mins as Bounds['min'], max: maxs as Bounds['max'], size: maxs.map((v, i) => v - mins[i]) as Bounds['size'] } : undefined;
  return { objects, triangles, bounds, coreMaterials, metadata };
}

function projectMaterials(settings: Record<string, unknown>): MaterialInfo[] {
  const colors = Array.isArray(settings.filament_colour) ? settings.filament_colour : Array.isArray(settings.filament_color) ? settings.filament_color : [];
  const types = Array.isArray(settings.filament_type) ? settings.filament_type : [];
  return colors.map((color, i) => ({ id: i, name: `${String(types[i] || 'Filamento')} ${i + 1}`, color: normalizeColor(String(color)), type: String(types[i] || 'PLA'), source: 'project_settings.config' }));
}

export function analyze3mf(bytes: Uint8Array, filename: string): AnalysisResult {
  const entries = readArchive(bytes); const names = Object.keys(entries); const [source, sourceLabel] = detectSource(names);
  const modelFiles = names.filter(n => /^3D\/.*\.model$/i.test(n));
  if (!modelFiles.length || !names.some(n => /^\[Content_Types\]\.xml$/i.test(n))) throw new Error('El paquete no contiene la estructura mínima de un 3MF.');
  const modelData = analyzeModels(modelFiles.map(n => textOf(entries, n)!));
  const settingsName = names.find(n => /Metadata\/project_settings\.config$/i.test(n));
  const materials = projectMaterials(safeJson(settingsName ? textOf(entries, settingsName) : undefined));
  const warnings: string[] = [];
  if (!materials.length && !modelData.coreMaterials.length) warnings.push('No se detectaron materiales explícitos; se usará un filamento genérico.');
  if (source === 'unknown') warnings.push('No se pudo identificar el laminador de origen.');
  return {
    filename, source, sourceLabel, entries: names, modelFiles, objectCount: modelData.objects,
    triangleCount: modelData.triangles, plateCount: names.filter(n => /plate|slice_info/i.test(n)).length || 1,
    materials: materials.length ? materials : modelData.coreMaterials.length ? modelData.coreMaterials : [{ id: 0, name: 'Filamento 1', color: '#E5E7EB', type: 'PLA', source: 'fallback' }],
    bounds: modelData.bounds, warnings, metadata: modelData.metadata
  };
}
