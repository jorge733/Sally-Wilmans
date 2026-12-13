import "server-only";
import { actualizar, crear, leer, listar, nuevoId, transaccion, type Doc } from "./db";
import { aInscripcion, aSalida } from "./data";
import { fechaLarga, rangoDias } from "./format";
import {
  cuposLibres,
  diaAbierto,
  diasInscritos,
  diasSemana,
  libresDia,
  porDia,
  porSemanas,
  precioEleccion,
  salidaAbierta,
  semanaCompletaAbierta,
  tomadosEn,
} from "./salida-utils";
import { enviarAvisosInscripcion } from "./email";
import { VERSION_DEVOLUCIONES } from "./devoluciones";
import { ESTADO_FLOW, type EstadoFlow } from "./flow";
import type { Inscripcion, Nino, SemanaInscrita } from "./types";

/** Minutos que se guarda el cupo mientras el apoderado paga. */
export const MINUTOS_RESERVA = 30;

export class ErrorInscripcion extends Error {}

export interface DatosInscripcion {
  salidaId: string;
  apoderado: Inscripcion["apoderado"];
  emergencia: Inscripcion["emergencia"];
  retiro: NonNullable<Inscripcion["retiro"]>;
  centroMedico: string;
  comentarios: string;
  ninos: Nino[];
  /** Días elegidos, YYYY-MM-DD (solo en salidas por semanas; una semana completa = todos sus días) */
  dias: string[];
  textoAutorizacion: string;
  /** Ficha sin pago en el sitio: el cupo queda tomado hasta que Sally confirme o anule. */
  externa?: boolean;
}

/**
 * Cambios en la salida para tomar (signo 1) o devolver (signo -1) los cupos de una inscripción.
 * En salidas por semanas se mueve el cupo de cada día elegido; el de la semana es el de su día
 * más lleno y el total de la salida, la suma de las semanas.
 */
function cambiosCupos(
  salidaSnap: Doc,
  insc: { cantidad: number; semanas?: SemanaInscrita[] },
  signo: 1 | -1,
): Record<string, unknown> {
  const delta = signo * insc.cantidad;
  if (!insc.semanas?.length) return { cuposTomados: aSalida(salidaSnap).cuposTomados + delta };
  const elegidas = new Map(insc.semanas.map((w) => [w.id, new Set(diasInscritos(w))]));
  const semanas = aSalida(salidaSnap).semanas.map((w) => {
    const dias = elegidas.get(w.id);
    if (!dias) return w;
    const tomadosDia = Object.fromEntries(
      diasSemana(w).map((f) => [f, Math.max(0, tomadosEn(w, f) + (dias.has(f) ? delta : 0))]),
    );
    return { ...w, tomadosDia, cuposTomados: Math.max(0, ...Object.values(tomadosDia)) };
  });
  return { semanas, cuposTomados: semanas.reduce((t, w) => t + w.cuposTomados, 0) };
}

/**
 * Libera los cupos de reservas pendientes que ya vencieron.
 * Se llama antes de reservar y al abrir el panel, así no hace falta un cron.
 */
export async function liberarReservasVencidas(salidaId: string): Promise<void> {
  const ahora = Date.now();
  const pendientes = await listar("inscripciones", { salidaId, estado: "pendiente" });
  const vencidas = pendientes.filter((d) => (d.datos.expiraEn ?? 0) < ahora);
  for (const doc of vencidas) {
    await transaccion(async (tx) => {
      const fresca = await leer("inscripciones", doc.id, { q: tx, bloquear: true });
      if (fresca?.datos.estado !== "pendiente" || !fresca.datos.cupoReservado) return;
      const salidaSnap = await leer("salidas", salidaId, { q: tx, bloquear: true });
      await actualizar("inscripciones", doc.id, { estado: "expirada", cupoReservado: false }, tx);
      if (salidaSnap) await actualizar("salidas", salidaId, cambiosCupos(salidaSnap, aInscripcion(fresca), -1), tx);
    });
  }
}

