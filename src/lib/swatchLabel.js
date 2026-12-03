// BATSWATCH — interpretar el texto leído (OCR) de una etiqueta/caja de filamento.
// Regla: solo proponer lo que aparece en el texto. Nunca inventar. Todo vuelve como sugerencia editable.

const MATERIALS = [
  ['PETG-CF', /\bPETG[\s-]*CF\b/i], ['PLA-CF', /\bPLA[\s-]*CF\b/i], ['PA-CF', /\b(PA|NYLON)[\s-]*CF\b/i],
  ['PLA+', /\bPLA\s*(\+|PLUS|PRO)\b/i], ['PETG', /\bPETG\b/i], ['ASA', /\bASA\b/i], ['ABS', /\bABS\b/i],
  ['TPU', /\bTPU\b/i], ['TPS', /\bTPS\b/i], ['PA', /\b(NYLON|PA6|PA12)\b/i], ['PC', /\b(PC|POLICARBONATO|POLYCARBONATE)\b/i],
  ['PLA-MADERA', /\bPLA\b.*\b(WOOD|MADERA)\b|\b(WOOD|MADERA)\b.*\bPLA\b/i], ['PLA', /\bPLA\b/i],
];
const FINISHES = [['silk', /\b(SILK|SEDA)\b/i], ['matte', /\b(MATTE?|MATE)\b/i], ['glitter', /\b(GLITTER|SPARKLE|BRILLOS?)\b/i],
  ['marmol', /\b(MARBLE|M[AÁ]RMOL)\b/i], ['madera', /\b(WOOD|MADERA)\b/i], ['metalico', /\b(METAL(LIC|ICO)?|MET[AÁ]LICO)\b/i]];
const PROPS = [['fotoluminiscente', /\b(GLOW|FOTOLUMINISCENTE|BRILLA EN LA OSCURIDAD)\b/i], ['termocromico', /\b(THERMO|TERMOCR[OÓ]MICO|COLOR CHANGE)/i],
  ['rainbow', /\b(RAINBOW|ARCO[\s]?IRIS|GRADIENT|DEGRAD[EÉ])\b/i], ['dual', /\b(DUAL|TRI)[\s-]?COLOR\b|\bBICOLOR\b/i],
  ['alta_velocidad', /\b(HIGH[\s-]?SPEED|HS|ALTA VELOCIDAD|HYPER)\b/i]];
const COLOR_WORDS = /\b(negro|black|blanco|white|rojo|red|azul|blue|verde|green|amarillo|yellow|naranja|orange|violeta|purple|morado|rosa|pink|gris|gray|grey|plata|silver|oro|gold|dorado|marr[oó]n|brown|beige|natural|transparente|clear|cian|cyan|turquesa|celeste|magenta|bronce|cobre|copper|lila|fucsia|crema|piel|skin)\b/i;
const NOISE = /\b(filament|filamento|diameter|di[aá]metro|net|peso|weight|kg|g\b|temp|nozzle|bed|cama|print|impresi[oó]n|made in|hecho en|www\.|http|lot|lote|sku|ean|upc)\b/i;

const range = (txt, re) => {
  const m = re.exec(txt);
  return m ? [Number(m[1]), Number(m[2])].sort((a, b) => a - b) : null;
};

export function parseLabel(text, brands = []) {
  const raw = (text || '').replace(/\r/g, '');
  const flat = raw.replace(/\s+/g, ' ');
  const out = { fields: {}, colorCandidates: [] };

  const brand = brands.map((b) => b.name).filter((n) => n.length >= 3)
    .find((n) => new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s*')}\\b`, 'i').test(flat));
  if (brand) out.fields.brand = brand;

  const mat = MATERIALS.find(([, re]) => re.test(flat));
  if (mat) out.fields.material = mat[0];
  const fin = FINISHES.find(([, re]) => re.test(flat));
  if (fin) out.fields.finish = fin[0];
  const props = PROPS.filter(([, re]) => re.test(flat)).map(([c]) => c);
  if (props.length) out.fields.props = props;

  if (/\b2[.,]85\b|\b3[.,]0{1,2}\s*mm\b/i.test(flat)) out.fields.diameter = '2.85';
  else if (/\b1[.,]75\b/.test(flat)) out.fields.diameter = '1.75';

  // Temperaturas: "190-220°C", "Nozzle 200~230 ℃", "Cama 50-60".
  const T = '(\\d{3})\\s*(?:°|º|℃)?\\s*C?\\s*(?:-|–|~|a|to)\\s*(\\d{3})';
  const nozzle = range(flat, new RegExp(`(?:nozzle|boquilla|extrus\\w*|print(?:ing)?\\s*temp\\w*|temp\\w*\\s*(?:de\\s*)?impresi\\w*)[^\\d]{0,20}${T}`, 'i')) || range(flat, new RegExp(T, 'i'));
  if (nozzle && nozzle[0] >= 150 && nozzle[1] <= 450) { out.fields.nozzle_min = String(nozzle[0]); out.fields.nozzle_max = String(nozzle[1]); }
  const bed = range(flat, /(?:bed|cama|plate|heated|base)[^\d]{0,20}(\d{2,3})\s*(?:°|º|℃)?\s*C?\s*(?:-|–|~|a|to)\s*(\d{2,3})/i);
  if (bed && bed[1] <= 150) { out.fields.bed_min = String(bed[0]); out.fields.bed_max = String(bed[1]); }

  // EAN/UPC: grupos de dígitos (a veces impresos con espacios) que den 8, 12 o 13 cifras.
  const ean = (flat.match(/\b\d[\d ]{6,18}\d\b/g) || []).map((x) => x.replace(/ /g, '')).find((x) => [8, 12, 13].includes(x.length));
  if (ean) out.fields.barcode = ean;
  const sku = /\b(?:SKU|REF|C[OÓ]D(?:IGO)?|ITEM|ART)\.?\s*[:#]?\s*([A-Z0-9][A-Z0-9-]{3,30})/i.exec(flat);
  if (sku) out.fields.sku = sku[1];
  const lot = /\b(?:LOT|LOTE|BATCH)\.?\s*[:#]?\s*([A-Z0-9][A-Z0-9-]{2,30})/i.exec(flat);
  if (lot) out.fields.lot = lot[1];

  // Nombre del color: no se adivina. Se ofrecen como opciones las líneas cortas con palabras de color.
  const seen = new Set();
  for (const line of raw.split('\n').map((l) => l.replace(/[^\p{L}\p{N} +#'-]/gu, ' ').replace(/\s+/g, ' ').trim())) {
    if (line.length < 3 || line.length > 40 || NOISE.test(line) || !COLOR_WORDS.test(line)) continue;
    const k = line.toLowerCase();
    if (!seen.has(k)) { seen.add(k); out.colorCandidates.push(line); }
    if (out.colorCandidates.length >= 5) break;
  }
  return out;
}
