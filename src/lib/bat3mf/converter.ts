import { readArchive, setText, textOf, writeArchive } from './archive';
import { validateCompatibility } from './validator';
import { applySnapmakerU1Archive, applySnapmakerU1ProjectSettings } from './adapters/snapmakerU1';
import { applyGenericOrcaArchive, applyGenericOrcaProjectSettings } from './adapters/genericOrca';
import type { AnalysisResult, ConversionOptions, ConversionResult } from './types';

const encoder = new TextEncoder();
function safeName(name: string) { return name.replace(/\.3mf$/i, '').replace(/[^\p{L}\p{N}._ -]+/gu, '_'); }

function updateCoreMaterials(xml: string, materials: ConversionOptions['materials'], original?: AnalysisResult['materials'], mapping?: Map<number,number>): string {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  let bases: Element[]=Array.from(doc.getElementsByTagName('base'));
  if(original&&mapping&&bases.length>=original.length){
    const parent=bases[0]?.parentNode; const chosen=materials.map(material=>bases[material.id]?.cloneNode(true) as Element).filter(Boolean);
    bases.forEach(base=>base.parentNode?.removeChild(base)); chosen.forEach(base=>parent?.appendChild(base)); bases=chosen;
    Array.from(doc.getElementsByTagName('triangle')).forEach(triangle=>['p1','p2','p3'].forEach(attr=>{const value=Number(triangle.getAttribute(attr));const next=mapping.get(value+1);if(next)triangle.setAttribute(attr,String(next-1));}));
  }
  bases.forEach((base, i) => {
    const material = materials[i]; if (!material) return;
    base.setAttribute('name', material.name); base.setAttribute('displaycolor', `${material.color.toUpperCase()}FF`);
  });
  return new XMLSerializer().serializeToString(doc);
}

function colorDistance(a: string, b: string) {
  const rgb=(value:string)=>[1,3,5].map(i=>Number.parseInt(value.slice(i,i+2),16)||0); const x=rgb(a),y=rgb(b);
  return x.reduce((sum,value,i)=>sum+(value-y[i])**2,0);
}

function materialMap(original: AnalysisResult['materials'], selected: ConversionOptions['materials']) {
  const byId = new Map(selected.map((material,index)=>[material.id,index+1]));
  return new Map(original.map(material => {
    const exact=byId.get(material.id); if(exact) return [material.id+1,exact];
    let best=0,score=Infinity; selected.forEach((candidate,index)=>{const next=colorDistance(material.color,candidate.color);if(next<score){score=next;best=index;}});
    return [material.id+1,best+1];
  }));
}

function isIdentityMaterialMap(original: AnalysisResult['materials'], selected: ConversionOptions['materials'], mapping: Map<number,number>) {
  return original.length === selected.length && original.every((material, index) =>
    selected[index]?.id === material.id && mapping.get(material.id + 1) === material.id + 1
  );
}

function remapProjectArrays(settings: Record<string, unknown>, original: AnalysisResult['materials'], selected: ConversionOptions['materials']) {
  const ids=selected.map(material=>material.id);
  for(const [key,value] of Object.entries(settings)) {
    if (!Array.isArray(value) || value.length !== original.length || !/(filament|temperature|flow|density|diameter|cost|fan|shrink)/i.test(key)) continue;
    settings[key]=ids.map(id=>value[id]).filter(item=>item!==undefined);
  }
}

function remapModelSettings(entries: ReturnType<typeof readArchive>, mapping: Map<number,number>, changed: string[]) {
  for(const name of Object.keys(entries).filter(path=>/Metadata\/model_settings\.config$/i.test(path))) {
    const doc=new DOMParser().parseFromString(textOf(entries,name)!,'application/xml'); if(doc.querySelector('parsererror')) continue;
    Array.from(doc.getElementsByTagName('*')).forEach(node=>{
      const key=(node.getAttribute('key')||'').toLowerCase();
      if(/^(extruder|filament|material)$/.test(key)){const value=Number(node.getAttribute('value'));if(mapping.has(value))node.setAttribute('value',String(mapping.get(value)));}
      if(node.hasAttribute('extruder')){const value=Number(node.getAttribute('extruder'));if(mapping.has(value))node.setAttribute('extruder',String(mapping.get(value)));}
    });
    setText(entries,name,new XMLSerializer().serializeToString(doc)); changed.push(name);
  }
}

