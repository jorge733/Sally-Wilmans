"use server";

import { revalidatePath } from "next/cache";
import { requerirAdmin } from "@/lib/auth";
import { anularInscripcionExterna, confirmarPagoExterno } from "@/lib/inscripciones";

export async function confirmarPago(inscripcionId: string, salidaId: string): Promise<{ error?: string } | void> {
  await requerirAdmin();
  try {
    await confirmarPagoExterno(inscripcionId);
  } catch (e) {
    console.error("No se pudo confirmar el pago", e);
    return { error: "No se pudo confirmar. Intenta de nuevo." };
  }
  revalidatePath(`/admin/salidas/${salidaId}/inscritos`);
}

export async function anularInscripcion(inscripcionId: string, salidaId: string): Promise<{ error?: string } | void> {
  await requerirAdmin();
  try {
    await anularInscripcionExterna(inscripcionId);
  } catch (e) {
    console.error("No se pudo anular la inscripción", e);
    return { error: "No se pudo anular. Intenta de nuevo." };
  }
  revalidatePath(`/admin/salidas/${salidaId}/inscritos`);
  revalidatePath("/admin");
}
