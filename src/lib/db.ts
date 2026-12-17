import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Base de datos en Supabase (Postgres), con una API parecida a la de Firestore, que era
 * la que usaba el sitio antes: `db.collection("salidas").doc(id).get()`, `where`, `runTransaction`…
 *
 * Cada colección es una tabla `(id, data jsonb, version)` (ver supabase/esquema.sql).
 * Los cambios se guardan con la función `guardar_documentos`, que revisa que nadie haya
 * cambiado el documento entre que se leyó y se guardó; si pasó, se vuelve a intentar.
 */

type Datos = Record<string, unknown>;
/** Lo que devuelve `data()`: campos sueltos, como en Firestore. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type DatosDocumento = Record<string, any>;

const TABLAS: Record<string, string> = {
  salidas: "salidas",
  inscripciones: "inscripciones",
  blog: "blog",
  ajustes: "ajustes",
  galeria: "galeria",
  encuestaJovenes: "encuesta_jovenes",
};

let cliente: SupabaseClient | null = null;

/** Cliente de Supabase con la clave secreta (solo en el servidor). */
export function supabase(): SupabaseClient {
  if (cliente) return cliente;
  const url = process.env.SUPABASE_URL;
  const clave = process.env.SUPABASE_SECRET_KEY;
  if (!url || !clave) throw new Error("Faltan SUPABASE_URL o SUPABASE_SECRET_KEY");
  cliente = createClient(url, clave, { auth: { persistSession: false, autoRefreshToken: false } });
  return cliente;
}

function tablaDe(coleccion: string): string {
  const t = TABLAS[coleccion];
  if (!t) throw new Error(`Colección desconocida: ${coleccion}`);
  return t;
}

/** Id al azar de 20 letras y números, como los de Firestore. */
function nuevoId(): string {
  const letras = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const azar = crypto.getRandomValues(new Uint8Array(20));
  return Array.from(azar, (b) => letras[b % letras.length]).join("");
}

const copiar = <T>(x: T): T => (x === undefined ? x : JSON.parse(JSON.stringify(x)));
const esObjeto = (x: unknown): x is Datos => typeof x === "object" && x !== null && !Array.isArray(x);

/** Aplica cambios con rutas "a.b" (como `update` de Firestore). */
function aplicarCambios(data: Datos, cambios: Datos): Datos {
  const r = copiar(data);
  for (const [ruta, valor] of Object.entries(cambios)) {
    const partes = ruta.split(".");
    let o = r;
    for (const p of partes.slice(0, -1)) {
      if (!esObjeto(o[p])) o[p] = {};
      o = o[p] as Datos;
    }
    if (valor === undefined) delete o[partes.at(-1)!];
    else o[partes.at(-1)!] = copiar(valor);
  }
  return r;
}

/** Mezcla profunda (como `set(..., { merge: true })` de Firestore). */
function mezclar(base: Datos, extra: Datos): Datos {
  const r = copiar(base);
  for (const [k, v] of Object.entries(extra)) {
    if (v === undefined) continue;
    r[k] = esObjeto(v) && esObjeto(r[k]) ? mezclar(r[k] as Datos, v) : copiar(v);
  }
  return r;
}

export class Documento<T = DatosDocumento> {
  constructor(
    readonly id: string,
    readonly ref: Referencia,
    private readonly datos: T | undefined,
    /** 0 si no existe */
    readonly version: number,
  ) {}
  get exists(): boolean {
    return this.datos !== undefined;
  }
  data(): T | undefined {
    return copiar(this.datos);
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  get(campo: string): any {
    let o: unknown = this.datos;
    for (const p of campo.split(".")) o = esObjeto(o) ? o[p] : undefined;
    return o;
  }
}

export type Snap = Documento<DatosDocumento>;
/** Documento de una consulta: siempre existe. */
export class SnapConsulta extends Documento<DatosDocumento> {
  override data(): DatosDocumento {
    return super.data()!;
  }
}

type Cambio = { tabla: string; id: string; data: Datos | null; version: number | null };

class ErrorConflicto extends Error {}

async function guardar(cambios: Cambio[]): Promise<void> {
  if (!cambios.length) return;
  const { error } = await supabase().rpc("guardar_documentos", { cambios });
  if (error) {
    if (error.code === "P0409" || /conflicto/.test(error.message)) throw new ErrorConflicto("conflicto");
    throw new Error(`Supabase: ${error.message}`);
  }
}

/** Repite una lectura-modificación-escritura si otro cambio se cruzó. */
async function conReintentos<R>(fn: () => Promise<R>): Promise<R> {
  for (let intento = 1; ; intento++) {
    try {
      return await fn();
    } catch (e) {
      if (!(e instanceof ErrorConflicto) || intento >= 6) throw e;
      await new Promise((r) => setTimeout(r, 20 * intento + Math.random() * 30));
    }
  }
}

export class Referencia {
  constructor(
    readonly tabla: string,
    readonly id: string,
  ) {}

  async get(): Promise<Snap> {
    const { data, error } = await supabase().from(this.tabla).select("data, version").eq("id", this.id).maybeSingle();
    if (error) throw new Error(`Supabase: ${error.message}`);
    return new Documento(this.id, this, data ? (data.data as Datos) : undefined, data ? Number(data.version) : 0);
  }

