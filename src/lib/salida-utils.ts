import { clp, hoyChile, listaDias, rangoDias, sumarDias } from "./format";
import type { Salida, Semana, SemanaInscrita } from "./types";

/** La familia elige semanas (Club de Verano), y días sueltos si la salida tiene precio por día. */
export function porSemanas(s: Pick<Salida, "semanas">): boolean {
  return s.semanas.length > 0;
}

/** Se pueden elegir días sueltos además de semanas completas. */
export function porDia(s: Pick<Salida, "semanas" | "precioDia">): boolean {
  return porSemanas(s) && (s.precioDia ?? 0) > 0;
}

/** Días de lunes a viernes de la semana (YYYY-MM-DD). */
export function diasSemana(w: Pick<Semana, "inicio" | "fin">): string[] {
  const dias: string[] = [];
  for (let f = w.inicio; f <= w.fin; f = sumarDias(f, 1)) {
    const d = new Date(`${f}T12:00:00Z`).getUTCDay();
    if (d !== 0 && d !== 6) dias.push(f);
  }
  return dias;
}

/** Niños inscritos un día de la semana. */
export function tomadosEn(w: Semana, dia: string): number {
  return w.tomadosDia ? (w.tomadosDia[dia] ?? 0) : w.cuposTomados;
}

export function libresDia(w: Semana, dia: string): number {
  return Math.max(0, w.cupos - tomadosEn(w, dia));
}

/** Cupos para la semana completa: los del día más lleno. */
export function libresSemana(w: Semana): number {
  const dias = diasSemana(w);
  return dias.length ? Math.min(...dias.map((f) => libresDia(w, f))) : 0;
}

/** Un día se puede elegir hasta ese mismo día, si quedan cupos. */
export function diaAbierto(w: Semana, dia: string, hoy = hoyChile()): boolean {
  return dia >= hoy && libresDia(w, dia) > 0;
}

/** La semana completa se puede elegir hasta el día en que parte, si quedan cupos todos los días. */
export function semanaCompletaAbierta(w: Semana, hoy = hoyChile()): boolean {
  return w.inicio >= hoy && libresSemana(w) > 0;
}

/** La semana todavía recibe inscripciones: completa o, si hay precio por día, en alguno de sus días. */
export function semanaAbierta(w: Semana, conDias: boolean, hoy = hoyChile()): boolean {
  if (conDias) return diasSemana(w).some((f) => diaAbierto(w, f, hoy));
  return semanaCompletaAbierta(w, hoy);
}

/** Semanas que todavía no terminan (con días sueltos) o no parten (solo semanas completas). */
export function semanasVigentes(s: Salida, hoy = hoyChile()): Semana[] {
  const conDias = porDia(s);
  return s.semanas.filter((w) => (conDias ? w.fin >= hoy : w.inicio >= hoy));
}

/**
 * Precio por niño de lo elegido en una semana. La semana completa cuesta lo que diga la semana,
 * salvo que por días salga más barato (por ejemplo, una semana corta de 3 días).
 * Unos pocos días cuestan el precio por día, sin pasarse del precio de la semana.
 */
export function precioEleccion(w: Pick<Semana, "inicio" | "fin" | "precio">, dias: number, precioDia: number | null): number {
  if (!precioDia) return dias === diasSemana(w).length ? w.precio : 0;
  return Math.min(w.precio, dias * precioDia);
}

/** Días que cubre una semana inscrita (las antiguas, sin `dias`, son la semana completa). */
export function diasInscritos(w: SemanaInscrita): string[] {
  return w.dias ?? diasSemana(w);
}

/** true si lo inscrito en esa semana es la semana completa. */
export function semanaCompleta(w: SemanaInscrita): boolean {
  return diasInscritos(w).length === diasSemana(w).length;
}

/** "Semana del 4 al 8 de enero" o, si son días sueltos, "4, 5 y 7 de enero". */
export function textoSemanaInscrita(w: SemanaInscrita): string {
  return semanaCompleta(w) ? `Semana del ${rangoDias(w.inicio, w.fin)}` : listaDias(diasInscritos(w));
}

/**
 * Cupos libres. En salidas por semanas: los del día (o la semana) con más espacio
 * (cuántos niños se pueden inscribir como máximo en alguna parte).
 */
