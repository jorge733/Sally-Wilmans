"use server";

import { z } from "zod";
import { obtenerAjustes, obtenerSalida } from "@/lib/data";
import { db } from "@/lib/db";
import { edades, nombreNino, normalizarRut, rutValido } from "@/lib/format";
import { GRUPOS_SANGUINEOS } from "@/lib/types";
import { tokenExternoValido } from "@/lib/enlace-externo";
import { ErrorInscripcion, reservar } from "@/lib/inscripciones";
import { enviarAvisosInscripcion } from "@/lib/email";
import { aSalida } from "@/lib/data";

const texto = (max: number, mensaje: string) => z.string().trim().min(1, mensaje).max(max);

const esquema = z.object({
  salidaId: z.string().min(1).max(120),
  dias: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).max(150).default([]),
  ninos: z
    .array(
      z.object({
        nombre: texto(80, "Falta el nombre de un niño"),
        apellidoPaterno: texto(60, "Falta el primer apellido de un niño"),
        apellidoMaterno: texto(60, "Falta el segundo apellido de un niño"),
        rut: z
          .string()
          .trim()
          .refine(rutValido, "Revisa el RUT de cada niño")
          .transform(normalizarRut),
        edad: z.number().int().min(1).max(18),
        meses: z.number().int().min(0).max(11),
        alergias: texto(500, "Indica si cada niño tiene alergias (o escribe «ninguna»)"),
        grupoSanguineo: z.enum([...GRUPOS_SANGUINEOS, ""]).default(""),
        salud: texto(1000, "Indica si cada niño tiene alguna enfermedad o condición (o escribe «ninguna»)"),
      }),
    )
    .min(1, "Agrega al menos un niño")
    .max(5, "Máximo 5 niños por inscripción"),
  apoderado: z.object({
    nombre: texto(120, "Falta el nombre del apoderado"),
    rut: z
      .string()
      .trim()
      .regex(/^[0-9.]{7,12}-?[0-9kK]$/, "Revisa el RUT del apoderado"),
    email: z.email("Revisa el correo del apoderado").max(160),
    telefono: texto(30, "Falta el teléfono del apoderado"),
  }),
  emergencia: z.object({
    nombre: texto(120, "Falta el nombre del contacto de emergencia"),
    telefono: texto(30, "Falta el teléfono del contacto de emergencia"),
    relacion: texto(60, "Indica la relación del contacto de emergencia"),
  }),
  retiro: z.object({
    nombre: texto(120, "Falta el nombre de quien retira a los niños"),
    telefono: texto(30, "Falta el teléfono de quien retira a los niños"),
  }),
  centroMedico: texto(160, "Indica a qué centro médico llevarlos en caso de accidente"),
  comentarios: z.string().trim().max(2000).default(""),
  autoriza: z.boolean().refine((v) => v, "Debes aceptar la autorización"),
  aceptaDevoluciones: z.boolean().refine((v) => v, "Debes aceptar la política de cambios y devoluciones"),
});

export type DatosFicha = z.input<typeof esquema>;

/**
 * Envía la ficha: toma el cupo y avisa por correo. Primero se paga: Sally recibe el pago por fuera
 * y recién ahí envía el enlace secreto de la salida, sin el cual la ficha no se acepta.
 * Después ella confirma el pago desde el panel.
 */
export async function inscribir(
  datos: DatosFicha,
  token: string,
): Promise<{ ok: true; inscripcionId: string } | { ok: false; error: string }> {
  const r = esquema.safeParse(datos);
  if (!r.success) return { ok: false, error: r.error.issues[0]?.message ?? "Revisa los datos de la ficha" };
  const d = r.data;
  if (!tokenExternoValido(d.salidaId, token)) {
    return { ok: false, error: "Este enlace no es válido. Pide a Sally que te lo envíe de nuevo." };
  }

  const [salida, ajustes] = await Promise.all([obtenerSalida(d.salidaId), obtenerAjustes()]);
  if (!salida) return { ok: false, error: "La salida no existe." };
  const fuera = d.ninos.find((n) => n.edad < salida.edadMin || n.edad > salida.edadMax);
  if (fuera) {
    return {
      ok: false,
      error: `${nombreNino(fuera)} no está en el rango de edad de esta salida (${edades(salida.edadMin, salida.edadMax)}).`,
    };
  }

  try {
    const insc = await reservar({
      salidaId: salida.id,
      apoderado: { ...d.apoderado, email: d.apoderado.email.toLowerCase() },
      emergencia: d.emergencia,
      retiro: d.retiro,
      centroMedico: d.centroMedico,
      comentarios: d.comentarios,
      ninos: d.ninos,
      dias: d.dias,
      textoAutorizacion: ajustes.textoAutorizacion,
      externa: true,
    });
    const ref = db.collection("inscripciones").doc(insc.id);
    await ref.update({ avisosEnviados: true });
    try {
      const fresca = await db.collection("salidas").doc(salida.id).get();
      await enviarAvisosInscripcion({ ...insc, avisosEnviados: true }, aSalida(fresca));
    } catch (e) {
      // La ficha ya quedó guardada y Sally la ve en el panel; el correo no debe frenar al apoderado.
      console.error("No se pudieron enviar los avisos de la ficha", e);
      await ref.update({ avisosEnviados: false }).catch(() => {});
    }
    return { ok: true, inscripcionId: insc.id };
  } catch (e) {
    if (e instanceof ErrorInscripcion) return { ok: false, error: e.message };
    console.error("No se pudo guardar la ficha", e);
    return { ok: false, error: "No pudimos guardar la ficha. Intenta de nuevo en unos minutos." };
  }
}
