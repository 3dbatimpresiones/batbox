# BATSWATCH by 3DBAT — Fase 0: auditoría y propuesta técnica

> El universo del color en impresión 3D. Estado: **propuesta para revisión** (2026-12-03). Nada implementado, nada aplicado en Supabase.

---

## 1. Diagnóstico de la infraestructura actual

| Área | Lo que hay hoy | Impacto en BATSWATCH |
|---|---|---|
| Front | Vite 7 + React 18.3, router por hash (`src/App.jsx`), páginas lazy (`lazy(() => import(...))`), publicado en GitHub Pages y en 3dbat.com.ar/batbox | Nueva página `#/batswatch` lazy, igual que BATCUTTER/BATVITRO |
| Auth | Supabase Auth solo Google + PKCE (`src/auth/AuthContext.jsx`). Cualquier cuenta Google entra como usuario **gratis**; `bb_is_member()` = Makers Club activo (incluye prueba); `bb_can_edit()` / `bb_is_owner()` / rol `admin`/`editor` en `authorized_members` | Lectura pública (anon), aporte con `auth.uid()` sin exigir Club (precedente: 043 sugerencias gratis, 077 rifas públicas) |
| Base | Supabase (plan **free**: 500 MB base, 1 GB storage, 5 GB egreso/mes; keep-alive por Actions). 95 migraciones manuales `supabase/NNN_*.sql` + `NNN_rollback.sql`, prefijo `bb_`, RPC `security definer` con límites por usuario | Migraciones `096+`, tablas `bb_sw_*`, mismo estilo RPC+rollback |
| Storage | Buckets `bb-community` (público, 3 MB, jpg/png/webp, carpeta `uid/`, tope 300 objetos/usuario), `batbox-media`, `bb-lib-previews`, `bb-partners`, rifas | Bucket nuevo `bb-swatch` con la misma política por carpeta |
| Imágenes | `shrinkImage()` en `src/lib/communityApi.js`: canvas → WebP 0,82, lado máx. 1600. Re-encodear por canvas **ya elimina EXIF/GPS** | Reusar; agregar miniatura 320 px |
| Moderación | `bb_reports` (target_type `post`/`comment`), `bb_mod_log` (auditoría), panel `Admin.jsx` con pestañas y pestaña Comunidad | Ampliar `target_type` (migración aditiva) y sumar pestaña **BATSWATCH** |
| Comunidad | `bb_profiles`, `bb_author_label()` / `bb_author_avatar()` (sin mails), `bb_badges` + `bb_user_badges`, notificaciones | Perfil de colaborador e insignias sin tablas nuevas de usuario |
| Config | `bb_settings` (clave/valor jsonb, ej. `filacolor`) | Reglas de validación y límites editables (`key='batswatch'`) |
| Extra | Worker Cloudflare (`workers/biblioteca-descargas`), `manifold-3d` ya instalado, `fflate` | Worker = vía a R2 si el storage crece; manifold para el modelo oficial |
| Existentes relacionados | `#/filacolor` es la página del **proveedor** (links, sin catálogo). `bb_lib_makes.filament` (094) es texto libre. `Manager Filamento 3DBAT/filamentos.js` tiene marcas + peso de carretes | No hay catálogo de colores: no se duplica nada. Marcas del Manager sirven de **semilla**; `filament` de "Lo hice" podrá enlazar a una variante más adelante |

**Conclusión:** BATBOX ya tiene todo lo necesario (auth, storage, moderación, insignias, panel, compresión). No hace falta infraestructura paralela. La única restricción real es el **plan free de Supabase** (storage y egreso de imágenes).

## 2. Componentes reutilizables

