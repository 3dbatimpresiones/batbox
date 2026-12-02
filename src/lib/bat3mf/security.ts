export const LIMITS = {
  maxArchiveBytes: 250 * 1024 * 1024,
  maxEntries: 2000,
  maxUncompressedBytes: 1024 * 1024 * 1024,
  maxCompressionRatio: 200,
  maxXmlBytes: 900 * 1024 * 1024
};

export interface ZipEntryHeader { name: string; compressedSize: number; uncompressedSize: number; }

function u16(data: Uint8Array, offset: number) { return data[offset] | (data[offset + 1] << 8); }
function u32(data: Uint8Array, offset: number) { return (u16(data, offset) | (u16(data, offset + 2) << 16)) >>> 0; }

export function inspectZip(bytes: Uint8Array): ZipEntryHeader[] {
  if (bytes.byteLength > LIMITS.maxArchiveBytes) throw new Error('El archivo supera el límite seguro de 250 MB.');
  const decoder = new TextDecoder();
  const entries: ZipEntryHeader[] = [];
  let total = 0;
  for (let i = 0; i + 46 <= bytes.length; i++) {
    if (u32(bytes, i) !== 0x02014b50) continue;
    const compressedSize = u32(bytes, i + 20);
    const uncompressedSize = u32(bytes, i + 24);
    const nameLength = u16(bytes, i + 28);
    const extraLength = u16(bytes, i + 30);
    const commentLength = u16(bytes, i + 32);
    if (i + 46 + nameLength + extraLength + commentLength > bytes.length) throw new Error('Directorio ZIP truncado.');
    const name = decoder.decode(bytes.subarray(i + 46, i + 46 + nameLength)).replaceAll('\\', '/');
    if (!name || name.startsWith('/') || /^[A-Za-z]:/.test(name) || name.split('/').includes('..') || name.includes('\0')) {
      throw new Error(`Ruta insegura dentro del archivo: ${name || '(vacía)'}`);
    }
    if (uncompressedSize > 0 && compressedSize === 0) throw new Error(`Entrada ZIP sospechosa: ${name}`);
    if (compressedSize > 0 && uncompressedSize / compressedSize > LIMITS.maxCompressionRatio) throw new Error(`Ratio de compresión inseguro: ${name}`);
    total += uncompressedSize;
    if (total > LIMITS.maxUncompressedBytes) throw new Error('El contenido descomprimido supera el límite seguro.');
    entries.push({ name, compressedSize, uncompressedSize });
    if (entries.length > LIMITS.maxEntries) throw new Error('El archivo contiene demasiadas entradas.');
    i += 45 + nameLength + extraLength + commentLength;
  }
  if (!entries.length) throw new Error('No se encontró un directorio ZIP válido.');
  return entries;
}

export function assertSafeXml(xml: string, name: string) {
  if (xml.length > LIMITS.maxXmlBytes) throw new Error(`XML demasiado grande: ${name}`);
  if (/<!DOCTYPE|<!ENTITY/i.test(xml.slice(0, 4096))) throw new Error(`DTD/entidades no permitidas en ${name}`);
}
