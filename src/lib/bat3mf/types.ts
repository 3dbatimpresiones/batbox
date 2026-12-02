export type SlicerFamily = 'bambu-orca' | 'prusa' | 'standard' | 'unknown';
export type CompatibilityLevel = 'verified' | 'structural' | 'experimental' | 'geometry-only' | 'incompatible';

export interface MaterialInfo { id: number; name: string; color: string; type: string; source: string; }
export interface Bounds { min: [number, number, number]; max: [number, number, number]; size: [number, number, number]; }
export interface AnalysisResult {
  filename: string;
  source: SlicerFamily;
  sourceLabel: string;
  entries: string[];
  modelFiles: string[];
  objectCount: number;
  triangleCount: number;
  plateCount: number;
  materials: MaterialInfo[];
  bounds?: Bounds;
  warnings: string[];
  metadata: Record<string, string>;
}
export interface PrinterProfile {
  id: string; manufacturer: string; model: string; slicerFamily: SlicerFamily;
  buildVolume: [number, number, number]; bedShape: 'rectangular' | 'circular';
  nozzleDiameters: number[]; physicalExtruders: number; materialChannels: number;
  multicolor: boolean; profileVersion: string; validation: CompatibilityLevel;
  adapter?: 'snapmaker-u1' | 'generic-orca';
}
export interface ValidationIssue { severity: 'info' | 'warning' | 'error'; code: string; message: string; }
export interface ValidationResult { level: CompatibilityLevel; canExport: boolean; issues: ValidationIssue[]; }
export interface ConversionOptions { profile: PrinterProfile; materials: MaterialInfo[]; geometryOnly?: boolean; }
export interface ConversionResult { bytes: Uint8Array; filename: string; validation: ValidationResult; changedEntries: string[]; }
