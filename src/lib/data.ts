import "server-only";
import { cache } from "react";
import { leer, listar, type Doc } from "./db";
import { hoyChile } from "./format";
import { ultimoDia } from "./salida-utils";
export { cuposLibres, salidaAbierta } from "./salida-utils";
import type { Articulo } from "./blog";
import type { RespuestaEncuesta } from "./encuesta";
import { AJUSTES_POR_DEFECTO } from "./site";
import { completarContenido, type ContenidoSitio } from "./contenido";
import { completarFotos, type FotosSitio } from "./fotos-sitio";
import type { AjustesSitio, Inscripcion, Salida } from "./types";

export function aSalida(d: Doc): Salida {
  const x = d.datos;
  return {
    id: d.id,
    titulo: x.titulo ?? "",
    fecha: x.fecha ?? "",
    fechaFin: x.fechaFin ?? null,
    horaInicio: x.horaInicio ?? "",
    horaFin: x.horaFin ?? "",
    lugar: x.lugar ?? "",
    puntoEncuentro: x.puntoEncuentro ?? "",
    edadMin: x.edadMin ?? 0,
    edadMax: x.edadMax ?? 0,
    precio: x.precio ?? 0,
    cupos: x.cupos ?? 0,
    cuposTomados: x.cuposTomados ?? 0,
    semanas: Array.isArray(x.semanas) ? x.semanas : [],
    precioDia: x.precioDia || null,
    descripcion: x.descripcion ?? "",
    queLlevar: x.queLlevar ?? [],
    fotos: Array.isArray(x.fotos)
      ? x.fotos
      : x.fotoUrl
        ? [{ url: x.fotoUrl, path: x.fotoPath ?? "", alt: "" }]
        : [],
    fotoUrl: x.fotoUrl ?? null,
    fotoPath: x.fotoPath ?? null,
    estado: x.estado ?? "borrador",
    creadoEn: x.creadoEn ?? 0,
    actualizadoEn: x.actualizadoEn ?? 0,
  };
}

export function aInscripcion(d: Doc): Inscripcion {
  return { ...(d.datos as Omit<Inscripcion, "id">), id: d.id };
}

export async function salidasPublicas(): Promise<Salida[]> {
  const docs = await listar("salidas", { estado: ["publicada", "cerrada"] });
  const hoy = hoyChile();
  return docs
    .map(aSalida)
    .filter((s) => ultimoDia(s) >= hoy)
    .sort((a, b) => (a.fecha + a.horaInicio).localeCompare(b.fecha + b.horaInicio));
}

export async function todasLasSalidas(): Promise<Salida[]> {
  return (await listar("salidas")).map(aSalida).sort((a, b) => b.fecha.localeCompare(a.fecha));
}

export const obtenerSalida = cache(async (id: string): Promise<Salida | null> => {
  if (!id || id.includes("/")) return null;
  const d = await leer("salidas", id);
  return d ? aSalida(d) : null;
});

export async function obtenerInscripcion(id: string): Promise<Inscripcion | null> {
  if (!id || id.includes("/")) return null;
  const d = await leer("inscripciones", id);
  return d ? aInscripcion(d) : null;
}

export async function inscripcionesDeSalida(salidaId: string): Promise<Inscripcion[]> {
  return (await listar("inscripciones", { salidaId })).map(aInscripcion).sort((a, b) => a.creadoEn - b.creadoEn);
}

export const obtenerAjustes = cache(async (): Promise<AjustesSitio> => {
  const d = await leer("ajustes", "sitio");
  return { ...AJUSTES_POR_DEFECTO, ...(d?.datos ?? {}) } as AjustesSitio;
});

export const obtenerContenido = cache(async (): Promise<ContenidoSitio> => {
  const d = await leer("ajustes", "contenido");
  return completarContenido(d?.datos);
});

export const obtenerFotosSitio = cache(async (): Promise<FotosSitio> => {
  const d = await leer("ajustes", "fotos");
  return completarFotos(d?.datos as Partial<FotosSitio> | undefined);
});

export async function respuestasEncuesta(): Promise<RespuestaEncuesta[]> {
  const docs = await listar("encuesta_jovenes");
  docs.sort((a, b) => (b.datos.creadoEn ?? 0) - (a.datos.creadoEn ?? 0));
  return docs.map((d) => {
    const x = d.datos;
    return {
      id: d.id,
      nombre: x.nombre ?? "",
      edad: x.edad ?? 0,
      vinoAntes: x.vinoAntes ?? "",
      conAmigos: x.conAmigos ?? "",
      elegidas: x.elegidas ?? {},
      otros: x.otros ?? {},
      noMeGustaria: x.noMeGustaria ?? "",
      nombreGrupo: x.nombreGrupo ?? "",
      comentario: x.comentario ?? "",
      contactoApoderado: x.contactoApoderado ?? "",
      creadoEn: x.creadoEn ?? 0,
    } as RespuestaEncuesta;
  });
}

/* ───────────── Blog ───────────── */

export function aArticulo(d: Doc): Articulo {
  const x = d.datos;
  return {
    id: d.id,
    titulo: x.titulo ?? "",
    resumen: x.resumen ?? "",
    cuerpo: x.cuerpo ?? "",
    portada: x.portada?.url ? { url: x.portada.url, path: x.portada.path ?? "", alt: x.portada.alt ?? "" } : null,
    imagenes: Array.isArray(x.imagenes) ? x.imagenes : [],
    estado: x.estado === "publicado" ? "publicado" : "borrador",
    fecha: x.fecha ?? "",
    creadoEn: x.creadoEn ?? 0,
    actualizadoEn: x.actualizadoEn ?? 0,
  };
}

const masNuevoPrimero = (a: Articulo, b: Articulo) => b.fecha.localeCompare(a.fecha) || b.creadoEn - a.creadoEn;

/** Artículos publicados, del más nuevo al más antiguo. */
export async function articulosPublicados(): Promise<Articulo[]> {
  return (await listar("blog", { estado: "publicado" })).map(aArticulo).sort(masNuevoPrimero);
}

export async function todosLosArticulos(): Promise<Articulo[]> {
  return (await listar("blog")).map(aArticulo).sort(masNuevoPrimero);
}

export const obtenerArticulo = cache(async (id: string): Promise<Articulo | null> => {
  if (!id || id.includes("/")) return null;
  const d = await leer("blog", id);
  return d ? aArticulo(d) : null;
});
