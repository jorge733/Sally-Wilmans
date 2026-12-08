"use client";

import { useState } from "react";

/** Enlace secreto para que quien paga por fuera del sitio llene igual la ficha. */
export function EnlaceSinPago({ url }: { url: string }) {
  const [copiado, setCopiado] = useState(false);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(url);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2500);
    } catch {
      window.prompt("Copia el enlace:", url);
    }
  }

  return (
    <section className="mb-8 rounded-2xl border-2 border-bosque/40 bg-white p-6">
      <h2 className="font-semibold">Inscripción sin pago en el sitio</h2>
      <p className="mt-1 text-sm text-gris">
        Para quienes pagan por fuera (transferencia, efectivo). Con este enlace llenan la misma ficha, el cupo queda
        guardado y tú confirmas el pago en <b>Inscritos</b>. No lo publiques: envíaselo solo a quien corresponda.
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <input
          readOnly
          value={url}
          onFocus={(e) => e.currentTarget.select()}
          className="min-w-0 flex-1 rounded-xl border border-linea bg-white px-3 py-2 text-sm"
          aria-label="Enlace de inscripción sin pago"
        />
        <button type="button" onClick={copiar} className="btn btn-secundario px-4 py-2 text-sm text-marca">
          {copiado ? "¡Copiado!" : "Copiar enlace"}
        </button>
      </div>
    </section>
  );
}