  /** Reemplaza el documento (o lo mezcla con el actual si `merge`). */
  async set(data: object, opciones?: { merge?: boolean }): Promise<void> {
    if (!opciones?.merge) return guardar([{ tabla: this.tabla, id: this.id, data: copiar(data as Datos), version: null }]);
    await conReintentos(async () => {
      const actual = await this.get();
      await guardar([{ tabla: this.tabla, id: this.id, data: mezclar(actual.data() ?? {}, data as Datos), version: actual.version }]);
    });
  }

  /** Cambia algunos campos (acepta rutas "a.b"). Falla si el documento no existe. */
  async update(cambios: Datos): Promise<void> {
    await conReintentos(async () => {
      const actual = await this.get();
      if (!actual.exists) throw new Error(`No existe ${this.tabla}/${this.id}`);
      await guardar([{ tabla: this.tabla, id: this.id, data: aplicarCambios(actual.data()!, cambios), version: actual.version }]);
    });
  }

  async delete(): Promise<void> {
    await guardar([{ tabla: this.tabla, id: this.id, data: null, version: null }]);
  }
}

type Filtro = { campo: string; op: "==" | "in"; valor: unknown };

class Consulta {
  constructor(
    protected readonly tabla: string,
    private readonly filtros: Filtro[] = [],
    private readonly orden: { campo: string; desc: boolean } | null = null,
    private readonly maximo: number | null = null,
  ) {}

  where(campo: string, op: "==" | "in", valor: unknown): Consulta {
    return new Consulta(this.tabla, [...this.filtros, { campo, op, valor }], this.orden, this.maximo);
  }
  orderBy(campo: string, dir: "asc" | "desc" = "asc"): Consulta {
    return new Consulta(this.tabla, this.filtros, { campo, desc: dir === "desc" }, this.maximo);
  }
  limit(n: number): Consulta {
    return new Consulta(this.tabla, this.filtros, this.orden, n);
  }

  async get(): Promise<{ docs: SnapConsulta[]; empty: boolean; size: number }> {
    const filas: { id: string; data: Datos; version: number }[] = [];
    const POR_PAGINA = 1000;
    for (let desde = 0; ; desde += POR_PAGINA) {
      let q = supabase().from(this.tabla).select("id, data, version");
      for (const f of this.filtros) {
        const columna = `data->>${f.campo}`;
        q = f.op === "in" ? q.in(columna, (f.valor as unknown[]).map(String)) : q.eq(columna, String(f.valor));
      }
      q = this.orden ? q.order(`data->${this.orden.campo}`, { ascending: !this.orden.desc }) : q.order("id");
      const hasta = this.maximo === null ? desde + POR_PAGINA - 1 : Math.min(desde + POR_PAGINA, this.maximo) - 1;
      const { data, error } = await q.range(desde, hasta);
      if (error) throw new Error(`Supabase: ${error.message}`);
      filas.push(...(data as typeof filas));
      if (data.length < hasta - desde + 1 || (this.maximo !== null && filas.length >= this.maximo)) break;
    }
    const docs = filas.map(
      (f) => new SnapConsulta(f.id, new Referencia(this.tabla, f.id), f.data, Number(f.version)),
    );
    return { docs, empty: docs.length === 0, size: docs.length };
  }
}

class Coleccion extends Consulta {
  doc(id?: string): Referencia {
    return new Referencia(this.tabla, id ?? nuevoId());
  }
  async add(data: object): Promise<Referencia> {
    const ref = this.doc();
    await guardar([{ tabla: this.tabla, id: ref.id, data: copiar(data as Datos), version: 0 }]);
    return ref;
  }
}

/** Lecturas y cambios que se guardan juntos, todo o nada (como una transacción de Firestore). */
export class Transaccion {
  private leidos = new Map<string, Snap>();
  private pendientes = new Map<string, Cambio>();

  private clave(ref: Referencia) {
    return `${ref.tabla}/${ref.id}`;
  }

  async get(ref: Referencia): Promise<Snap> {
    const k = this.clave(ref);
    if (!this.leidos.has(k)) this.leidos.set(k, await ref.get());
    return this.leidos.get(k)!;
  }

  private versionLeida(ref: Referencia): number | null {
    return this.leidos.get(this.clave(ref))?.version ?? null;
  }

  set(ref: Referencia, data: object): this {
    this.pendientes.set(this.clave(ref), {
      tabla: ref.tabla,
      id: ref.id,
      data: copiar(data as Datos),
      version: this.versionLeida(ref),
    });
    return this;
  }

  update(ref: Referencia, cambios: Datos): this {
    const k = this.clave(ref);
    const base = this.pendientes.get(k)?.data ?? this.leidos.get(k)?.data();
    if (!base) throw new Error(`Para cambiar ${k} en una transacción, primero hay que leerlo`);
    this.pendientes.set(k, { tabla: ref.tabla, id: ref.id, data: aplicarCambios(base, cambios), version: this.versionLeida(ref) });
    return this;
  }

  delete(ref: Referencia): this {
    this.pendientes.set(this.clave(ref), { tabla: ref.tabla, id: ref.id, data: null, version: this.versionLeida(ref) });
    return this;
  }

  async confirmar(): Promise<void> {
    await guardar([...this.pendientes.values()]);
  }
}

export const db = {
  collection(nombre: string): Coleccion {
    return new Coleccion(tablaDe(nombre));
  },
  /** Ejecuta `fn` y guarda sus cambios juntos; si otro cambio se cruzó, la repite (hasta 6 veces). */
  runTransaction<R>(fn: (tx: Transaccion) => Promise<R>): Promise<R> {
    return conReintentos(async () => {
      const tx = new Transaccion();
      const r = await fn(tx);
      await tx.confirmar();
      return r;
    });
  },
};
