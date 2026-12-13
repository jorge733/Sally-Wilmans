import "server-only";
import crypto from "node:crypto";
import postgres from "postgres";

/**
 * Acceso a la base de datos (Postgres de Supabase), con conexión directa desde el servidor.
 *
 * Cada colección es una tabla `(id text, datos jsonb)`: los documentos se guardan igual que
 * en Firestore. Las transacciones bloquean las filas que leen (`bloquear: true` → FOR UPDATE),
 * así dos inscripciones a la vez no pueden tomar el mismo cupo.
 */

export type Coleccion = "salidas" | "inscripciones" | "ajustes" | "blog" | "encuesta_jovenes";

// Los documentos tienen formas distintas; cada `aX()` de data.ts los convierte a su tipo.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Datos = Record<string, any>;

export interface Doc {
  id: string;
  datos: Datos;
}

/** La conexión o una transacción en curso. */
export type Sql = postgres.Sql | postgres.TransactionSql;

const global = globalThis as unknown as { __sql?: postgres.Sql };

/** Conexión compartida (una sola por proceso, también con la recarga en caliente de `next dev`). */
export function sql(): postgres.Sql {
  if (global.__sql) return global.__sql;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Falta DATABASE_URL");
  global.__sql = postgres(url, {
    // El pooler de Supabase en modo transacción (puerto 6543) no admite consultas preparadas.
    prepare: false,
    max: Number(process.env.DATABASE_POOL_MAX ?? 5),
    idle_timeout: 20,
    connect_timeout: 10,
  });
  return global.__sql;
}

/** Corre `fn` en una transacción: si lanza un error, no se guarda nada. */
export async function transaccion<T>(fn: (tx: postgres.TransactionSql) => Promise<T>): Promise<T> {
  return (await sql().begin(fn)) as T;
}

/** Id aleatorio de 20 caracteres, como los de Firestore. */
export function nuevoId(): string {
  const letras = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  return Array.from(crypto.randomBytes(20), (b) => letras[b % letras.length]).join("");
}

export async function leer(col: Coleccion, id: string, op: { q?: Sql; bloquear?: boolean } = {}): Promise<Doc | null> {
  const q = op.q ?? sql();
  const [doc] = await q<Doc[]>`
    select id, datos from ${q(col)} where id = ${id} ${op.bloquear ? q`for update` : q``}`;
  return doc ?? null;
}

/** Filtro por igualdad en campos de primer nivel; un arreglo es "cualquiera de estos valores". */
type Filtro = Record<string, string | string[]>;

function donde(q: Sql, filtro: Filtro) {
  const conds = Object.entries(filtro).map(
    ([campo, v]) => q`datos->>${campo} = any(${Array.isArray(v) ? v : [v]}::text[])`,
  );
  return conds.length ? conds.reduce((a, c) => q`${a} and ${c}`) : q`true`;
}

export async function listar(col: Coleccion, filtro: Filtro = {}, q: Sql = sql()): Promise<Doc[]> {
  return q<Doc[]>`select id, datos from ${q(col)} where ${donde(q, filtro)}`;
}

export async function existe(col: Coleccion, filtro: Filtro, q: Sql = sql()): Promise<boolean> {
  const filas = await q`select 1 from ${q(col)} where ${donde(q, filtro)} limit 1`;
  return filas.length > 0;
}

/** Crea un documento nuevo (con id aleatorio si no se indica) y devuelve su id. */
export async function crear(col: Coleccion, datos: Datos, op: { id?: string; q?: Sql } = {}): Promise<string> {
  const q = op.q ?? sql();
  const id = op.id ?? nuevoId();
  await q`insert into ${q(col)} (id, datos) values (${id}, ${q.json(datos)})`;
  return id;
}

/** Guarda el documento completo (lo crea o lo reemplaza), como `set()` de Firestore. */
export async function guardar(col: Coleccion, id: string, datos: Datos, q: Sql = sql()): Promise<void> {
  await q`
    insert into ${q(col)} (id, datos) values (${id}, ${q.json(datos)})
    on conflict (id) do update set datos = excluded.datos`;
}

/** Combina los campos de primer nivel con los guardados (o crea el documento), como `set(…, { merge: true })`. */
export async function fusionar(col: Coleccion, id: string, datos: Datos, q: Sql = sql()): Promise<void> {
  await q`
    insert into ${q(col)} as t (id, datos) values (${id}, ${q.json(datos)})
    on conflict (id) do update set datos = t.datos || excluded.datos`;
}

/** Aplica cambios a un documento con `update()` de Firestore: las claves con punto ("flow.status") van anidadas. */
export function aplicarCambios(datos: Datos, cambios: Datos): Datos {
  const nuevo: Datos = structuredClone(datos);
  for (const [clave, valor] of Object.entries(cambios)) {
    if (valor === undefined) continue;
    const partes = clave.split(".");
    let nodo = nuevo;
    for (const p of partes.slice(0, -1)) {
      if (typeof nodo[p] !== "object" || nodo[p] === null || Array.isArray(nodo[p])) nodo[p] = {};
      nodo = nodo[p];
    }
    nodo[partes[partes.length - 1]] = valor;
  }
  return nuevo;
}

/**
 * Cambia algunos campos de un documento que ya existe (si no existe, lanza un error, como Firestore).
 * Fuera de una transacción abre la suya, para no pisar cambios hechos al mismo tiempo.
 */
export async function actualizar(col: Coleccion, id: string, cambios: Datos, q?: Sql): Promise<void> {
  if (!q) return transaccion((tx) => actualizar(col, id, cambios, tx));
  const doc = await leer(col, id, { q, bloquear: true });
  if (!doc) throw new Error(`No existe ${col}/${id}`);
  await q`update ${q(col)} set datos = ${q.json(aplicarCambios(doc.datos, cambios))} where id = ${id}`;
}

export async function borrar(col: Coleccion, id: string, q: Sql = sql()): Promise<void> {
  await q`delete from ${q(col)} where id = ${id}`;
}