- `lib/supabase.js` (`sb`), `lib/router.js`, `lib/safeUrl.js`, `components/Icon.jsx`, `ui.jsx`, `Badge.jsx`, `Layout.jsx` (Toast), `CoverCropper.jsx` (recorte → base para el selector de región de color).
- `shrinkImage()` + patrón de subida `uid/archivo.webp`.
- `bb_reports`, `bb_mod_log`, `bb_badges`, `bb_profiles`, `bb_author_label/avatar`, `bb_settings`, `bb_can_edit()`.
- `FeedbackButton` (sugerencias con `source='batswatch'`).
- `bb_content` (alta en Herramientas como gratis, orden/destacada ya resueltos).
- Sistema de diseño `3DBAT_DESIGN_SYSTEM.md`: `--dark #131D47`, `--cyan #5DDADB` (acción), `--pink #F78EB6` (editable/selección), `--indigo #3437A2`, violeta complementario.

## 3. Arquitectura propuesta

```
#/batswatch            Descubrir (buscador, explorador, stats, CTA "Aportar muestra")
#/batswatch/f/<slug>   Ficha de variante (fotos, color, datos, aportes)
#/batswatch/aportar    Asistente mobile-first (escanear → datos → fotos → color → publicar)
#/batswatch/comparar?ids=a,b,c      Comparador (link compartible = la URL)
#/batswatch/color?hex=…             Buscador por color / por imagen
#/batswatch/paleta/<id|?ids=…>      Creador de paletas
#/batswatch/maker/<uid>             Perfil de colaborador
Admin → pestaña BATSWATCH (cola de aportes, reportes, marcas/materiales, fusiones)
```

- **Lecturas:** RPC `bb_sw_search(...)` paginada (keyset), `bb_sw_variant(slug)`, `bb_sw_stats()`; `select` anon solo sobre filas `approved`.
- **Escrituras:** solo por RPC `security definer` (`bb_sw_submit`, `bb_sw_validate`, `bb_sw_report`, `bb_sw_admin_*`) con límites diarios, validación de rutas `uid/…` y log en `bb_mod_log`. Sin `insert` directo desde el cliente.
- **Procesamiento:** todo en el navegador (color, compresión, código de barras, OCR). Cero servicios pagos.
- **Código propio:** `src/lib/swatch/` → `color.js` (sRGB↔Lab, CIEDE2000, k-means), `scan.js`, `ocr.js`, `quality.js`, `api.js`.

## 4. Modelo de base de datos (migración 096, aditiva)

Nombres adaptados a la convención `bb_`. Catálogos chicos editables por admin.

| Tabla | Campos clave |
|---|---|
| `bb_sw_brands` | id, slug uniq, name, manufacturer_id?, country?, website?, logo_path?, status |
| `bb_sw_manufacturers` | id, name, country? |
| `bb_sw_materials` | id, code (`PLA`,`PLA+`,`PETG`,`ABS`,`ASA`,`TPU`,`TPS`,`PA`,`PC`,`CF/GF`,`OTRO`), family, notes |
| `bb_sw_finishes` | id, code (`estandar`,`silk`,`matte`,`brillante`,`glitter`,`marmol`,`madera`…) |
| `bb_sw_properties` | id, code (`translucido`,`multicolor`,`rainbow`,`dual`,`fotoluminiscente`,`termocromico`,`uv`,`cf`…) |
| `bb_sw_products` | id, brand_id, line_name, material_id, finish_id, diameter (1.75/2.85), nozzle_min/max, bed_min/max, official_url?, status |
| `bb_sw_variants` | id, product_id, slug uniq, color_name, sku?, opacity (`opaco`/`semi`/`translucido`/`transparente`), color_family, **hex, L, a, b** (consenso), color_source (`foto`/`instrumento`/`fabricante`), samples_count, views, status |
| `bb_sw_variant_props` | variant_id, property_id (N:M, separa base vs. propiedades) |
| `bb_sw_barcodes` | code uniq, kind (EAN13/UPC/…), variant_id, confirmed_count |
| `bb_sw_submissions` | id, variant_id, user_id, lot?, printer?, params jsonb?, notes ≤500, has_reference_card, quality_score 0-100, status (`pending`/`approved`/`rejected`/`hidden`), created_at, reviewed_by/at |
| `bb_sw_images` | id, submission_id, kind (`muestra`/`bobina`/`caja`/`etiqueta`/`codigo`), path, thumb_path, w, h, bytes |
| `bb_sw_measurements` | id, submission_id, image_id, region jsonb, hex, L, a, b, method (`foto`/`foto+tarjeta`/`colorimetro`), share (multicolor), rank |
| `bb_sw_validations` | submission_id, user_id, verdict (`coincide`/`no_coincide`/`dato_erroneo`), unique(sub,user) |
| `bb_sw_palettes` / `bb_sw_palette_items` | id, user_id, name, public, slug / palette_id, variant_id, position |
| `bb_sw_change_requests` | id, target (`variant`/`product`/`brand`), target_id, user_id, diff jsonb, status |

