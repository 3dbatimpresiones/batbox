// BATSWATCH — interpretar el texto leído (OCR) de una etiqueta o caja de filamento.
// Solo los datos que sirven para comparar colores: marca, nombre del color, línea, material, diámetro, código y SKU.
// Regla: solo proponer lo que aparece en el texto. Nunca inventar. Todo vuelve como sugerencia editable.

// Marcas conocidas (Argentina + internacionales). Se suman las que ya existen en el catálogo.
export const KNOWN_BRANDS = [
  'Grilon3', 'Printalot', '3N3', 'Hellbot', 'FilaAr', 'PlastAr', 'IIIDMAX', 'GST', 'Freemover', 'Filacolor', 'Elastech', 'Diamond Filament',
  'Bambu Lab', 'Creality', 'Elegoo', 'eSUN', 'SUNLU', 'Soleyin', 'Polymaker', 'PolyTerra', 'PolyLite', 'Prusament', 'Anycubic', 'Kingroon',
  'Eryone', 'Overture', 'Hatchbox', 'Geeetech', 'Jayo', 'Tinmorry', 'Amolen', 'Flashforge', 'Voxelab', 'Ziro', 'Kexcelled', 'Inland',
  'ColorFabb', 'Fillamentum', 'Spectrum', 'Formfutura', 'Fiberlogy', 'Devil Design', 'Rosa3D', 'Smart Materials', 'Extrudr', 'Das Filament',
  'Ultimaker', 'Qidi', 'Snapmaker', 'Artillery', 'Kingfa', 'Duramic', 'Tecbears', 'Giantarm', 'Paramount 3D', 'Proto-pasta', 'Atomic',
  'MatterHackers', 'Push Plastic', '3D-Fuel', 'Sakata', 'Ataraxia', 'Raise3D', 'Anker', 'iSANMATE', 'Yousu', 'R3D', 'Azurefilm',
];

// Lecturas típicas del OCR para marcas cortas o con logo (ej.: "3N3" sale "313"; la etiqueta dice "nth.com.ar").
const BRAND_ALIASES = [
  ['3N3', /\b3\s?[nN]\s?3\b|\b3[1Il|]3\s+P[L1I]A|\b3[1Il|]3\s+(PETG|ABS|TPU|ASA)|3n3\.?nth|\bnth\.com/i],
  ['Grilon3', /\bgril[o0]n\s?3\b/i],
  ['Bambu Lab', /\bbambu\s?lab\b/i],
];

// Colores (español e inglés). Se usan para encontrar la línea con el nombre del color.
const COLOR_WORDS = [
  'negro', 'blanco', 'rojo', 'azul', 'verde', 'amarillo', 'naranja', 'violeta', 'morado', 'purpura', 'lila', 'rosa', 'rosado', 'fucsia', 'magenta',
  'gris', 'plata', 'plateado', 'oro', 'dorado', 'bronce', 'cobre', 'marron', 'chocolate', 'beige', 'crema', 'piel', 'natural', 'transparente',
  'cristal', 'celeste', 'turquesa', 'cian', 'bordo', 'borravino', 'oliva', 'menta', 'lima', 'salmon', 'coral', 'ocre', 'mostaza', 'arena',
  'black', 'white', 'red', 'blue', 'green', 'yellow', 'orange', 'purple', 'violet', 'lilac', 'lavender', 'pink', 'magenta', 'gray', 'grey',
  'silver', 'gold', 'bronze', 'copper', 'brown', 'beige', 'ivory', 'cream', 'skin', 'clear', 'transparent', 'cyan', 'teal', 'turquoise',
  'navy', 'olive', 'mint', 'lime', 'peach', 'coral', 'wine', 'burgundy', 'khaki', 'sky', 'jade', 'cobalt', 'ruby', 'galaxy', 'rainbow',
];
const COLOR_RE = new RegExp(`\\b(${COLOR_WORDS.join('|')})\\b`, 'i');
// Palabras que acompañan al color en el nombre comercial (se conservan): "Azul Francia", "Matte Black", "Silk Gold".
const NOISE = /\b(filament|filamento|diameter|di[aá]metro|net|neto|peso|weight|kg|temp|nozzle|bed|cama|print|impresi[oó]n|made|hecho|www|http|lot|lote|sku|ean|upc|warning|keep|dry|store|tolerance|toleran|spool|bobina|carrete|printing|speed)\b/i;

const MATERIALS = [
  ['PETG-CF', /\bPETG[\s-]*CF\b/], ['PLA-CF', /\bP[L1I|]A[\s-]*CF\b/], ['PA-CF', /\b(PA|NYLON)[\s-]*CF\b/],
  ['PLA+', /\bP[L1I|]A\s*(\+|PLUS|PRO)(?![A-Z])/], ['PETG', /\bPET[\s-]?G\b/], ['ASA', /\bASA\b/], ['ABS', /\bA[B8]S\b/],
  ['TPU', /\bTPU\b/], ['TPS', /\bTPS\b/], ['PA', /\b(NYLON|PA6|PA12)\b/], ['PC', /\b(POLICARBONATO|POLYCARBONATE)\b/],
  ['PLA', /\bP[L1I|]A\b/],
];

const norm = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '')
  .replace(/0/g, 'o').replace(/1/g, 'l').replace(/5/g, 's');

