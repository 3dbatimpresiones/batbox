import { setText, textOf, type ArchiveEntries } from '../archive';
import type { MaterialInfo, PrinterProfile } from '../types';

interface FilamentSpec { type:string; nozzle:string; bed:string; density:string; flow:string; maxFlow:string; fan:string }

function filamentSpec(value: string): FilamentSpec {
  const raw=value.toUpperCase().replace(/\s+/g,'');
  const type=raw.includes('PETG-CF')?'PETG-CF':raw.includes('PLA-CF')?'PLA-CF':raw.includes('PA-CF')?'PA-CF':
    raw.includes('PETG')?'PETG':raw.includes('ABS')?'ABS':raw.includes('ASA')?'ASA':raw.includes('TPU')||raw.includes('TPE')?'TPU':
    raw.includes('PA')||raw.includes('NYLON')?'PA':raw.includes('PC')?'PC':raw.includes('PVA')?'PVA':'PLA';
  const specs:Record<string,Omit<FilamentSpec,'type'>>={
    PLA:{nozzle:'220',bed:'55',density:'1.24',flow:'0.98',maxFlow:'12',fan:'100'},
    'PLA-CF':{nozzle:'230',bed:'55',density:'1.30',flow:'0.98',maxFlow:'8',fan:'80'},
    PETG:{nozzle:'240',bed:'70',density:'1.27',flow:'0.98',maxFlow:'10',fan:'50'},
    'PETG-CF':{nozzle:'250',bed:'70',density:'1.30',flow:'0.98',maxFlow:'8',fan:'40'},
    ABS:{nozzle:'260',bed:'90',density:'1.04',flow:'0.98',maxFlow:'12',fan:'20'},
    ASA:{nozzle:'260',bed:'100',density:'1.07',flow:'0.98',maxFlow:'12',fan:'20'},
    TPU:{nozzle:'230',bed:'45',density:'1.22',flow:'1',maxFlow:'3.5',fan:'80'},
    PA:{nozzle:'270',bed:'80',density:'1.14',flow:'0.98',maxFlow:'8',fan:'20'},
    'PA-CF':{nozzle:'280',bed:'80',density:'1.20',flow:'0.98',maxFlow:'8',fan:'20'},
    PC:{nozzle:'270',bed:'110',density:'1.20',flow:'0.98',maxFlow:'8',fan:'20'},
    PVA:{nozzle:'215',bed:'45',density:'1.23',flow:'1',maxFlow:'5',fan:'100'}
  };
  return {type,...specs[type]};
}

function filamentPresetNames(machine:string, materials:MaterialInfo[]) {
  return materials.map((material,index)=>`BAT3MF Generic ${filamentSpec(material.type).type} ${index+1} @${machine}`);
}

function setFilamentDefaults(settings:Record<string,unknown>, materials:MaterialInfo[], names:string[]) {
  const specs=materials.map(material=>filamentSpec(material.type));
  const keep=(key:string, fallback:string[])=>{ if(!Array.isArray(settings[key])||settings[key].length!==materials.length) settings[key]=fallback; };
  settings.filament_settings_id=names;
  settings.filament_type=specs.map(spec=>spec.type);
  settings.filament_vendor=materials.map(()=>'Generic');
  keep('filament_diameter',materials.map(()=>'1.75'));
  keep('filament_density',specs.map(spec=>spec.density));
  keep('filament_flow_ratio',specs.map(spec=>spec.flow));
  keep('filament_max_volumetric_speed',specs.map(spec=>spec.maxFlow));
  keep('nozzle_temperature',specs.map(spec=>spec.nozzle));
  keep('nozzle_temperature_initial_layer',specs.map(spec=>spec.nozzle));
  keep('hot_plate_temp',specs.map(spec=>spec.bed));
  keep('hot_plate_temp_initial_layer',specs.map(spec=>spec.bed));
  keep('textured_plate_temp',specs.map(spec=>spec.bed));
  keep('textured_plate_temp_initial_layer',specs.map(spec=>spec.bed));
  keep('fan_max_speed',specs.map(spec=>spec.fan));
}

export function targetMachineName(profile: PrinterProfile) {
  const model = profile.model.split('/')[0].trim();
  return `${profile.manufacturer} ${model}`.replace(/\s+/g, ' ').trim();
}

function targetProcessName(profile:PrinterProfile,machine:string) {
  if(profile.id==='artillery-hornet') return '0.20mm Standard @Artillery Hornet';
  return `0.20mm Standard @${machine} 0.4`;
}

function ensurePositiveWidth(settings:Record<string,unknown>,key:string,fallback:string) {
  const value=Number(settings[key]);
  if(!Number.isFinite(value)||value<=0) settings[key]=fallback;
}

