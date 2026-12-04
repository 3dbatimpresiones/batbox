// BATSWATCH — prueba de la migración 096 sobre Postgres embebido (PGlite), sin tocar la base real.
// Uso: node scripts/test-batswatch.mjs
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let ok = 0, bad = 0;
const check = (cond, msg) => { if (cond) ok++; else { bad++; console.log('FALLA:', msg); } };

const db = new PGlite();
await db.exec(`
  create role anon nologin; create role authenticated nologin;
  grant usage on schema public to anon, authenticated;
  create schema auth; grant usage on schema auth to anon, authenticated;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create schema storage; grant usage on schema storage to anon, authenticated;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id serial, bucket_id text, name text);
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language sql immutable as $$ select string_to_array(name, '/') $$;
  create function public.bb_can_edit() returns boolean language sql stable as $$ select coalesce(current_setting('test.admin', true), '') = '1' $$;
  create function public.bb_author_label(u uuid) returns text language sql stable as $$ select 'Maker ' || left(u::text, 4) $$;
  create function public.bb_author_avatar(u uuid) returns text language sql stable as $$ select null::text $$;
  create table public.bb_reports (id bigint generated always as identity primary key, reporter_id uuid not null,
    target_type text not null check (target_type ~ '^[a-z_]{3,20}$'), target_id text not null,
    reason text not null check (reason in ('spam','ofensivo','inapropiado','copyright','otro')), detail text,
    status text not null default 'open', resolved_by uuid, resolved_at timestamptz, created_at timestamptz not null default now(),
    unique (reporter_id, target_type, target_id));
  create table public.bb_mod_log (id bigint generated always as identity primary key, actor_id uuid, action text not null,
    target_type text, target_id text, note text, created_at timestamptz not null default now());
`);
await db.exec(readFileSync(join(root, 'supabase/096_batbox_batswatch.sql'), 'utf8'));
await db.exec(readFileSync(join(root, 'supabase/097_batswatch_editar_autor.sql'), 'utf8'));
await db.exec(readFileSync(join(root, 'supabase/098_batswatch_cambiar_foto.sql'), 'utf8'));
await db.exec(readFileSync(join(root, 'supabase/099_batswatch_credito_fotos.sql'), 'utf8'));
await db.exec(readFileSync(join(root, 'supabase/102_batswatch_credito_tarjeta.sql'), 'utf8'));

const A = '00000000-0000-0000-0000-00000000000a', U = '00000000-0000-0000-0000-00000000000b';
const role = { ADMIN: `set role authenticated; set test.admin='1'; set test.uid='${A}';`,
  USER: `set role authenticated; set test.admin='0'; set test.uid='${U}';`,
  ANON: `set role anon; set test.admin='0'; set test.uid='';` };
const userN = (n) => `set role authenticated; set test.admin='0'; set test.uid='00000000-0000-0000-0000-0000000000${n}';`;
async function as(who, sql, params = []) {
  await db.exec('reset role; ' + (role[who] || who));
  try { const r = await db.query(sql, params); return r.rows[0] ? Object.values(r.rows[0])[0] : null; }
  finally { await db.exec('reset role;'); }
}
async function err(who, sql, params = []) { try { await as(who, sql, params); return null; } catch (e) { return e.message; } }
const img = (uid, n = 1) => Array.from({ length: n }, (_, i) => ({ kind: 'muestra', path: `${uid}/f${i}.webp`, thumb_path: `${uid}/t${i}.webp`, w: 1200, h: 900 }));
const submit = (who, p) => as(who, 'select public.bb_sw_submit($1)', [p]);

// 0. Etapa solo admins
check((await err('ANON', 'select public.bb_sw_catalog()'))?.includes('no está disponible'), 'solo admins: anon bloqueado');
check((await err('USER', 'select public.bb_sw_submit($1)', [{ brand: 'X', color_name: 'Y', images: img(U) }]))?.includes('no está disponible'), 'solo admins: usuario bloqueado');
check((await as('ADMIN', 'select public.bb_sw_catalog()')).materials.length > 0, 'solo admins: admin entra');
await db.exec("create or replace function public.bb_sw_admin_only() returns boolean language sql immutable as $$ select false $$;");

// 1. Catálogo público
const cat = await as('ANON', 'select public.bb_sw_catalog()');
check(cat.materials.length >= 14 && cat.finishes.length >= 9 && cat.stats.variants === 0, 'catálogo inicial');
check(await err('ANON', 'select * from public.bb_sw_variants') !== null, 'anon no lee tablas directo');

