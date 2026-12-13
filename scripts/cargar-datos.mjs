#!/usr/bin/env node
/**
 * Carga salidas y ajustes en la base de datos (Supabase) desde un archivo JSON.
 *
 *   npm run cargar -- [archivo.json]        (por defecto scripts/datos-ejemplo.json)
 *
 * Usa DATABASE_URL de .env.local. Cada salida se guarda con su `id`: si ya existe,
 * se reemplaza (incluido el contador de cupos tomados). Los ajustes se combinan con los guardados.
 */
import { readFileSync } from "node:fs";
import postgres from "postgres";

const archivo = process.argv.slice(2).find((a) => !a.startsWith("--")) ?? "scripts/datos-ejemplo.json";
if (!process.env.DATABASE_URL) {
  console.error("Falta DATABASE_URL (en .env.local)");
  process.exit(1);
}

const sql = postgres(process.env.DATABASE_URL, { prepare: false, max: 1 });
const datos = JSON.parse(readFileSync(archivo, "utf8"));
const ahora = Date.now();

await sql.begin(async (tx) => {
  if (datos.ajustes) {
    await tx`
      insert into ajustes as t (id, datos) values ('sitio', ${tx.json(datos.ajustes)})
      on conflict (id) do update set datos = t.datos || excluded.datos`;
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
    await tx`
      insert into salidas (id, datos) values (${id}, ${tx.json(doc)})
      on conflict (id) do update set datos = excluded.datos`;
  }
});
await sql.end();
console.log(`Listo: ${datos.salidas?.length ?? 0} salidas${datos.ajustes ? " y ajustes" : ""}.`);