export function applyGenericOrcaProjectSettings(settings: Record<string, unknown>, profile: PrinterProfile, materials: MaterialInfo[]) {
  const machine = targetMachineName(profile);
  const machinePreset = `${machine} 0.4 nozzle`;
  const processPreset = targetProcessName(profile,machine);
  const filamentNames=filamentPresetNames(machine,materials);
  const nozzleCount = Math.max(1, profile.physicalExtruders);
  // Keep every project colour even on a one-nozzle printer. Orca needs the virtual
  // slots to resolve the original per-object and painted-face filament indices.
  const colors = materials.map(m => m.color.toUpperCase());
  while (colors.length < nozzleCount) colors.push('#FFFFFF');
  setFilamentDefaults(settings,materials,filamentNames);
  Object.assign(settings, {
    printer_model: machine,
    printer_settings_id: machinePreset,
    printer_variant: '0.4',
    printable_area: [`0x0`, `${profile.buildVolume[0]}x0`, `${profile.buildVolume[0]}x${profile.buildVolume[1]}`, `0x${profile.buildVolume[1]}`],
    printable_height: String(profile.buildVolume[2]),
    nozzle_diameter: Array.from({ length: nozzleCount }, () => '0.4'),
    extruder_colour: colors,
    single_extruder_multi_material: profile.physicalExtruders === 1 && materials.length > 1 ? '1' : '0',
    print_settings_id: processPreset,
    default_print_profile: processPreset,
    compatible_printers: [machinePreset],
    inherits: processPreset,
    layer_height: typeof settings.layer_height === 'string' ? settings.layer_height : '0.2',
    initial_layer_print_height: typeof settings.initial_layer_print_height === 'string' ? settings.initial_layer_print_height : '0.2'
  });
  // Orca's non-Bambu relative-extrusion profiles require a clean ASCII reset at
  // every layer. Do not inherit this hook from the source printer: it may contain
  // lower-case or look-alike Unicode characters that Orca rejects.
  if (profile.manufacturer !== 'Bambu Lab') {
    settings.before_layer_change_gcode=';BEFORE_LAYER_CHANGE\nG92 E0\n;[layer_z]\n';
    ensurePositiveWidth(settings,'line_width','0.42');
    ensurePositiveWidth(settings,'outer_wall_line_width','0.42');
    ensurePositiveWidth(settings,'inner_wall_line_width','0.45');
    ensurePositiveWidth(settings,'sparse_infill_line_width','0.45');
    ensurePositiveWidth(settings,'top_surface_line_width','0.42');
    ensurePositiveWidth(settings,'support_line_width','0.42');
  }
}

function rewriteSliceInfo(xml: string, machine: string): string {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('slice_info.config contiene XML inválido.');
  let found = false;
  Array.from(doc.getElementsByTagName('*')).forEach(node => {
    if (node.getAttribute('key') === 'printer_model_id') { node.setAttribute('value', machine); found = true; }
    if (node.hasAttribute('printer_model_id')) { node.setAttribute('printer_model_id', machine); found = true; }
    if (node.localName === 'printer_model_id') { node.textContent = machine; found = true; }
  });
  if (!found) { const metadata=doc.createElement('metadata'); metadata.setAttribute('key','printer_model_id'); metadata.setAttribute('value',machine); doc.documentElement.appendChild(metadata); }
  return new XMLSerializer().serializeToString(doc);
}

export function applyGenericOrcaArchive(entries: ArchiveEntries, profile: PrinterProfile, materials:MaterialInfo[], changed: string[]) {
  Object.keys(entries).forEach(name => { if (/^Metadata\/(machine|process|filament)_settings_\d+\.config$/i.test(name)) delete entries[name]; });
  const machine=targetMachineName(profile); const machinePreset=`${machine} 0.4 nozzle`;
  const names=filamentPresetNames(machine,materials);
  materials.forEach((material,index)=>{
    const spec=filamentSpec(material.type); const name=`Metadata/filament_settings_${index+1}.config`;
    const preset={
      type:'filament',name:names[index],from:'project',instantiation:'true',
      filament_settings_id:[names[index]],filament_type:[spec.type],filament_vendor:['Generic'],
      filament_colour:[material.color.toUpperCase()],compatible_printers:[machinePreset],compatible_printers_condition:'',
      filament_diameter:['1.75'],filament_density:[spec.density],filament_flow_ratio:[spec.flow],
      filament_max_volumetric_speed:[spec.maxFlow],nozzle_temperature:[spec.nozzle],nozzle_temperature_initial_layer:[spec.nozzle],
      hot_plate_temp:[spec.bed],hot_plate_temp_initial_layer:[spec.bed],textured_plate_temp:[spec.bed],textured_plate_temp_initial_layer:[spec.bed],
      fan_max_speed:[spec.fan],filament_start_gcode:['; BAT3MF filament start'],filament_end_gcode:['; BAT3MF filament end']
    };
    setText(entries,name,JSON.stringify(preset)); changed.push(name);
  });
  const sliceInfoName = Object.keys(entries).find(name => /(^|\/)slice_info\.config$/i.test(name));
  if (sliceInfoName) { setText(entries, sliceInfoName, rewriteSliceInfo(textOf(entries, sliceInfoName)!, machine)); changed.push(sliceInfoName); }
}