Reusados: `bb_reports` (agregar `sw_submission`, `sw_variant`, `sw_duplicate` al `check`), `bb_mod_log`, `bb_badges`.

**Índices:** trigram (`pg_trgm`) en `color_name`/`line_name`/`brand.name`; btree en (`L`,`a`,`b`) para prefiltrar cercanía; `barcodes.code`; `submissions(status, created_at)`.
**Color consenso:** mediana de Lab de las muestras aprobadas (trigger o RPC al aprobar); las con `colorimetro` pesan más y se marcan aparte.
**Duplicados:** match exacto por código de barras/SKU; si no, similitud trigram de marca+línea+color + ΔE < 3 → aviso "¿es este?" antes de crear variante nueva.
**Rollback:** `096_rollback.sql` borra solo `bb_sw_*` y el bucket; el `check` de `bb_reports` vuelve al original.

## 5. Interfaz y navegación

- Entrada: tarjeta en **Herramientas** (gratis, visible para todos) + acceso desde la ficha de Filacolor y desde "Lo hice" de la Biblioteca (fase 4).
- **Descubrir:** hero con buscador + chip HEX; "rueda" de familias cromáticas; filas de Marcas, Materiales, Últimas, Más vistas, Colores populares; contador del catálogo; CTA cyan fijo "Aportar muestra" (botón flotante en móvil).
- **Tarjeta de muestra:** bloque de color grande (protagonista), foto en miniatura abajo, marca · material · nombre, `N aportes`, sello "Color estimado por foto" / "Medido con instrumento".
- **Ficha:** galería, chips de propiedades, temperaturas, códigos, variaciones entre lotes (cada aporte con su punto de color), botones Comparar / Agregar a paleta / Reportar.
- **Asistente de aporte (móvil):** 6 pasos con barra de progreso, guía fotográfica ilustrada, campos detectados en rosa (editables) con marca "detectado — revisá".
- Estilo: fondo oscuro 3DBAT neutro para no contaminar la percepción del color; los swatches sin bordes de color, con borde gris neutro.

## 6. Costos operativos (plan free Supabase)

| Recurso | Supuesto | Consumo |
|---|---|---|
| Foto principal | 1200 px WebP q0,8 ≈ 90–140 KB | — |
| Miniatura | 320 px WebP ≈ 10–15 KB | — |
| Aporte promedio | 3 fotos | ≈ 400 KB |
| Storage 1 GB | — | ≈ **2.500 aportes** |
| Base 500 MB | fila de aporte+medición ≈ 2 KB | > 100.000 aportes |
| Egreso 5 GB/mes | grillas solo con miniaturas + bloque de color CSS | ≈ 300.000 vistas de miniatura/mes |

Medidas: límites MVP 3 fotos/aporte, 5 aportes/día, 300 objetos/usuario; tope de bucket 400 KB; `loading="lazy"`; `Cache-Control` largo (rutas inmutables); el color se pinta con CSS (no cuesta egreso).
**Umbral de escalado:** al pasar 700 MB de storage → mover fotos a **Cloudflare R2** (10 GB gratis, egreso gratis) usando la cuenta/Worker que ya existe. Costo esperado año 1: **USD 0**.

