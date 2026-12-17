#!/usr/bin/env node
/**
 * Carga salidas y ajustes en Supabase desde un archivo JSON.
 *
 *   SUPABASE_URL=... SUPABASE_SECRET_KEY=... npm run cargar -- [archivo.json]
 *
 * (o con las variables en .env.local). Cada salida se guarda con su `id`: si ya existe,
 * se reemplaza (incluido el contador de cupos tomados). Los ajustes se mezclan con los guardados.
 */
import { existsSync, readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const url = process.env.SUPABASE_URL;
const clave = process.env.SUPABASE_SECRET_KEY;
if (!url || !clave) {
  console.error("Faltan SUPABASE_URL y SUPABASE_SECRET_KEY (en el entorno o en .env.local).");
  process.exit(1);
}
const archivo = process.argv.slice(2).find((a) => !a.startsWith("--")) ?? "scripts/datos-ejemplo.json";
const supabase = createClient(url, clave, { auth: { persistSession: false } });

const datos = JSON.parse(readFileSync(archivo, "utf8"));
const ahora = Date.now();
const cambios = [];

if (datos.ajustes) {
  const { data } = await supabase.from("ajustes").select("data").eq("id", "sitio").maybeSingle();
  cambios.push({ tabla: "ajustes", id: "sitio", data: { ...(data?.data ?? {}), ...datos.ajustes }, version: null });
}
for (const { id, ...s } of datos.salidas ?? []) {
  if (!id) throw new Error(`Falta el id en la salida "${s.titulo}"`);
  const doc = {
    fechaFin: null,
    fotos: [],
    fotoUrl: null,
    fotoPath: null,
    cuposTomados: 0,
    estado: "publicada",
    ...s,
    creadoEn: s.creadoEn || ahora,
    actualizadoEn: ahora,
  };
  cambios.push({ tabla: "salidas", id, data: doc, version: null });
}

const { error } = await supabase.rpc("guardar_documentos", { cambios });
if (error) {
  console.error("Error de Supabase:", error.message);
  process.exit(1);
}
console.log(`Listo: ${datos.salidas?.length ?? 0} salidas${datos.ajustes ? " y ajustes" : ""}.`);
