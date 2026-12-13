#!/usr/bin/env node
/**
 * Copia todos los datos y fotos de Firebase (Firestore + Storage) a Supabase (Postgres + Storage).
 * Se corre una sola vez, después de aplicar supabase/migrations/ en el proyecto de Supabase.
 *
 *   npm run migrar-firebase              → copia todo
 *   npm run migrar-firebase -- --en-seco → solo muestra lo que copiaría, sin escribir nada
 *
 * Lee de .env.local:
 *   Firebase (origen):  FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY, FIREBASE_STORAGE_BUCKET
 *   Supabase (destino): DATABASE_URL, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (y SUPABASE_BUCKET si no es "fotos")
 *
 * Se puede correr varias veces: los documentos se reemplazan por id y las fotos se sobrescriben.
 * Cada foto se copia a la misma ruta (public/...) y su URL de Firebase se cambia por la de
 * Supabase en todos los datos, incluido el texto de los artículos del blog.
 */
import { cert, initializeApp } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { createClient } from "@supabase/supabase-js";
import postgres from "postgres";

const enSeco = process.argv.includes("--en-seco");

/** Colección de Firestore → tabla de Postgres */
const TABLAS = {
  salidas: "salidas",
  inscripciones: "inscripciones",
  ajustes: "ajustes",
  blog: "blog",
  encuestaJovenes: "encuesta_jovenes",
};

function falta(...nombres) {
  const sin = nombres.filter((n) => !process.env[n]);
  if (sin.length) {
    console.error(`Faltan variables de entorno: ${sin.join(", ")}`);
    process.exit(1);
  }
}
falta("FIREBASE_PROJECT_ID", "FIREBASE_STORAGE_BUCKET", "DATABASE_URL", "SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY");

const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n");
const app = initializeApp({
  ...(process.env.FIREBASE_CLIENT_EMAIL && privateKey
    ? {
        credential: cert({
          projectId: process.env.FIREBASE_PROJECT_ID,
          clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
          privateKey,
        }),
      }
    : {}),
  projectId: process.env.FIREBASE_PROJECT_ID,
  storageBucket: process.env.FIREBASE_STORAGE_BUCKET,
});
const firestore = getFirestore(app);
const bucketFirebase = getStorage(app).bucket();

const nombreBucket = process.env.SUPABASE_BUCKET || "fotos";
const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const fotos = supabase.storage.from(nombreBucket);
const sql = postgres(process.env.DATABASE_URL, { prepare: false, max: 3 });

/** Valores de Firestore → JSON (las fechas como milisegundos, igual que guarda la app). */
function aJson(v) {
  if (v instanceof Timestamp) return v.toMillis();
  if (v instanceof Date) return v.getTime();
  if (Array.isArray(v)) return v.map(aJson);
  if (v && typeof v === "object") {
    if (typeof v.path === "string" && typeof v.firestore === "object") return v.path; // referencia a documento
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, aJson(x)]));
  }
  return v;
}

const esUrlFirebase = (u) => typeof u === "string" && /firebasestorage\.googleapis\.com|storage\.googleapis\.com/.test(u);

/** Busca todas las fotos guardadas como { url, path } con URL de Firebase. */
function buscarFotos(v, encontradas) {
  if (Array.isArray(v)) v.forEach((x) => buscarFotos(x, encontradas));
  else if (v && typeof v === "object") {
    if (typeof v.path === "string" && v.path && esUrlFirebase(v.url)) encontradas.set(v.url, v.path);
    Object.values(v).forEach((x) => buscarFotos(x, encontradas));
  }
}

/** Reemplaza cada URL vieja por la nueva en cualquier texto del documento. */
function cambiarUrls(v, urls) {
  if (typeof v === "string") {
    let s = v;
    for (const [vieja, nueva] of urls) if (s.includes(vieja)) s = s.split(vieja).join(nueva);
    return s;
  }
  if (Array.isArray(v)) return v.map((x) => cambiarUrls(x, urls));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, cambiarUrls(x, urls)]));
  return v;
}

// 1) Leer Firestore
const docs = []; // { tabla, id, datos }
const colecciones = await firestore.listCollections();
for (const col of colecciones) {
  const tabla = TABLAS[col.id];
  if (!tabla) {
    console.warn(`⚠ La colección "${col.id}" no se usa en el sitio: no se copia.`);
    continue;
  }
  const snap = await col.get();
  for (const d of snap.docs) docs.push({ tabla, id: d.id, datos: aJson(d.data()) });
  console.log(`· ${col.id}: ${snap.size} documentos`);
}

// 2) Copiar fotos
const porCopiar = new Map(); // url de Firebase → path
for (const d of docs) buscarFotos(d.datos, porCopiar);
const rutas = [...new Set(porCopiar.values())];
console.log(`· ${rutas.length} fotos en Storage`);

const nuevaUrl = new Map(); // path → url de Supabase
let fallidas = 0;
for (const [i, path] of rutas.entries()) {
  const url = fotos.getPublicUrl(path).data.publicUrl;
  if (enSeco) {
    nuevaUrl.set(path, url);
    continue;
  }
  try {
    const archivo = bucketFirebase.file(path);
    const [[meta], [contenido]] = await Promise.all([archivo.getMetadata(), archivo.download()]);
    const { error } = await fotos.upload(path, contenido, {
      contentType: meta.contentType ?? "image/jpeg",
      cacheControl: "31536000",
      upsert: true,
    });
    if (error) throw new Error(error.message);
    nuevaUrl.set(path, url);
    process.stdout.write(`\r  fotos copiadas: ${i + 1}/${rutas.length}`);
  } catch (e) {
    fallidas++;
    console.error(`\n✗ No se pudo copiar ${path}: ${e.message}`);
  }
}
if (rutas.length && !enSeco) process.stdout.write("\n");

const urls = [...porCopiar].filter(([, path]) => nuevaUrl.has(path)).map(([vieja, path]) => [vieja, nuevaUrl.get(path)]);

// 3) Guardar en Postgres (todo o nada)
if (enSeco) {
  console.log(`\nEn seco: se guardarían ${docs.length} documentos y ${rutas.length} fotos en Supabase. No se escribió nada.`);
} else {
  await sql.begin(async (tx) => {
    for (const d of docs) {
      await tx`
        insert into ${tx(d.tabla)} (id, datos) values (${d.id}, ${tx.json(cambiarUrls(d.datos, urls))})
        on conflict (id) do update set datos = excluded.datos`;
    }
  });
  console.log(`\nListo: ${docs.length} documentos y ${rutas.length - fallidas} fotos copiadas a Supabase.`);
  if (fallidas) console.log(`⚠ ${fallidas} fotos no se copiaron (siguen apuntando a Firebase). Vuelve a correr el script.`);
}

const sinCambiar = docs.filter((d) => JSON.stringify(cambiarUrls(d.datos, urls)).match(/firebasestorage\.googleapis\.com/));
if (sinCambiar.length) {
  console.log(`⚠ ${sinCambiar.length} documentos todavía tienen enlaces a Firebase Storage:`);
  for (const d of sinCambiar.slice(0, 20)) console.log(`   ${d.tabla}/${d.id}`);
}
await sql.end();
