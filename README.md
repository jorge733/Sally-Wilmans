# Club de la Montaña

Sitio web del Club de la Montaña (Sally Willmans): las familias ven las próximas salidas, inscriben a sus hijos y pagan en línea con Flow. Sally administra todo desde su propio panel.

**Stack:** Next.js en Cloudflare Workers (con OpenNext) · Supabase (base de datos Postgres y fotos) · Flow (flow.cl) · correos con Resend. Antes: Vercel y Firebase.

## Estado

El sitio público y el panel funcionan con datos reales en Supabase. Lo que queda está en **Pendiente**.

**Sitio público**

- Inicio: portada, próximas salidas (con filtro por edad cuando hay salidas para distintos grupos de edad), cómo funciona, quiénes somos, cuidados, galería, preguntas y contacto. Textos y fotos se editan desde el panel.
- Detalle de cada salida: fecha, lugar, edades, horario, qué llevar, precio, cupos y fotos de la salida. Cuántos cupos quedan se muestra solo cuando quedan 10 o menos (`MOSTRAR_CUPOS_DESDE` en `src/lib/salida-utils.ts`); antes dice «Cupos disponibles».
- Ficha de inscripción: datos de cada niño, salud, apoderado, contacto de emergencia y autorización.
- Club de Verano por semanas: la familia elige semanas completas (y días sueltos si la salida tiene precio por día); los cupos se cuentan por día.
- Pago con Flow, comprobante en `/inscripcion/[id]` y reintento si el pago falla.
- Política de cambios y devoluciones en `/devoluciones` (enlazada desde el pie). Ver **Devoluciones**.
- Blog en `/blog`: listado y cada artículo en `/blog/[id]`, con portada, fotos, autora, tiempo de lectura y «Sigue leyendo». Los tres más nuevos aparecen en el inicio (solo si hay alguno publicado). Enlazado en el menú y en el pie.
- Encuesta para jóvenes de 13 a 16 años en `/encuesta` (juegos, actividades, temas y formatos). Se puede destacar con un aviso en el inicio desde el panel.
- Imágenes para compartir (WhatsApp, Instagram) del sitio, de cada salida, de la encuesta, del blog y de cada artículo (con su portada, o cerros si no tiene) (`opengraph-image.tsx`). Las páginas sin imagen propia repiten la del sitio (`OG_IMAGEN_SITIO`).
- Animaciones al hacer scroll, favicon y botón de WhatsApp.
- SEO: `/sitemap.xml` (inicio, salidas vigentes, blog y encuesta), `/robots.txt` (cierra panel, pagos y fichas) y datos estructurados para Google: el club y sus preguntas frecuentes en el inicio, cada salida como evento con fecha, lugar, precio y cupos, y cada artículo del blog (`src/lib/datos-estructurados.tsx`).

**Correos (Resend)**

- Al pagar: confirmación al apoderado (con un resumen de la política de devoluciones) y aviso a `ADMIN_NOTIFY_EMAIL`. Cada correo sale una sola vez aunque Flow avise dos veces.
- Cada respuesta de la encuesta llega también por correo.
- Sin `RESEND_API_KEY` los correos solo se anotan en la consola.

**Pendiente**

1. Pago real: cargar `FLOW_API_KEY` y `FLOW_SECRET_KEY` de Sally en Cloudflare y hacer una compra de prueba en sandbox.flow.cl.
2. Verificar el dominio del remitente en Resend.
3. Dominio propio. Al tenerlo: cambiar `SITE_URL` en Cloudflare, agregar el sitio en Google Search Console, poner el código de verificación en `GOOGLE_SITE_VERIFICATION`, volver a publicar y enviar `/sitemap.xml` desde Search Console. Poner el link del sitio en la bio de Instagram y crear el Perfil de Empresa en Google.

## Panel (/admin)

- **Salidas**: crear, editar, duplicar y borrar salidas; armar las semanas del Club de Verano; subir fotos de cada salida.
- **Inscritos**: fichas de cada salida, para imprimir o descargar en planilla (CSV). Incluye **Contactos para WhatsApp (.vcf)** y **Copiar teléfonos**: ver *Difusión de WhatsApp*.
- **Inscripción sin pago en el sitio**: el enlace secreto está arriba en la página de editar cada salida publicada y en el botón «Copiar enlace sin pago» de Inscritos. Ver *Pago por fuera*.
- **Blog**: escribir, editar y borrar artículos (título, resumen, fecha, portada y texto), como borrador o publicados. El editor tiene botones de formato, fotos dentro del texto y vista previa. El formato está explicado en `src/lib/blog.ts`. La dirección de cada artículo sale del título al crearlo y no cambia después. Las fotos que se quitan o reemplazan se borran de Storage al guardar.
- **Encuesta**: resumen de respuestas y borrar las que no sirvan.
- **Contenido**: textos de la página de inicio y fotos (portada, quiénes somos y galería, con formato normal, ancha, alta o grande). Lo que no se edite usa los textos de `src/lib/site.ts`.
- **Ajustes**: contacto y texto de autorización.