## 7. Tecnologías y justificación

| Necesidad | Elección | Por qué |
|---|---|---|
| Código de barras | `BarcodeDetector` nativo si existe; si no, **`zxing-wasm`** (carga diferida) | Nativo en Chrome Android; **no** existe en iOS Safari ni Chrome Windows → zxing-wasm cubre todo; siempre queda ingreso manual |
| Cámara | `<input type="file" accept="image/*" capture="environment">` + `getUserMedia` para escaneo en vivo | El input funciona en todos los iPhone sin permisos raros |
| OCR | **Tesseract.js** (spa+eng), carga diferida solo en el paso "etiqueta" | Gratis y local; ~3–5 MB la primera vez; resultado siempre como sugerencia editable |
| Color | Librería propia (≈200 líneas): sRGB→linear→XYZ(D65)→Lab, **CIEDE2000**, k-means k≤5, descarte de píxeles saturados/oscuros (reflejos/sombras), recorte de bordes | Sin dependencias; ΔE2000 es el estándar perceptual |
| Calidad de foto | Heurísticas locales: nitidez (varianza Laplaciano), exposición (histograma), % clipping (reflejos), % sombras, detección de tarjeta de referencia (manual en MVP) | 0 costo; puntaje orientativo, no bloquea |
| Imágenes | Canvas → WebP (AVIF descartado: codificación lenta en móvil y sin soporte en Safari viejo) | Ya probado en BATBOX |
| Modelo 3D | Generado con **manifold-3d** (ya instalado) a STL + 3MF con `fflate` | Mismo pipeline que otras herramientas |
| Exportar paleta | HEX/CSV/JSON, PNG por canvas, `.gpl` (GIMP/Inkscape), `.ase` (Adobe) | Formatos abiertos simples; perfiles de laminador quedan "a evaluar" (no hay estándar de color de filamento útil) |

## 8. Riesgos técnicos

1. **Precisión del color**: fotos de celular varían mucho → todo se rotula "estimado", consenso por mediana, sello distinto para instrumento/tarjeta. Nunca prometer equivalencias exactas.
2. **Storage/egreso del plan free** → límites + miniaturas + umbral R2.
3. **Spam / baja calidad** → todo aporte nuevo entra `pending` en MVP; aprobación automática solo para colaboradores con historial (fase 4); límites por día; insignias por aportes **aprobados**, no por cantidad.
4. **Duplicados y datos inventados** → código de barras como clave fuerte, aviso de similares, fusión admin con log; OCR nunca autocompleta sin confirmación.
5. **Compatibilidad de cámara** (iOS, escritorio) → fallback por input de archivo y manual.
6. **Peso de OCR/zxing** → carga diferida, solo en el asistente.
7. **Privacidad** → EXIF eliminado por re-encode, autor mostrado con `bb_author_label` (sin mail), RLS con lectura anon limitada a filas aprobadas y columnas públicas.
8. **Marcas y fotos de terceros** → solo fotos propias del usuario; logos de marca opcionales y cargados por admin.
9. **Migraciones manuales** (no hay CLI de migraciones): mantener el patrón NNN + rollback y probar con PGlite (ya está en devDependencies) antes de aplicar.

## 9. Roadmap detallado

**Fase 1 — MVP (≈ 2–3 bloques de trabajo)**
1. Migración 096 (tablas, RLS, RPC, bucket, seeds de materiales/acabados/propiedades + marcas desde `Manager Filamento`), probada en PGlite.
2. `lib/swatch/api.js` + página Descubrir + búsqueda con filtros + ficha.
3. Aporte manual (sin escáner): datos, fotos comprimidas, color elegido a mano con cuentagotas simple.
4. **Comparar lado a lado (pedido del usuario):** botón "+ Comparar" en cada tarjeta y ficha; bandeja inferior con hasta 4 elegidos (ej. azul de marca A y azul de marca B); vista en columnas con las fotos de muestra a la misma altura y mismo fondo neutro, el bloque de color de cada una y marca/material debajo; en móvil, 2 columnas con deslizador. El link de la comparación es la URL (`?ids=`).
5. Admin → pestaña BATSWATCH: cola, aprobar/rechazar, marcas/materiales, fusionar, reportes.
6. Alta en Herramientas (gratis) y publicación.

