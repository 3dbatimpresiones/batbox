import catalog from './data/printers.json';
import type { PrinterProfile, SlicerFamily } from './types';

type CompactModel = [string,string,number,number,number,number,number,('snapmaker-u1')?];
interface Catalog { catalogVersion: string; manufacturers: Array<{ name:string; family:SlicerFamily; models:CompactModel[] }> }
export const printerProfiles: PrinterProfile[] = (catalog as Catalog).manufacturers.flatMap(group => group.models.map(model => ({
  id:model[0], manufacturer:group.name, model:model[1], slicerFamily:group.family,
  buildVolume:[model[2],model[3],model[4]], bedShape:'rectangular', nozzleDiameters:[0.2,0.4,0.6,0.8],
  physicalExtruders:model[5], materialChannels:model[6], multicolor:model[6]>1,
  profileVersion:(catalog as Catalog).catalogVersion,
  validation:model[7] || group.family === 'bambu-orca' ? 'experimental' : 'geometry-only',
  adapter:model[7] || (group.family === 'bambu-orca' ? 'generic-orca' : undefined)
})));
export const findProfile = (id: string) => printerProfiles.find(p => p.id === id);