export function convert3mf(bytes: Uint8Array, analysis: AnalysisResult, options: ConversionOptions): ConversionResult {
  const validation = validateCompatibility({ ...analysis, materials: options.materials }, options.profile);
  if (!validation.canExport) throw new Error('La geometría excede el volumen del perfil seleccionado.');
  const entries = readArchive(bytes); const changedEntries: string[] = [];
  const mapping=materialMap(analysis.materials,options.materials);
  const identityMaterialMap=isIdentityMaterialMap(analysis.materials,options.materials,mapping);
  const geometryOnly = options.geometryOnly || !options.profile.adapter || analysis.source !== options.profile.slicerFamily;
  if (geometryOnly) {
    Object.keys(entries).forEach(name => {
      if (/^Metadata\//i.test(name) || /(^|\/)(plate|gcode|toolpath)/i.test(name)) delete entries[name];
    });
  } else {
    const settingsName = Object.keys(entries).find(n => /Metadata\/project_settings\.config$/i.test(n));
    if (settingsName) {
      try {
        const settings = JSON.parse(textOf(entries, settingsName)!);
        remapProjectArrays(settings,analysis.materials,options.materials);
        settings.filament_colour = options.materials.map(m => m.color.toUpperCase());
        settings.filament_type = options.materials.map(m => m.type);
        settings.bat3mf_target_profile = options.profile.id;
        if (options.profile.adapter === 'generic-orca') applyGenericOrcaProjectSettings(settings, options.profile, options.materials);
        if (options.profile.adapter === 'snapmaker-u1') applySnapmakerU1ProjectSettings(settings, options.materials);
        delete settings.machine_start_gcode; delete settings.machine_end_gcode; delete settings.start_gcode; delete settings.end_gcode;
        setText(entries, settingsName, JSON.stringify(settings)); changedEntries.push(settingsName);
      } catch { /* malformed vendor settings remain untouched */ }
    }
    if (options.profile.adapter === 'generic-orca') applyGenericOrcaArchive(entries, options.profile, options.materials, changedEntries);
    if (options.profile.adapter === 'snapmaker-u1') applySnapmakerU1Archive(entries, options.materials, changedEntries);
    // Bambu/Orca store object and part extruders here. Preserve this file byte-for-byte
    // unless the user actually removed/reordered a material.
    if (!identityMaterialMap) remapModelSettings(entries,mapping,changedEntries);
  }
  // Proprietary Bambu/Orca face painting (paint_color/mmu_segmentation) lives inside
  // the model XML. Serializing that XML can invalidate its opaque painting payload,
  // so vendor model files must remain exactly as they arrived.
  if (analysis.source === 'standard') analysis.modelFiles.forEach(name => {
    if (entries[name]) {
      setText(entries, name, updateCoreMaterials(textOf(entries, name)!, options.materials, analysis.materials, mapping));
      changedEntries.push(name);
    }
  });
  const audit = { generator: 'BAT3MF UNIVERSAL 0.2.3', targetProfile: options.profile.id, mode: geometryOnly ? 'geometry-only' : 'conservative-project', createdAt: new Date().toISOString(), warning: 'Slice and verify in the target slicer before printing.' };
  entries['Metadata/bat3mf.json'] = encoder.encode(JSON.stringify(audit, null, 2)); changedEntries.push('Metadata/bat3mf.json');
  return { bytes: writeArchive(entries), filename: `${safeName(analysis.filename)}-${options.profile.id}${geometryOnly ? '-geometry' : ''}.3mf`, validation, changedEntries };
}
