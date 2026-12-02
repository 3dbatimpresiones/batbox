import { setText, textOf, type ArchiveEntries } from '../archive';
import type { MaterialInfo } from '../types';

const U1_NAME = 'Snapmaker U1';
const U1_PRESET = 'Snapmaker U1 (0.4 nozzle)';

function u1Filament(type:string) {
  const raw=type.toUpperCase().replace(/\s+/g,'');
  const material=raw.includes('PETG-CF')?'PETG-CF':raw.includes('PLA-CF')?'PLA-CF':raw.includes('PA-CF')?'PA-CF':
    raw.includes('PETG')?'PETG':raw.includes('ABS')?'ABS':raw.includes('ASA')?'ASA':raw.includes('TPU')||raw.includes('TPE')?'TPU':
    raw.includes('PA')||raw.includes('NYLON')?'PA':raw.includes('PET')?'PET':raw.includes('PVA')?'PVA':'PLA';
  return {type:material,name:`Snapmaker ${material} @U1`};
}

/** Hardware identity derived from OrcaSlicer's public Snapmaker U1 preset.
 * Machine G-code is intentionally not embedded: Snapmaker Orca must resolve it
 * from its installed system preset when the converted project is opened.
 */
export function applySnapmakerU1ProjectSettings(settings: Record<string, unknown>, materials: MaterialInfo[]) {
  const colors = materials.map(m => m.color.toUpperCase());
  const filaments=materials.map(material=>u1Filament(material.type));
  while (colors.length < 4) colors.push('#FFFFFF');
  Object.assign(settings, {
    printer_model: U1_NAME,
    printer_settings_id: U1_PRESET,
    printer_variant: '0.4',
    printer_agent: 'snapmaker',
    printer_structure: 'corexy',
    gcode_flavor: 'klipper',
    single_extruder_multi_material: '0',
    printable_area: ['0.5x1', '270.5x1', '270.5x271', '0.5x271'],
    printable_height: '270.05',
    nozzle_diameter: ['0.4', '0.4', '0.4', '0.4'],
    extruder_colour: colors,
    filament_settings_id: filaments.map(filament=>filament.name),
    filament_type: filaments.map(filament=>filament.type),
    filament_vendor: materials.map(()=>'Snapmaker'),
    print_settings_id: '0.20 Standard @Snapmaker U1 (0.4 nozzle)',
    default_print_profile: '0.20 Standard @Snapmaker U1 (0.4 nozzle)',
    compatible_printers: [U1_PRESET],
    inherits: '0.20 Standard @Snapmaker U1 (0.4 nozzle)',
    before_layer_change_gcode: ';BEFORE_LAYER_CHANGE\n;[layer_z]\nG92 E0\n',
    layer_height: typeof settings.layer_height === 'string' ? settings.layer_height : '0.2',
    initial_layer_print_height: typeof settings.initial_layer_print_height === 'string' ? settings.initial_layer_print_height : '0.25'
  });
}

function rewriteSliceInfo(xml: string): string {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('slice_info.config contiene XML inválido.');
  let found = false;
  Array.from(doc.getElementsByTagName('*')).forEach(node => {
    if (node.getAttribute('key') === 'printer_model_id') { node.setAttribute('value', U1_NAME); found = true; }
    if (node.hasAttribute('printer_model_id')) { node.setAttribute('printer_model_id', U1_NAME); found = true; }
    if (node.localName === 'printer_model_id') { node.textContent = U1_NAME; found = true; }
  });
  if (!found) {
    const metadata = doc.createElement('metadata');
    metadata.setAttribute('key', 'printer_model_id'); metadata.setAttribute('value', U1_NAME);
    doc.documentElement.appendChild(metadata);
  }
  return new XMLSerializer().serializeToString(doc);
}

export function applySnapmakerU1Archive(entries: ArchiveEntries, materials: MaterialInfo[], changed: string[]) {
  Object.keys(entries).forEach(name => {
    if (/^Metadata\/(machine|process)_settings_\d+\.config$/i.test(name)) delete entries[name];
  });
  const sliceInfoName = Object.keys(entries).find(name => /(^|\/)slice_info\.config$/i.test(name));
  if (sliceInfoName) {
    setText(entries, sliceInfoName, rewriteSliceInfo(textOf(entries, sliceInfoName)!));
    changed.push(sliceInfoName);
  }
}
