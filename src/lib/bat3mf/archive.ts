import { unzipSync, zipSync } from 'fflate';
import { assertSafeXml, inspectZip } from './security';

export type ArchiveEntries = Record<string, Uint8Array>;
const decoder = new TextDecoder();
const encoder = new TextEncoder();

export function readArchive(bytes: Uint8Array): ArchiveEntries {
  inspectZip(bytes);
  const entries = unzipSync(bytes);
  for (const [name, data] of Object.entries(entries)) {
    if (/\.(xml|model|config|rels)$/i.test(name)) assertSafeXml(decoder.decode(data), name);
  }
  return entries;
}
export function writeArchive(entries: ArchiveEntries) { return zipSync(entries, { level: 1 }); }
export function textOf(entries: ArchiveEntries, name: string) { return entries[name] ? decoder.decode(entries[name]) : undefined; }
export function setText(entries: ArchiveEntries, name: string, value: string) { entries[name] = encoder.encode(value); }
