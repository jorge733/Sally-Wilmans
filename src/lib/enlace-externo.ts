import "server-only";
import crypto from "node:crypto";
import { urlSitio } from "./site";

/**
 * Enlace secreto de la ficha de cada salida. Sally lo envía a cada familia después de recibir su pago.
 * No se guarda: sale de firmar el id de la salida con SESSION_SECRET, así que es estable
 * por salida y no se puede adivinar. Si se cambia SESSION_SECRET, todos los enlaces cambian.
 */
export function tokenEnlaceExterno(salidaId: string): string {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("Falta SESSION_SECRET (mínimo 32 caracteres)");
  return crypto.createHmac("sha256", s).update(`inscripcion-externa:${salidaId}`).digest("hex").slice(0, 24);
}

export function tokenExternoValido(salidaId: string, token: string | undefined | null): boolean {
  if (!token) return false;
  const esperado = Buffer.from(tokenEnlaceExterno(salidaId));
  const recibido = Buffer.from(token);
  return esperado.length === recibido.length && crypto.timingSafeEqual(esperado, recibido);
}

/** Dirección completa de la ficha, con su clave. Solo para mostrarla en el panel. */
export function enlaceFicha(salidaId: string): string {
  return `${urlSitio()}/salidas/${salidaId}/inscripcion?k=${tokenEnlaceExterno(salidaId)}`;
}
