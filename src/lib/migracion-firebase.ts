import "server-only";
import { db, supabase } from "./db";
import { CARPETA_FOTOS, urlPublica } from "./storage";

/**
 * Copia única de Firebase a Supabase (panel > /admin/migrar).
 *
 * 1. `copiarDatos`: lee todas las colecciones de Firestore (API REST, con la cuenta de servicio de
 *    FIREBASE_CLIENT_EMAIL / FIREBASE_PRIVATE_KEY) y las guarda en Supabase con los mismos id.
 * 2. `copiarFotos`: busca en Supabase las fotos que todavía apuntan a Firebase Storage, las baja,
 *    las sube a Supabase Storage con la misma ruta y cambia las URL. Va de a tandas, porque
 *    Cloudflare limita cuántas peticiones hace cada visita.
 *
 * Se puede repetir: la copia de datos reemplaza los documentos con los de Firebase.
 */

export const COLECCIONES = ["salidas", "inscripciones", "blog", "ajustes", "galeria", "encuestaJovenes"] as const;
const FOTOS_POR_TANDA = 15;

/* ───────────── Acceso a Google con la cuenta de servicio ───────────── */

function base64url(datos: ArrayBuffer | string): string {
  const bytes = typeof datos === "string" ? new TextEncoder().encode(datos) : new Uint8Array(datos);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function tokenGoogle(): Promise<string> {
  const email = process.env.FIREBASE_CLIENT_EMAIL;
  const pem = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n");
  if (!email || !pem) throw new Error("Faltan FIREBASE_CLIENT_EMAIL o FIREBASE_PRIVATE_KEY en Cloudflare.");
  const der = Uint8Array.from(
    atob(pem.replace(/-----(BEGIN|END) PRIVATE KEY-----/g, "").replace(/\s+/g, "")),
    (c) => c.charCodeAt(0),
  );
  const clave = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, [
    "sign",
  ]);
  const ahora = Math.floor(Date.now() / 1000);
  const cuerpo = `${base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${base64url(
    JSON.stringify({
      iss: email,
      scope: "https://www.googleapis.com/auth/datastore",
      aud: "https://oauth2.googleapis.com/token",
      iat: ahora,
      exp: ahora + 3600,
    }),
  )}`;
  const firma = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", clave, new TextEncoder().encode(cuerpo));
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${cuerpo}.${base64url(firma)}`,
    }),
  });
  const json = (await res.json()) as { access_token?: string; error_description?: string };
  if (!json.access_token) throw new Error(`Google no aceptó la clave de Firebase: ${json.error_description ?? res.status}`);
  return json.access_token;
}

/* ───────────── Firestore por REST ───────────── */

type Valor = Record<string, unknown>;

/** Pasa un valor de la API REST de Firestore a JSON normal. */
export function desdeFirestore(v: Valor): unknown {
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return Number(v.doubleValue);
  if ("booleanValue" in v) return v.booleanValue;
  if ("nullValue" in v) return null;
  if ("timestampValue" in v) return Date.parse(String(v.timestampValue));
  if ("referenceValue" in v) return v.referenceValue;
  if ("bytesValue" in v) return v.bytesValue;
  if ("geoPointValue" in v) return v.geoPointValue;
  if ("arrayValue" in v) return ((v.arrayValue as { values?: Valor[] }).values ?? []).map(desdeFirestore);
  if ("mapValue" in v) return camposAJson((v.mapValue as { fields?: Record<string, Valor> }).fields);
  return null;
}

function camposAJson(campos: Record<string, Valor> | undefined): Record<string, unknown> {
  return Object.fromEntries(Object.entries(campos ?? {}).map(([k, v]) => [k, desdeFirestore(v)]));
}

/** Emulador de Firestore (solo pruebas locales): sin TLS y con el token "owner". */
const emulador = () => process.env.FIRESTORE_EMULATOR_HOST;

async function leerColeccion(
  token: string,
  proyecto: string,
  coleccion: string,
): Promise<{ id: string; data: Record<string, unknown> }[]> {
  const docs: { id: string; data: Record<string, unknown> }[] = [];
  let pagina = "";
  do {
    const base = emulador() ? `http://${emulador()}` : "https://firestore.googleapis.com";
    const url = new URL(`${base}/v1/projects/${proyecto}/databases/(default)/documents/${coleccion}`);
    url.searchParams.set("pageSize", "300");
    if (pagina) url.searchParams.set("pageToken", pagina);
    const res = await fetch(url, { headers: { authorization: `Bearer ${token}` } });
    if (!res.ok) throw new Error(`Firestore respondió ${res.status} al leer ${coleccion}: ${(await res.text()).slice(0, 200)}`);
    const json = (await res.json()) as { documents?: { name: string; fields?: Record<string, Valor> }[]; nextPageToken?: string };
    for (const d of json.documents ?? []) docs.push({ id: d.name.split("/").pop()!, data: camposAJson(d.fields) });
    pagina = json.nextPageToken ?? "";
  } while (pagina);
  return docs;
}