Acceso:

- Se entra con una sola clave, guardada en Cloudflare como `ADMIN_PASSWORD` (variable secreta).
- La sesión dura 7 días, en una cookie firmada con `SESSION_SECRET`. Si cambias `SESSION_SECRET`, se cierran todas las sesiones.
- Para cambiar la clave: Cloudflare → Workers & Pages → club-de-la-montana → Settings → Variables and Secrets → `ADMIN_PASSWORD`.

## Difusión de WhatsApp

WhatsApp no deja que una web agregue contactos ni envíe difusiones sola: la lista de difusión solo recibe a quienes ya están en la agenda de Sally. Por eso el panel deja todo listo:

1. En **Inscritos** de la salida, «Contactos para WhatsApp (.vcf)» descarga a los apoderados (pagados y por confirmar), con el teléfono normalizado a +56. Cada contacto se llama «Nombre – Club Montaña – Salida».
2. Sally abre el archivo en su celular e importa los contactos.
3. En WhatsApp: Nueva difusión, y busca «Club Montaña» para elegirlos todos. Tope: 256 contactos por lista.

«Copiar teléfonos» copia los números por si prefiere otra vía. Teléfonos que no se pueden leer se omiten.

## Pago por fuera

Para quienes no compran en el sitio, cada salida tiene un enlace secreto (`/salidas/[id]/inscripcion?k=...`, visible al final de la página de la salida en el panel). Con él llenan la misma ficha, pero no pasan por Flow:

- La inscripción queda `por_confirmar` con `origen: "externo"`: el cupo se toma de inmediato y no vence.
- Llegan los correos (resumen al apoderado y aviso a Sally).
- En **Inscritos** aparece con «Pago por confirmar»; Sally pulsa **Confirmar pago** (pasa a `pagada` y recién ahí suma a «Recaudado») o **Anular** (libera el cupo).
- El enlace sale de firmar el id de la salida con `SESSION_SECRET` (`src/lib/enlace-externo.ts`): no se guarda y no se puede adivinar. Cambiar `SESSION_SECRET` cambia todos los enlaces.

## Supabase

- Proyecto `club-de-la-montana` en supabase.com (región São Paulo).
- **Base de datos:** cada colección es una tabla con `id`, `data` (el documento en JSON) y `version`: `salidas`, `inscripciones`, `blog`, `ajustes`, `galeria`, `encuesta_jovenes`. El esquema está en `supabase/esquema.sql` y se corre en Supabase → SQL Editor (se puede volver a correr).
- `src/lib/db.ts` da una API parecida a la de Firestore (`db.collection(...).doc(...)`, `where`, `runTransaction`). Los cambios se guardan con la función `guardar_documentos`, que rechaza un cambio si otro se cruzó (así no se pisan los cupos) y lo vuelve a intentar.
- **Fotos:** carpeta pública `fotos` de Supabase Storage. Se achican en el navegador (lado mayor 1920 px) antes de subirse.
- Solo el servidor entra a la base de datos, con `SUPABASE_SECRET_KEY` (Supabase → Project Settings → API Keys → Secret keys). Las tablas tienen RLS activado y sin permisos para el navegador.

### Copia desde Firebase

El sitio usaba Firebase (proyecto `clubdelamontana-chile`). Para pasar todo a Supabase, una vez:

1. En Cloudflare deben estar `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL` y `FIREBASE_PRIVATE_KEY` (cuenta de servicio de Firebase).
2. Entrar al panel en `/admin/migrar` y pulsar **Copiar datos**: copia las colecciones con los mismos id. Repetirlo reemplaza los documentos con los de Firebase.
3. Pulsar **Copiar fotos** hasta que diga «Faltan: 0»: baja cada foto de Firebase Storage, la sube a Supabase con la misma ruta y cambia las URL.

Después se pueden borrar las variables `FIREBASE_*` de Cloudflare y la página `/admin/migrar` (`src/app/admin/(panel)/migrar` y `src/lib/migracion-firebase.ts`).

## Pagos (Flow)

