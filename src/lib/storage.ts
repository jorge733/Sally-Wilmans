import "server-only";
import { supabase } from "./db";

const TIPOS = ["image/jpeg", "image/png", "image/webp"];
export const MAX_BYTES = 4 * 1024 * 1024;
/** Carpeta pública de Supabase Storage (ver supabase/esquema.sql). */
export const CARPETA_FOTOS = "fotos";

function nombreNuevo(carpeta: string, ext: string): string {
  const azar = Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(16).padStart(2, "0")).join("");
  return `public/${carpeta}/${Date.now()}-${azar}.${ext}`;
}

export function urlPublica(path: string): string {
  return supabase().storage.from(CARPETA_FOTOS).getPublicUrl(path).data.publicUrl;
}

/** Sube una imagen a Supabase Storage y devuelve su URL pública. */
export async function subirImagen(archivo: File, carpeta: string): Promise<{ url: string; path: string }> {
  if (!TIPOS.includes(archivo.type)) throw new Error("La foto debe ser JPG, PNG o WebP.");
  if (archivo.size > MAX_BYTES) throw new Error("La foto pesa más de 4 MB.");

  const ext = archivo.type === "image/png" ? "png" : archivo.type === "image/webp" ? "webp" : "jpg";
  const path = nombreNuevo(carpeta, ext);
  const { error } = await supabase()
    .storage.from(CARPETA_FOTOS)
    .upload(path, await archivo.arrayBuffer(), { contentType: archivo.type, cacheControl: "31536000", upsert: false });
  if (error) throw new Error(`No se pudo subir la foto: ${error.message}`);
  return { url: urlPublica(path), path };
}

/** Copia una imagen ya subida a otra carpeta, con su propia URL. */
export async function copiarImagen(origen: string, carpeta: string): Promise<{ url: string; path: string }> {
  const ext = origen.split(".").pop() ?? "jpg";
  const path = nombreNuevo(carpeta, ext);
  const { error } = await supabase().storage.from(CARPETA_FOTOS).copy(origen, path);
  if (error) throw new Error(`No se pudo copiar la foto: ${error.message}`);
  return { url: urlPublica(path), path };
}

export async function borrarImagen(path: string | null | undefined): Promise<void> {
  if (!path) return;
  const { error } = await supabase().storage.from(CARPETA_FOTOS).remove([path]);
  if (error) console.error("No se pudo borrar la foto", error);
}