/** Crea la inscripción y descuenta el cupo de forma atómica. */
export async function reservar(datos: DatosInscripcion): Promise<Inscripcion> {
  await liberarReservasVencidas(datos.salidaId);

  const inscId = nuevoId();
  const cantidad = datos.ninos.length;

  return transaccion(async (tx) => {
    const snap = await leer("salidas", datos.salidaId, { q: tx, bloquear: true });
    if (!snap) throw new ErrorInscripcion("La salida no existe.");
    const salida = aSalida(snap);
    if (!salidaAbierta(salida)) throw new ErrorInscripcion("Esta salida ya no recibe inscripciones.");

    let semanas: SemanaInscrita[] | undefined;
    let precioUnitario = salida.precio;
    if (porSemanas(salida)) {
      const conDias = porDia(salida);
      const pedidos = new Set(datos.dias);
      semanas = [];
      for (const w of salida.semanas) {
        const todos = diasSemana(w);
        const dias = todos.filter((f) => pedidos.has(f));
        if (!dias.length) continue;
        dias.forEach((f) => pedidos.delete(f));
        const completa = dias.length === todos.length;
        if (!conDias && !completa) {
          throw new ErrorInscripcion(`La semana del ${rangoDias(w.inicio, w.fin)} se inscribe completa.`);
        }
        if (conDias ? dias.some((f) => !diaAbierto(w, f)) : !semanaCompletaAbierta(w)) {
          throw new ErrorInscripcion(`La semana del ${rangoDias(w.inicio, w.fin)} ya no recibe inscripciones en esas fechas.`);
        }
        const llena = dias.find((f) => libresDia(w, f) < cantidad);
        if (llena) {
          const libres = libresDia(w, llena);
          throw new ErrorInscripcion(
            `El ${fechaLarga(llena)} ${libres === 1 ? "solo queda 1 cupo" : `solo quedan ${libres} cupos`}.`,
          );
        }
        semanas.push({
          id: w.id,
          inicio: w.inicio,
          fin: w.fin,
          precio: precioEleccion(w, dias.length, salida.precioDia),
          ...(completa ? {} : { dias }),
        });
      }
      if (pedidos.size) throw new ErrorInscripcion("Alguno de los días elegidos ya no está en el calendario. Recarga la página.");
      if (!semanas.length) throw new ErrorInscripcion(conDias ? "Elige al menos un día." : "Elige al menos una semana.");
      precioUnitario = semanas.reduce((t, w) => t + w.precio, 0);
    } else {
      const libres = cuposLibres(salida);
      if (cantidad > libres) {
        throw new ErrorInscripcion(
          libres === 1 ? "Solo queda 1 cupo en esta salida." : `Solo quedan ${libres} cupos en esta salida.`,
        );
      }
    }

    const ahora = Date.now();
    const insc: Omit<Inscripcion, "id"> = {
      salidaId: salida.id,
      salidaTitulo: salida.titulo,
      salidaFecha: semanas?.[0] ? diasInscritos(semanas[0])[0] : salida.fecha,
      apoderado: datos.apoderado,
      emergencia: datos.emergencia,
      retiro: datos.retiro,
      centroMedico: datos.centroMedico,
      comentarios: datos.comentarios,
      ninos: datos.ninos,
      ...(semanas ? { semanas } : {}),
      autorizacion: { aceptada: true, texto: datos.textoAutorizacion, fecha: ahora },
      devoluciones: { aceptada: true, version: VERSION_DEVOLUCIONES, fecha: ahora },
      cantidad,
      precioUnitario,
      total: precioUnitario * cantidad,
      estado: datos.externa ? "por_confirmar" : "pendiente",
      ...(datos.externa ? { origen: "externo" as const } : {}),
      cupoReservado: true,
      sobrecupo: false,
      flow: { token: null, flowOrder: null, url: null, status: null },
      avisosEnviados: false,
      creadoEn: ahora,
      expiraEn: datos.externa ? 0 : ahora + MINUTOS_RESERVA * 60_000,
      pagadoEn: null,
    };
    await crear("inscripciones", insc, { id: inscId, q: tx });
    await actualizar("salidas", salida.id, cambiosCupos(snap, { cantidad, semanas }, 1), tx);
    return { id: inscId, ...insc };
  });
}

/** true si ya no caben los niños de la inscripción (en la salida o en alguna de sus semanas). */
function hayMenosCupos(salida: ReturnType<typeof aSalida>, insc: Inscripcion): boolean {
  if (!insc.semanas?.length) return Math.max(0, salida.cupos - salida.cuposTomados) < insc.cantidad;
  return insc.semanas.some((elegida) => {
    const w = salida.semanas.find((x) => x.id === elegida.id);
    return !w || diasInscritos(elegida).some((f) => libresDia(w, f) < insc.cantidad);
  });
}

/** Deshace una reserva que no alcanzó a llegar a Flow (por ejemplo, si Flow no respondió). */
export async function cancelarReserva(inscripcionId: string): Promise<void> {
  await transaccion(async (tx) => {
    const snap = await leer("inscripciones", inscripcionId, { q: tx, bloquear: true });
    if (!snap || snap.datos.estado !== "pendiente" || !snap.datos.cupoReservado) return;
    const salidaSnap = await leer("salidas", snap.datos.salidaId, { q: tx, bloquear: true });
    await actualizar("inscripciones", inscripcionId, { estado: "expirada", cupoReservado: false }, tx);
    if (salidaSnap) await actualizar("salidas", salidaSnap.id, cambiosCupos(salidaSnap, aInscripcion(snap), -1), tx);
  });
}