1. La ficha llama a `iniciarInscripcion`: reserva el cupo por 30 minutos y crea la orden en Flow.
2. El apoderado paga en Flow. Flow avisa a `/api/flow/confirmacion` y devuelve al apoderado a `/api/flow/retorno` (con POST), que lo manda a `/inscripcion/[id]`.
3. En ambos casos se consulta el estado a la API de Flow y se marca la inscripción como pagada. Se envían los correos una sola vez.
4. Si el pago se rechaza, el cupo sigue guardado y el apoderado puede reintentar desde `/inscripcion/[id]`. Si no paga en 30 minutos, el cupo se libera solo.

Para probar con dinero ficticio: crea una cuenta en https://sandbox.flow.cl, usa sus credenciales y `FLOW_API_URL=https://sandbox.flow.cl/api`. Flow tiene que poder llegar a la URL del sitio, así que se prueba en la dirección de Cloudflare, no en localhost. En local, `PAGO_SIMULADO=1` salta Flow.

Si corres un segundo servidor de desarrollo en la misma carpeta (por ejemplo, desde otra sesión), usa la configuración `web-aparte` de `.claude/launch.json`: compila en `.next-aparte` en el puerto 3005 para no pisar la carpeta `.next`.

## Devoluciones

Política acordada con Sally en noviembre de 2026:

- **La familia cancela una salida:** con aviso por WhatsApp de al menos 24 horas antes del inicio, se devuelve el 100%. Con menos de 24 horas, el mismo día o si el niño no llega, no hay devolución: puede recuperar el día en otra salida sin pagar de nuevo, según cupos, dentro de 6 meses.
- **Club de Verano:** cada semana se cancela completa, con 24 horas de aviso antes de su primer día (100% de esa semana). Una vez que la semana comenzó, los días faltados no se devuelven, pero se recuperan dentro de 6 meses.
- **El club suspende la salida** (mal tiempo, pocos inscritos u otro motivo): la familia elige otra fecha o la devolución del 100%.
- **Trámite:** los avisos solo por WhatsApp; la devolución se hace por transferencia dentro de 3 días hábiles desde que la familia envía los datos de su cuenta. Los casos excepcionales, como una enfermedad con certificado médico, se evalúan caso a caso.

Dónde aparece:

- Página `/devoluciones`, enlazada desde el pie de página y en `/sitemap.xml`.
- Ficha de inscripción: casilla obligatoria antes de pagar. Cada inscripción guarda `devoluciones: { aceptada, version, fecha }`.
- Preguntas frecuentes del inicio (la del mal tiempo y «¿Y si mi hijo o hija no puede ir?»). Si las preguntas ya se guardaron desde el panel, hay que actualizarlas ahí.
- Correo de confirmación: resumen y enlace.

El texto está en `src/lib/devoluciones.ts`. Si la política cambia, edita ese archivo y sube `VERSION_DEVOLUCIONES`, para distinguir qué versión aceptó cada familia.

## Cloudflare

El sitio se publica en Cloudflare (Workers & Pages) con [OpenNext](https://opennext.js.org/cloudflare). Configuración en `wrangler.jsonc` y `open-next.config.ts`.

Publicación: el repositorio está conectado en Cloudflare (Workers & Pages > club-de-la-montana) y publica solo con cada cambio en `main`.

- Comando de build: `npx opennextjs-cloudflare build` · deploy: `npx opennextjs-cloudflare deploy` · preview: `npx opennextjs-cloudflare upload`.
- No hay caché de páginas: todas se generan en cada visita, así que no hay que crear KV ni D1 y el build no necesita claves.
- Variables y secretos (los de `.env.example`, más `SITE_URL` con la dirección pública del sitio): Cloudflare > club-de-la-montana > Settings > Variables and Secrets. `keep_vars` en `wrangler.jsonc` evita que un deploy los borre.

Desde la terminal: `npx wrangler login` y `npm run deploy`. Para probar el build de Cloudflare en local: copiar `.dev.vars.example` a `.dev.vars` y `npm run preview` (http://localhost:8787).

Las imágenes para compartir se pasan a JPEG con Cloudflare Images (binding `IMAGES`); en `next dev` salen en PNG.

## Desarrollo

```bash
npm install
npm run dev
```

Abre http://localhost:3000. Las variables de entorno están descritas en `.env.example`.

Para cargar salidas desde un JSON (por ejemplo `scripts/datos-ejemplo.json`):

```bash
npm run cargar -- scripts/datos-ejemplo.json
```

En `logo/` están los logos del club y en `redes/` el material para anunciar el sitio en Instagram.