// Distancia de edición (para tolerar errores típicos del OCR: "Gril0n3", "Prlntalot").
function lev(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

export function findBrand(text, extra = []) {
  const names = [...new Set([...extra, ...KNOWN_BRANDS])];
  const words = (text || '').split(/[^A-Za-z0-9+-]+/).filter(Boolean);
  // Ventanas de 1 a 3 palabras pegadas: "Bambu Lab" → "bambulab".
  const grams = new Set();
  for (let i = 0; i < words.length; i++) for (let n = 1; n <= 3 && i + n <= words.length; n++) grams.add(norm(words.slice(i, i + n).join('')));
  for (const [name, re] of BRAND_ALIASES) if (re.test(text || '')) return name;
  let best = null;
  for (const name of names) {
    const k = norm(name);
    if (k.length < 3) continue;
    if (grams.has(k)) return name;
    if (k.length >= 6) for (const g of grams) {
      if (Math.abs(g.length - k.length) > 1) continue;
      const dist = lev(g, k);
      if (dist <= 1 && (!best || dist < best.d)) best = { name, d: dist };
    }
  }
  return best?.name || null;
}

// Validación de dígito verificador EAN-8 / UPC-A (12) / EAN-13.
export function validEan(code) {
  if (!/^(\d{8}|\d{12}|\d{13})$/.test(code || '')) return false;
  const d = code.split('').map(Number), check = d.pop();
  const sum = d.reverse().reduce((a, n, i) => a + n * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

// Corrige una palabra de color mal leída por una letra ("HEGRO" → "Negro"), solo si tiene 5+ letras.
function fixColorWord(w) {
  const k = norm(w);
  if (k.length < 5 || COLOR_RE.test(w) || NOISE.test(w) || /^reach$/i.test(k)) return w;
  const hit = COLOR_WORDS.find((c) => c.length >= 5 && Math.abs(c.length - k.length) <= 1 && lev(k, c) <= 1);
  return hit ? (w === w.toUpperCase() ? hit.toUpperCase() : hit) : w;
}
const clean = (l) => l.replace(/[^\p{L}\p{N} +#'&-]/gu, ' ').replace(/\s+/g, ' ').trim();
const title = (l) => (l === l.toUpperCase() ? l.toLowerCase().replace(/\b\p{L}/gu, (c) => c.toUpperCase()) : l);

export function parseLabel(text, brands = []) {
  const raw = (text || '').replace(/\r/g, '');
  const flat = raw.replace(/\s+/g, ' ');
  const up = flat.toUpperCase();
  const out = { fields: {}, colorCandidates: [] };

  const brand = findBrand(flat, brands.map((b) => b.name || b));
  if (brand) out.fields.brand = brand;

  const mat = MATERIALS.find(([, re]) => re.test(up));
  if (mat) out.fields.material = mat[0];

  // Línea comercial: palabra típica de línea/acabado ("Silk", "Matte", "Basic", "High Speed"…).
  const line = /\b(SILK|MATTE?|BASIC|PREMIUM|HIGH\s*SPEED|HYPER|MARBLE|M[AÁ]RMOL|WOOD|MADERA|GLITTER|GALAXY|METALLIC|SPARKLE|TOUGH|RAPID|LITE|DUAL\s*COLOR|RAINBOW|SEDA)\b/.exec(up);
  if (line) out.fields.line = title(line[1].replace(/\s+/g, ' '));

  if (/\b2[.,]85(?=\s*MM|\b)|\b3[.,]0{1,2}\s*MM/.test(up)) out.fields.diameter = '2.85';
  else if (/\b1[.,]75(?=\s*MM|\b)|\b1[.,]7[0-9]\s*MM/.test(up)) out.fields.diameter = '1.75';

  // EAN/UPC: grupos de dígitos (a veces impresos con espacios) con dígito verificador válido.
  // Desde el texto solo EAN-13/UPC-A completos (un número cortado no sirve); el lector de barras tiene prioridad.
  const ean = (flat.match(/\b\d[\d ]{10,16}\d\b/g) || []).map((x) => x.replace(/ /g, '')).filter((x) => x.length >= 12).find(validEan);
  if (ean) out.fields.barcode = ean;
  const sku = /\b(?:SKU|REF|C[OÓ]D(?:IGO)?|ITEM|ART)\.?\s*[:#]?\s*([A-Z0-9][A-Z0-9-]{3,30})/i.exec(flat);
  if (sku) out.fields.sku = sku[1];

  // Nombre del color: líneas cortas con una palabra de color, sin la marca ni el material ni datos técnicos.
  const brandRe = brand ? new RegExp(brand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s*'), 'i') : null;
  const seen = new Set();
  for (let line of raw.split('\n').map(clean)) {
    if (brandRe) line = line.replace(brandRe, ' ');
    line = line.replace(/\S*\d\S*/g, ' ').replace(/\b(kg|mm|gr?|cm)\b\.?/gi, ' ');                 // fuera números y medidas ("1.76MM", "313")
    line = line.split(' ').map(fixColorWord).join(' ');     // "HEGRO" → "NEGRO"
    line = line.replace(/\b(P[L1I]A\+?|PETG|ABS|ASA|TPU|PLA\s*PLUS|1[.,]75\s*mm|2[.,]85\s*mm|1\s*kg|filament|filamento)\b/gi, ' ')
      .replace(/\b(silk|matte?|basic|premium|high\s*speed|hyper|seda)\b/gi, ' ').replace(/\s+/g, ' ').replace(/^[^\p{L}]+|[^\p{L}\p{N}]+$/gu, '').trim();
    if (line.length < 3 || line.length > 32 || NOISE.test(line) || !COLOR_RE.test(line)) continue;
    if (line.split(' ').length > 4 || /\d{3,}/.test(line)) continue;
    const name = title(line);
    const k = name.toLowerCase();
    if (!seen.has(k)) { seen.add(k); out.colorCandidates.push(name); }
    if (out.colorCandidates.length >= 5) break;
  }
  if (out.colorCandidates.length) out.fields.color_name = out.colorCandidates[0];
  return out;
}
