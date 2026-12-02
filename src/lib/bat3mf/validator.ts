import type { AnalysisResult, PrinterProfile, ValidationIssue, ValidationResult } from './types';

export function validateCompatibility(analysis: AnalysisResult, profile: PrinterProfile): ValidationResult {
  const issues: ValidationIssue[] = [];
  if (analysis.bounds) {
    analysis.bounds.size.forEach((size, i) => { if (size > profile.buildVolume[i]) issues.push({ severity: 'error', code: 'OUT_OF_BOUNDS', message: `El eje ${'XYZ'[i]} requiere ${size.toFixed(1)} mm y la impresora admite ${profile.buildVolume[i]} mm.` }); });
  } else issues.push({ severity: 'warning', code: 'NO_BOUNDS', message: 'No fue posible calcular los límites geométricos.' });
  if (analysis.materials.length > profile.materialChannels) issues.push({ severity: 'warning', code: 'CHANNEL_OVERFLOW', message: `El proyecto usa ${analysis.materials.length} materiales y el perfil declara ${profile.materialChannels} canales. Podés exportarlo igual, pero revisá la asignación en el laminador.` });
  if (analysis.source !== profile.slicerFamily) issues.push({ severity: 'warning', code: 'CROSS_FAMILY', message: 'No existe un adaptador de proyecto validado entre estas familias; se ofrecerá exportación de geometría.' });
  if (profile.validation !== 'verified') issues.push({ severity: 'info', code: 'UNVERIFIED_PROFILE', message: `Este perfil está clasificado como ${profile.validation}; requiere validación manual en el laminador.` });
  const hasError = issues.some(i => i.severity === 'error');
  if (!profile.adapter) issues.push({ severity: 'info', code: 'NO_ADAPTER', message: 'El modelo está disponible para validar volumen, pero todavía no tiene adaptador de proyecto; se exportará geometría.' });
  const level = hasError ? 'incompatible' : profile.adapter && analysis.source === profile.slicerFamily ? profile.validation : 'geometry-only';
  return { level, canExport: !hasError, issues };
}
