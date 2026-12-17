"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requerirAdmin } from "@/lib/auth";
import { copiarDatos, copiarFotos } from "@/lib/migracion-firebase";

function volver(mensaje: string, error = false): never {
  revalidatePath("/", "layout");
  redirect(`/admin/migrar?${error ? "error" : "ok"}=${encodeURIComponent(mensaje)}`);
}

export async function accionCopiarDatos(): Promise<void> {
  await requerirAdmin();
  let mensaje: string;
  try {
    const r = await copiarDatos();
    mensaje = `Datos copiados: ${Object.entries(r)
      .map(([c, n]) => `${c} ${n}`)
      .join(" · ")}`;
  } catch (e) {
    console.error("Error al copiar datos de Firebase", e);
    volver(e instanceof Error ? e.message : "No se pudieron copiar los datos", true);
  }
  volver(mensaje);
}

export async function accionCopiarFotos(): Promise<void> {
  await requerirAdmin();
  let mensaje: string;
  let fallo = false;
  try {
    const r = await copiarFotos();
    mensaje = `Fotos copiadas en esta tanda: ${r.copiadas}. Faltan: ${r.faltan}.`;
    if (r.errores.length) {
      fallo = true;
      mensaje += ` Con error: ${r.errores.slice(0, 3).join(" | ")}`;
    }
  } catch (e) {
    console.error("Error al copiar fotos de Firebase", e);
    volver(e instanceof Error ? e.message : "No se pudieron copiar las fotos", true);
  }
  volver(mensaje, fallo);
}