/** Sally confirma que recibió el pago de una ficha sin pago en el sitio. */
export async function confirmarPagoExterno(inscripcionId: string): Promise<void> {
  await transaccion(async (tx) => {
    const snap = await leer("inscripciones", inscripcionId, { q: tx, bloquear: true });
    if (!snap || snap.datos.estado !== "por_confirmar") return;
    await actualizar("inscripciones", inscripcionId, { estado: "pagada", pagadoEn: Date.now() }, tx);
  });
}

/** Sally anula una inscripción sin pago en el sitio (o ya confirmada): el cupo vuelve a quedar libre. */
export async function anularInscripcionExterna(inscripcionId: string): Promise<void> {
  await transaccion(async (tx) => {
    const snap = await leer("inscripciones", inscripcionId, { q: tx, bloquear: true });
    if (!snap || snap.datos.origen !== "externo") return;
    const estado = snap.datos.estado;
    if (estado !== "por_confirmar" && estado !== "pagada") return;
    const salidaSnap = await leer("salidas", snap.datos.salidaId, { q: tx, bloquear: true });
    await actualizar("inscripciones", inscripcionId, { estado: "anulada", cupoReservado: false }, tx);
    if (snap.datos.cupoReservado && salidaSnap) {
      await actualizar("salidas", salidaSnap.id, cambiosCupos(salidaSnap, aInscripcion(snap), -1), tx);
    }
  });
}

/**
 * Registra el resultado de un pago de Flow (según `obtenerEstado`). Es idempotente:
 * Flow puede avisar varias veces el mismo pago, y el retorno del apoderado también lo consulta.
 */
export async function registrarPago(
  inscripcionId: string,
  pago: { flowOrder: number; status: EstadoFlow; monto: number },
): Promise<void> {
  let enviarAvisos = false;

  await transaccion(async (tx) => {
    const snap = await leer("inscripciones", inscripcionId, { q: tx, bloquear: true });
    if (!snap) return;
    const insc = aInscripcion(snap);
    const salidaSnap = await leer("salidas", insc.salidaId, { q: tx, bloquear: true });

    // Un aviso tardío de un intento anterior rechazado no debe pisar los datos del pago que sí se aprobó.
    const avisoViejo =
      insc.estado === "pagada" && pago.status !== ESTADO_FLOW.pagado && pago.status !== ESTADO_FLOW.anulado;
    const cambios: Record<string, unknown> = avisoViejo
      ? {}
      : { "flow.flowOrder": pago.flowOrder, "flow.status": pago.status };

    if (pago.status === ESTADO_FLOW.pagado) {
      if (insc.estado !== "pagada") {
        cambios.estado = "pagada";
        cambios.pagadoEn = Date.now();
        if (pago.monto < insc.total) cambios.montoIncompleto = true;
        if (!insc.cupoReservado) {
          // Pagó después de que venció la reserva: se vuelve a tomar el cupo.
          cambios.cupoReservado = true;
          cambios.sobrecupo = !salidaSnap || hayMenosCupos(aSalida(salidaSnap), insc);
          if (salidaSnap) await actualizar("salidas", salidaSnap.id, cambiosCupos(salidaSnap, insc, 1), tx);
        }
      }
      if (!insc.avisosEnviados) {
        cambios.avisosEnviados = true;
        enviarAvisos = true;
      }
    } else if (pago.status === ESTADO_FLOW.rechazado || pago.status === ESTADO_FLOW.anulado) {
      // Un pago rechazado no anula la reserva: el apoderado puede reintentar hasta que venza.
      if (insc.estado === "pagada" && pago.status === ESTADO_FLOW.anulado) {
        cambios.estado = "anulada";
        if (insc.cupoReservado) {
          cambios.cupoReservado = false;
          if (salidaSnap) await actualizar("salidas", salidaSnap.id, cambiosCupos(salidaSnap, insc, -1), tx);
        }
      } else if (insc.estado === "pendiente") {
        cambios.estado = "pendiente";
      }
    }
    if (Object.keys(cambios).length) await actualizar("inscripciones", inscripcionId, cambios, tx);
  });

  if (enviarAvisos) {
    try {
      const final = await leer("inscripciones", inscripcionId);
      if (!final) throw new Error("No se encontró la inscripción");
      const salida = (await leer("salidas", final.datos.salidaId)) ?? { id: final.datos.salidaId, datos: {} };
      await enviarAvisosInscripcion(aInscripcion(final), aSalida(salida));
    } catch (e) {
      console.error("No se pudieron enviar los avisos", e);
      await actualizar("inscripciones", inscripcionId, { avisosEnviados: false });
    }
  }
}