export async function copiarDatos(): Promise<Record<string, number>> {
  const proyecto = process.env.FIREBASE_PROJECT_ID;
  if (!proyecto) throw new Error("Falta FIREBASE_PROJECT_ID en Cloudflare.");
  const token = emulador() ? "owner" : await tokenGoogle();
  const resumen: Record<string, number> = {};
  for (const coleccion of COLECCIONES) {
    const docs = await leerColeccion(token, proyecto, coleccion);
    resumen[coleccion] = docs.length;
    const tabla = coleccion === "encuestaJovenes" ? "encuesta_jovenes" : coleccion;
    for (let i = 0; i < docs.length; i += 200) {
      const cambios = docs.slice(i, i + 200).map((d) => ({ tabla, id: d.id, data: d.data, version: null }));
      const { error } = await supabase().rpc("guardar_documentos", { cambios });
      if (error) throw new Error(`Supabase: ${error.message}`);
    }
  }
  return resumen;
}

/* ───────────── Fotos ───────────── */

// Las URL que generaba el sitio: .../v0/b/<bucket>/o/<ruta>?alt=media&token=<uuid>
const URL_FIREBASE = /https:\/\/firebasestorage\.googleapis\.com\/v0\/b\/[^/"\s]+\/o\/[^"?\s)]+\?alt=media(?:&token=[0-9a-fA-F-]+)?/g;

/** Ruta de la foto dentro del bucket, a partir de su URL de Firebase Storage. */
function rutaDe(url: string): string {
  return decodeURIComponent(url.split("/o/")[1].split("?")[0]);
}

async function documentosConFotosDeFirebase() {
  const lista: { coleccion: string; id: string; texto: string }[] = [];
  for (const coleccion of COLECCIONES) {
    const { docs } = await db.collection(coleccion).get();
    for (const d of docs) {
      const texto = JSON.stringify(d.data());
      if (texto.includes("firebasestorage.googleapis.com")) lista.push({ coleccion, id: d.id, texto });
    }
  }
  return lista;
}

/** Copia una tanda de fotos. Devuelve cuántas copió y cuántas faltan. */
export async function copiarFotos(): Promise<{ copiadas: number; faltan: number; errores: string[] }> {
  const docs = await documentosConFotosDeFirebase();
  const urls = [...new Set(docs.flatMap((d) => d.texto.match(URL_FIREBASE) ?? []))];
  const tanda = urls.slice(0, FOTOS_POR_TANDA);
  const reemplazos = new Map<string, string>();
  const errores: string[] = [];

  for (const url of tanda) {
    const ruta = rutaDe(url);
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Firebase respondió ${res.status}`);
      const { error } = await supabase()
        .storage.from(CARPETA_FOTOS)
        .upload(ruta, await res.arrayBuffer(), {
          contentType: res.headers.get("content-type") ?? "image/jpeg",
          cacheControl: "31536000",
          upsert: true,
        });
      if (error) throw new Error(error.message);
      reemplazos.set(url, urlPublica(ruta));
    } catch (e) {
      errores.push(`${ruta}: ${e instanceof Error ? e.message : e}`);
    }
  }

  // Cambia las URL en los documentos (la ruta de cada foto queda igual).
  for (const d of docs) {
    let texto = d.texto;
    for (const [vieja, nueva] of reemplazos) texto = texto.split(vieja).join(nueva);
    if (texto !== d.texto) await db.collection(d.coleccion).doc(d.id).set(JSON.parse(texto));
  }
  return { copiadas: reemplazos.size, faltan: urls.length - reemplazos.size, errores };
}

/** Cuántos documentos hay en Supabase y cuántas fotos siguen en Firebase. */
export async function estadoMigracion(): Promise<{ documentos: Record<string, number>; fotosEnFirebase: number }> {
  const documentos: Record<string, number> = {};
  let fotos = new Set<string>();
  for (const coleccion of COLECCIONES) {
    const { docs } = await db.collection(coleccion).get();
    documentos[coleccion] = docs.length;
    for (const d of docs) fotos = new Set([...fotos, ...(JSON.stringify(d.data()).match(URL_FIREBASE) ?? [])]);
  }
  return { documentos, fotosEnFirebase: fotos.size };
}