// 2. Aportes
check((await err('ANON', 'select public.bb_sw_submit($1)', [{ brand: 'X', color_name: 'Azul', images: img(U) }])) !== null, 'anon no aporta');
const s1 = await submit('USER', { brand: 'Grilon3', material: 'PLA', color_name: 'Azul Francia', barcode: '7790000000011',
  hex: '#1f3fa0', lab: [30, 15, -55], family: 'azul', props: ['multicolor', 'inventada'], images: img(U, 2) });
check(s1.new_variant === true && s1.slug === 'grilon3-pla-azul-francia', 'crea variante nueva: ' + s1.slug);
const s2 = await submit(userN('c1'), { brand: ' GRILON3 ', material: 'PLA', color_name: 'azul  francia', hex: '#203C9C', lab: [29, 14, -54],
  images: img('00000000-0000-0000-0000-0000000000c1') });
check(s2.variant === s1.variant && !s2.new_variant, 'mismo producto/color → misma variante (sin ficha duplicada)');
const s3 = await submit(userN('c2'), { barcode: '7790000000011', hex: '#2040A0', lab: [31, 16, -56], images: img('00000000-0000-0000-0000-0000000000c2') });
check(s3.variant === s1.variant, 'código de barras lleva a la variante existente');
// 2b. Editar con el lapicito: admin o quien creó el color
check(await as('USER', 'select public.bb_sw_can_edit($1)', [s1.variant]) === true, 'autor puede editar su color');
check(await as(userN('c1'), 'select public.bb_sw_can_edit($1)', [s1.variant]) === false, 'otro usuario no puede editar');
check((await err(userN('c1'), 'select public.bb_sw_edit_variant($1, $2)', [s1.variant, { color_name: 'Hackeado' }]))?.includes('Solo quien creó'), 'otro usuario: edición rechazada');
check(await as('ANON', 'select public.bb_sw_can_edit($1)', [s1.variant]).catch?.(() => false) !== true, 'anon no edita');
await as('USER', 'select public.bb_sw_edit_variant($1, $2)', [s1.variant, { color_name: 'Azul Francia', sku: 'GR-AZ1', material: 'PLA' }]);
check((await db.query('select sku from public.bb_sw_variants where id = $1', [s1.variant])).rows[0].sku === 'GR-AZ1', 'autor editó el SKU');
await as('ADMIN', 'select public.bb_sw_edit_variant($1, $2)', [s1.variant, { sku: 'GR-AZ2' }]);
check((await db.query('select sku from public.bb_sw_variants where id = $1', [s1.variant])).rows[0].sku === 'GR-AZ2', 'admin edita cualquier color');
const nimg = [{ kind: 'muestra', path: `${U}/nueva.webp`, thumb_path: `${U}/nueva_t.webp`, w: 1200, h: 900 }];
const old = await as('USER', 'select public.bb_sw_replace_photo($1, $2)', [s1.variant, { images: nimg, hex: '#102080', lab: [20, 20, -60] }]);
check(Array.isArray(old) && old.length === 2 && old[0].path.startsWith(U), 'cambiar foto: devuelve las 2 fotos viejas');
check((await db.query("select count(*)::int n from public.bb_sw_images i join public.bb_sw_submissions s on s.id = i.submission_id where s.variant_id = $1 and s.user_id = $2", [s1.variant, U])).rows[0].n === 1, 'cambiar foto: queda solo la nueva');
check((await err(userN('c1'), 'select public.bb_sw_replace_photo($1, $2)', [s1.variant, { images: img('00000000-0000-0000-0000-0000000000c1') }]))?.includes('Solo quien creó'), 'cambiar foto: otro usuario rechazado');
check((await err('USER', 'select public.bb_sw_replace_photo($1, $2)', [s1.variant, { images: img(A) }]))?.includes('no es válida'), 'cambiar foto: ruta ajena rechazada');


check((await err('USER', 'select public.bb_sw_submit($1)', [{ brand: 'A', color_name: 'B', images: [{ path: 'otro/x.webp' }] }])).includes('foto'), 'foto de otra carpeta rechazada');
check((await err('USER', 'select public.bb_sw_submit($1)', [{ brand: 'A', color_name: 'B', images: img(U, 5) }])).includes('fotos'), 'más de 4 fotos rechazado');
check((await err('USER', 'select public.bb_sw_submit($1)', [{ brand: 'A', color_name: 'B', hex: 'rojo', images: img(U) }])).includes('HEX'), 'HEX inválido');
const s4 = await submit('USER', { brand: 'Printalot', material: 'PETG', finish: 'silk', color_name: 'Azul Eléctrico', hex: '#0050ff', lab: [40, 40, -90], family: 'azul', images: img(U) });

