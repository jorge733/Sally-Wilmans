"use client";

import { useState } from "react";

/** Copia el enlace secreto para inscribirse sin pagar en el sitio. */
export function BotonCopiarEnlace({ url }: { url: string }) {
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
    <button type="button" onClick={copiar} className="btn btn-secundario px-4 py-2 text-sm text-marca">
      {copiado ? "¡Enlace copiado!" : "Copiar enlace sin pago"}
    </button>
  );
}
