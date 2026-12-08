"use client";

import { useState } from "react";

export function BotonCopiarTelefonos({ telefonos }: { telefonos: string[] }) {
  const [copiado, setCopiado] = useState(false);
  const texto = telefonos.join("\n");

  async function copiar() {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2500);
    } catch {
      window.prompt("Copia los teléfonos:", texto);
    }
  }

  return (
    <button type="button" onClick={copiar} className="btn btn-secundario px-4 py-2 text-sm text-marca">
      {copiado ? "¡Copiados!" : `Copiar teléfonos (${telefonos.length})`}
    </button>
  );
}