// 3. Lecturas
const v = await as('ANON', 'select public.bb_sw_variant($1)', [s1.slug]);
check(v.samples === 3 && v.submissions.length === 3 && v.barcodes[0] === '7790000000011', 'ficha con 3 aportes y código');
check(v.props.length === 1 && v.props[0] === 'multicolor', 'propiedad inválida descartada');
check(v.hex === '#1F3FA0' || v.hex === '#203C9C' || v.hex === '#2040A0', 'color de consenso = un aporte real');
check(!JSON.stringify(v).includes('@'), 'sin mails en la ficha');
const srch = await as('ANON', 'select public.bb_sw_search($1)', ['francia']);
check(srch.total === 1, 'búsqueda por nombre');
check((await as('ANON', "select public.bb_sw_search(null, null, 'PETG')")).total === 1, 'filtro material');
check((await as('ANON', "select public.bb_sw_search(p_family => 'azul')")).total === 2, 'filtro familia');
check((await as('ANON', 'select public.bb_sw_search($1)', ['7790000000011'])).total === 1, 'búsqueda por código de barras');
const cmp = await as('ANON', 'select public.bb_sw_cards($1)', [[s4.variant, s1.variant]]);
check(cmp.length === 2 && cmp[0].brand === 'Printalot' && cmp[1].photos.length === 3, 'comparador: orden pedido y fotos de todos los aportes');
const lk = await as('ANON', 'select public.bb_sw_lookup($1)', ['7790000000011']);
check(lk.exact?.slug === s1.slug, 'lookup exacto por código');
check((await as('ANON', "select public.bb_sw_lookup(null, 'grilon3', 'azul')")).similar.length === 1, 'lookup similares');
await as('ANON', 'select public.bb_sw_view($1)', [s1.variant]);
check((await as('ANON', 'select public.bb_sw_variant($1)', [s1.slug])).views === 1, 'contador de vistas');

// 4. Reportes → ocultado automático con 3
for (const n of ['d1', 'd2']) await as(userN(n), "select public.bb_sw_report('submission', $1, 'spam')", [s2.submission]);
check((await as('ANON', 'select public.bb_sw_variant($1)', [s1.slug])).samples === 3, 'con 2 reportes sigue visible');
await as(userN('d2'), "select public.bb_sw_report('submission', $1, 'spam')", [s2.submission]); // repetido: no cuenta
check((await as('ANON', 'select public.bb_sw_variant($1)', [s1.slug])).samples === 3, 'reporte repetido no suma');
await as(userN('d3'), "select public.bb_sw_report('submission', $1, 'spam')", [s2.submission]);
check((await as('ANON', 'select public.bb_sw_variant($1)', [s1.slug])).samples === 2, '3 reportes → aporte oculto');
check((await as('SELECT 1', 'select count(*)::int from public.bb_mod_log where action = $1', ['auto_ocultar'])) === 1, 'auto-ocultado en log');

// 5. Admin
check((await err('USER', 'select public.bb_sw_admin_overview()')) !== null, 'usuario común no entra al admin');
const ov = await as('ADMIN', 'select public.bb_sw_admin_overview()');
check(ov.recent.length === 4 && ov.brands.length === 2, 'overview admin');
await as('ADMIN', "select public.bb_sw_admin_set('submission', $1, 'published')", [s2.submission]);
check((await as('ANON', 'select public.bb_sw_variant($1)', [s1.slug])).samples === 3, 'admin restaura aporte');
check((await as('SELECT 1', "select count(*)::int from public.bb_reports where status = 'open'")) === 0, 'restaurar cierra reportes');
await as('ADMIN', 'select public.bb_sw_admin_merge($1, $2)', [s4.variant, s1.variant]);
const merged = await as('ANON', 'select public.bb_sw_variant($1)', ['printalot-petg-azul-electrico']);
check(merged?.merged_into === s1.slug, 'variante fusionada redirige');
check((await as('ANON', 'select public.bb_sw_variant($1)', [s1.slug])).samples === 4, 'fusión mueve aportes');
await as('ADMIN', 'select public.bb_sw_admin_edit_variant($1, $2)', [s1.variant, { color_name: 'Azul Francia Oficial', sku: 'GR-AZ-01', nozzle_min: 200, nozzle_max: 220 }]);
const ed = await as('ANON', 'select public.bb_sw_variant($1)', [s1.slug]);
check(ed.color_name === 'Azul Francia Oficial' && ed.sku === 'GR-AZ-01' && ed.nozzle[0] === 200, 'admin corrige datos');
check((await err('USER', 'select public.bb_sw_admin_merge($1, $2)', [s1.variant, s4.variant])) !== null, 'usuario no fusiona');

// 6. Borrar propio
const paths = await as(userN('c1'), 'select public.bb_sw_delete_mine($1)', [s2.submission]);
check(paths.length === 2, 'borrar propio devuelve rutas de fotos');
check((await err('USER', 'select public.bb_sw_delete_mine($1)', [s3.submission])) !== null, 'no borra aportes ajenos');