export function cuposLibres(s: Salida): number {
  if (porDia(s)) {
    const hoy = hoyChile();
    return Math.max(0, ...semanasVigentes(s).flatMap((w) => diasSemana(w).filter((f) => f >= hoy).map((f) => libresDia(w, f))));
  }
  if (porSemanas(s)) return Math.max(0, ...semanasVigentes(s).map(libresSemana));
  return Math.max(0, s.cupos - s.cuposTomados);
}

/** En la página pública, cuántos cupos quedan se muestra solo desde este número hacia abajo. */
export const MOSTRAR_CUPOS_DESDE = 10;

/** "Quedan 7 cupos", o solo "Cupos disponibles" mientras queden más de MOSTRAR_CUPOS_DESDE. */
export function textoCuposLibres(libres: number, exclamar = false): string {
  if (libres > MOSTRAR_CUPOS_DESDE) return "Cupos disponibles";
  if (libres === 1) return exclamar ? "¡Queda 1 cupo!" : "Queda 1 cupo";
  return exclamar ? `¡Quedan ${libres} cupos!` : `Quedan ${libres} cupos`;
}

/** Último día en que la salida aún puede recibir inscripciones (para listarla en el sitio). */
export function ultimoDia(s: Salida): string {
  if (porDia(s)) return s.semanas.reduce((m, w) => (w.fin > m ? w.fin : m), "");
  if (porSemanas(s)) return s.semanas.reduce((m, w) => (w.inicio > m ? w.inicio : m), "");
  return s.fecha;
}

/** Abierta = publicada, con fecha de hoy en adelante y con cupos. */
export function salidaAbierta(s: Salida): boolean {
  if (s.estado !== "publicada") return false;
  if (porSemanas(s)) return s.semanas.some((w) => semanaAbierta(w, porDia(s)));
  return s.fecha >= hoyChile() && cuposLibres(s) > 0;
}

/** Número estable a partir del id, para elegir la ilustración de cada salida. */
export function varianteDe(id: string): number {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h % 97;
}

/** Máximo de fotos por salida */
export const MAX_FOTOS_SALIDA = 12;

/**
 * Lo que eligió la familia (días de las semanas del club y cantidad de niños): cada semana con sus
 * días, el total, el detalle del precio y cuántos niños caben como máximo en los días elegidos.
 * Lo usan la elección previa al pago y la ficha, para que calculen lo mismo.
 */
export function calcularEleccion(
  salida: Pick<Salida, "semanas" | "precioDia" | "precio">,
  elegidos: string[],
  cantidad: number,
  maxNinosSalida: number,
) {
  const conSemanas = porSemanas(salida);
  const conDias = porDia(salida);
  const eleccion = salida.semanas
    .map((w) => ({ w, dias: diasSemana(w).filter((f) => elegidos.includes(f)) }))
    .filter((x) => x.dias.length > 0);
  const precioNino = conSemanas
    ? eleccion.reduce((t, { w, dias }) => t + precioEleccion(w, dias.length, salida.precioDia), 0)
    : salida.precio;
  const maxNinos = eleccion.length
    ? Math.min(maxNinosSalida, ...eleccion.flatMap(({ w, dias }) => dias.map((f) => libresDia(w, f))))
    : maxNinosSalida;
  const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
  const semanasCompletas = eleccion.filter(({ w, dias }) => dias.length === diasSemana(w).length).length;
  const diasSueltos = eleccion.reduce((t, { w, dias }) => t + (dias.length === diasSemana(w).length ? 0 : dias.length), 0);
  const detalle = conSemanas
    ? eleccion.length === 0
      ? conDias
        ? "Elige al menos un día"
        : "Elige al menos una semana"
      : `${plural(cantidad, "niño", "niños")} × ${[
          semanasCompletas ? plural(semanasCompletas, "semana", "semanas") : "",
          diasSueltos ? plural(diasSueltos, "día", "días") : "",
        ]
          .filter(Boolean)
          .join(" y ")}`
    : `${cantidad} × ${clp(salida.precio)}`;
  /** Una línea por semana: «Semana del 5 al 9 de enero» o los días sueltos. */
  const fechas = eleccion.map(({ w, dias }) => textoSemanaInscrita({ ...w, dias }));
  return { conSemanas, conDias, eleccion, total: precioNino * cantidad, maxNinos, detalle, fechas };
}

/** Clave en el navegador donde queda lo elegido antes de pagar, para traerlo a la ficha. */
export const claveEleccion = (salidaId: string) => `eleccion:${salidaId}`;
