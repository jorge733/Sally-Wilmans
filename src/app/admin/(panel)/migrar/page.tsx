import type { Metadata } from "next";
import { estadoMigracion } from "@/lib/migracion-firebase";
import { accionCopiarDatos, accionCopiarFotos } from "./acciones";

export const metadata: Metadata = { title: "Copiar desde Firebase" };

/** Copia única de los datos y fotos de Firebase a Supabase. */
export default async function PaginaMigrar({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { ok, error } = await searchParams;
  let estado: Awaited<ReturnType<typeof estadoMigracion>> | null = null;
  let errorEstado = "";
  try {
    estado = await estadoMigracion();
  } catch (e) {
    errorEstado = e instanceof Error ? e.message : String(e);
  }

  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="font-serif text-3xl">Copiar desde Firebase</h1>
      <p>
        Pasa los datos y fotos del sitio antiguo (Firebase) a Supabase. Se hace una vez. Si se repite el paso 1, los
        documentos de Supabase se reemplazan por los de Firebase.
      </p>

      {ok && <p className="rounded-xl bg-green-50 p-4 text-green-900">{ok}</p>}
      {error && <p className="rounded-xl bg-red-50 p-4 text-red-900">{error}</p>}

      <section className="rounded-2xl border border-linea bg-white p-5">
        <h2 className="text-lg font-semibold">En Supabase ahora</h2>
        {estado ? (
          <ul className="mt-2 text-sm">
            {Object.entries(estado.documentos).map(([c, n]) => (
              <li key={c}>
                {c}: {n}
              </li>
            ))}
            <li className="mt-2 font-semibold">Fotos que todavía están en Firebase: {estado.fotosEnFirebase}</li>
          </ul>
        ) : (
          <p className="mt-2 text-sm text-red-900">No se pudo leer Supabase: {errorEstado}</p>
        )}
      </section>

      <form action={accionCopiarDatos} className="rounded-2xl border border-linea bg-white p-5">
        <h2 className="text-lg font-semibold">1. Copiar datos</h2>
        <p className="mt-1 text-sm">Salidas, inscripciones, blog, encuesta, textos y ajustes.</p>
        <button className="mt-3 rounded-full bg-marca px-5 py-2 font-semibold text-white">Copiar datos</button>
      </form>

      <form action={accionCopiarFotos} className="rounded-2xl border border-linea bg-white p-5">
        <h2 className="text-lg font-semibold">2. Copiar fotos</h2>
        <p className="mt-1 text-sm">Copia de a 15 fotos. Púlsalo hasta que diga «Faltan: 0».</p>
        <button className="mt-3 rounded-full bg-marca px-5 py-2 font-semibold text-white">Copiar fotos</button>
      </form>
    </div>
  );
}