// 7. Límite diario
let lim = null;
for (let i = 0; i < 9 && !lim; i++) lim = await err('USER', 'select public.bb_sw_submit($1)', [{ brand: 'Lim', color_name: 'C' + i, images: img(U) }]);
check(lim && lim.includes('10 aportes'), 'límite de 10 aportes por día');

// 8. Rollback
await db.exec(readFileSync(join(root, 'supabase/096_rollback.sql'), 'utf8'));
check((await as('SELECT 1', "select count(*)::int from pg_tables where tablename like 'bb_sw_%'")) === 0, 'rollback limpia todo');

// 9. Color (CIEDE2000 contra pares de Sharma 2005)
const C = await import('../src/lib/swatchColor.js');
const pairs = [[[50,2.6772,-79.7751],[50,0,-82.7485],2.0425],[[50,-1.3802,-84.2814],[50,0,-82.7485],1.0],[[50,2.5,0],[73,25,-18],27.1492],
  [[50,2.5,0],[50,3.1736,0.5854],1.0],[[60.2574,-34.0099,36.2677],[60.4626,-34.1751,39.4387],1.2644],[[2.0776,0.0795,-1.135],[0.9033,-0.0636,-0.5514],0.9082]];
for (const [a, b, e] of pairs) check(Math.abs(C.deltaE2000(a, b) - e) < 1e-4, `ΔE2000 ${a} vs ${b} = ${C.deltaE2000(a, b)} (esperado ${e})`);
const lab = C.hexToLab('#FF0000');
check(Math.abs(lab[0] - 53.24) < 0.05 && Math.abs(lab[1] - 80.09) < 0.05 && Math.abs(lab[2] - 67.2) < 0.05, 'sRGB rojo → Lab ' + lab);
check(C.familyOf('#1D4ED8') === 'azul' && C.familyOf('#F5F5F5') === 'blanco' && C.familyOf('#111111') === 'negro' && C.familyOf('#2A9D55') === 'verde', 'familias');

// 10. Lectura de etiquetas (OCR → campos sugeridos; nunca inventa)
const { parseLabel, findBrand, validEan } = await import('../src/lib/swatchLabel.js');
const L1 = parseLabel(`GRILON3\nPLA SILK\nAzul Francia\nDiámetro 1.75 mm  Peso neto 1 kg\nTemp. de impresión 190-220°C\nLOTE: A2311\n7 790123 456787`);
check(L1.fields.brand === 'Grilon3' && L1.fields.material === 'PLA' && L1.fields.line === 'Silk' && L1.fields.color_name === 'Azul Francia', 'etiqueta AR: ' + JSON.stringify(L1.fields));
check(L1.fields.diameter === '1.75' && L1.fields.barcode === '7790123456787' && !('nozzle_min' in L1.fields), 'etiqueta AR: diámetro/EAN, sin temperaturas');
const L2 = parseLabel('Bambu Lab\nPLA Matte\nCharcoal Black\n1.75mm 1kg\nPrinting temp 190-230');
check(L2.fields.brand === 'Bambu Lab' && L2.fields.material === 'PLA' && L2.fields.line === 'Matte' && L2.fields.color_name === 'Charcoal Black', 'etiqueta Bambu: ' + JSON.stringify(L2.fields));
const L3 = parseLabel('Prlntalot\nP1A+ ROJO FUEGO\n1,75');
check(L3.fields.brand === 'Printalot' && L3.fields.material === 'PLA+' && L3.fields.color_name === 'Rojo Fuego', 'OCR con errores: ' + JSON.stringify(L3.fields));
const L9 = parseLabel('ny\nPLA |\nREACH\ncom.ar EIn3.nth\n313 PLA HEGRO 1.76MM 1 KG\n7 798049 6\nMade Mn A a');
check(L9.fields.brand === "3N3" && L9.fields.material === "PLA" && L9.fields.color_name === "Negro" && L9.fields.diameter === "1.75" && !L9.fields.barcode, "etiqueta real 3N3: " + JSON.stringify(L9.fields));
const L4 = parseLabel('texto ilegible ### 12345 warning keep dry');
check(Object.keys(L4.fields).length === 0, 'texto basura → nada sugerido: ' + JSON.stringify(L4.fields));
check(findBrand('ESUN PLA+ Fire Engine Red') === 'eSUN' && findBrand('PLASTICO GENERICO') === null, 'marcas: exacta y sin falsos positivos');
check(validEan('7790123456787') && !validEan('7790123456782') && !validEan('ABC123'), 'dígito verificador EAN');

console.log(`BATSWATCH 096: ${ok} OK, ${bad} fallas`);
process.exit(bad ? 1 : 0);
