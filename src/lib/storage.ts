import "server-only";
import crypto from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const TIPOS = ["image/jpeg", "image/png", "image/webp"];
export const MAX_BYTES = 4 * 1024 * 1024;

/** Bucket público de Supabase Storage donde van las fotos (lo crea la migración inicial). */
const BUCKET = process.env.SUPABASE_BUCKET || "fotos";

let cliente: SupabaseClient | null = null;

function fotos() {
  if (!cliente) {
    const url = process.env.SUPABASE_URL;
    const clave = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !clave) throw new Error("Faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY");
    cliente = createClient(url, clave, { auth: { persistSession: false, autoRefreshToken: false } });
  }
  return cliente.storage.from(BUCKET);
}

function nuevaRuta(carpeta: string, ext: string): string {
  return `public/${carpeta}/${Date.now()}-${crypto.randomBytes(4).toString("hex")}.${ext}`;
}

/** Mensaje para el panel cuando falla la subida por un problema del almacenamiento (no de la foto). */
export function errorAlmacenamiento(mensaje: string): string | null {
  if (/bucket not found|bucket does not exist/i.test(mensaje)) {
    return `Falta crear el bucket «${BUCKET}» en Supabase (Storage). Hay que crearlo, público, para poder subir fotos.`;
  }
  return null;
}

/** Sube una imagen a Supabase Storage y devuelve su URL pública. */
export async function subirImagen(archivo: File, carpeta: string): Promise<{ url: string; path: string }> {
  if (!TIPOS.includes(archivo.type)) throw new Error("La foto debe ser JPG, PNG o WebP.");
  if (archivo.size > MAX_BYTES) throw new Error("La foto pesa más de 4 MB.");

  const ext = archivo.type === "image/png" ? "png" : archivo.type === "image/webp" ? "webp" : "jpg";
  const path = nuevaRuta(carpeta, ext);
  const { error } = await fotos().upload(path, Buffer.from(await archivo.arrayBuffer()), {
    contentType: archivo.type,
    cacheControl: "31536000",
    upsert: false,
  });
  if (error) throw new Error(error.message);
  return { url: fotos().getPublicUrl(path).data.publicUrl, path };
}

/** Copia una imagen ya subida a otra carpeta, con su propia URL. */
export async function copiarImagen(origen: string, carpeta: string): Promise<{ url: string; path: string }> {
  const ext = origen.split(".").pop() ?? "jpg";
  const path = nuevaRuta(carpeta, ext);
  const { error } = await fotos().copy(origen, path);
  if (error) throw new Error(error.message);
  return { url: fotos().getPublicUrl(path).data.publicUrl, path };
}

export async function borrarImagen(path: string | null | undefined): Promise<void> {
  if (!path) return;
  try {
    const { error } = await fotos().remove([path]);
    if (error) throw error;
  } catch (e) {
    console.error("No se pudo borrar la foto", e);
  }
}