**Fase 2 — Digitalización:** escáner (BarcodeDetector/zxing), OCR, selector de región + k-means + ΔE, indicador de calidad, guía fotográfica, modelo oficial STL/3MF.
**Fase 3 — Herramientas cromáticas:** buscador por HEX/paleta (CIEDE2000), por imagen, comparador avanzado (ΔE entre elegidos, comparar aportes de un mismo producto, foto con zoom sincronizado), paletas con export.
**Fase 4 — Comunidad:** validaciones, insignias, perfil, auto-aprobación por confianza, estadísticas, R2 si hace falta, enlace con "Lo hice".

**Modelo oficial (propuesta para Fase 2):** placa 60×30 mm, escalones de espesor 0,4 / 0,8 / 1,2 / 1,6 / 2,4 / 3,2 mm (transparencia), una pared vertical de 10 mm (acabado lateral), media superficie con texto en bajorrelieve "BATSWATCH" (textura y brillo), hueco rectangular para etiqueta escrita/QR y agujero de llavero para colgar en un aro de muestras. ≈ 4–5 g, ≈ 15 min. Instrucciones: capa 0,2, 2 perímetros, 15 % relleno, sin alisado, cara superior hacia la cámara.

## 10. Criterios de aceptación

**Fase 1**
- Usuario anónimo navega, busca y filtra; no ve mails ni datos privados (verificado con consulta anon).
- Usuario Google gratis aporta una muestra desde el celular con ≥1 foto; las fotos llegan en WebP sin EXIF y < 400 KB.
- Un aporte a un producto existente se agrega como muestra, no crea ficha nueva.
- Aporte se publica al instante; con 3 reportes se oculta solo; admin oculta/restaura/fusiona y cada acción queda en `bb_mod_log`.
- Límites diarios y de fotos rechazan desde la base (probado por RPC).
- Se eligen 2–4 filamentos de marcas distintas y sus fotos se ven una al lado de la otra; el link reabre la misma comparación.
- Migración + rollback probados en PGlite; `npm run build` sin errores; `test:batswatch` pasa; nada roto en otras secciones.

**Fase 2**
- Escaneo de EAN funciona en Chrome Android, Safari iOS y Chrome escritorio (fallback zxing); con código existente lleva a la ficha.
- OCR propone campos editables; nunca guarda sin confirmación.
- Extracción de color estable (misma foto → mismo HEX); prueba unitaria CIEDE2000 contra los pares de Sharma (ΔE ±0,0001).
- STL y 3MF del modelo oficial imprimen bien en A1 (prueba real).

**Fase 3**
- HEX → top 12 variantes ordenadas por ΔE2000 en < 500 ms con 5.000 variantes.
- Comparación y paleta se reabren idénticas desde su link; exportan HEX/PNG/GPL/ASE válidos.
- Toda coincidencia se muestra como "aproximada".

**Fase 4**
- Insignias solo cuentan aportes aprobados; validaciones únicas por usuario; panel muestra storage usado vs. umbral.

## Decisiones tomadas (2026-12-03, usuario)

1. **Fotos:** Supabase (`bb-swatch`) con límites; R2 solo si pasa 700 MB.
2. **Moderación:** los aportes **se publican solos** (`approved` al crear). Control posterior: reportes, ocultar desde admin y ocultado automático al llegar a 3 reportes abiertos.
3. **Ruta:** `#/batswatch` dentro de BATBOX.
