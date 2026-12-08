"use client";

import { useState, useTransition } from "react";
import { anularInscripcion, confirmarPago } from "./acciones";

/** Confirmar o anular una inscripción sin pago en el sitio. */
export function AccionesPago({ id, salidaId, confirmada }: { id: string; salidaId: string; confirmada: boolean }) {
  const [pendiente, iniciar] = useTransition();
  const [error, setError] = useState("");

  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {!confirmada && (
        <button
          type="button"
          disabled={pendiente}
          onClick={() =>
            iniciar(async () => {
              const r = await confirmarPago(id, salidaId);
              if (r?.error) setError(r.error);
            })
          }
          className="btn btn-primario px-3 py-1 text-xs"
        >
          Confirmar pago
        </button>
      )}
      <button
        type="button"
        disabled={pendiente}
        onClick={() => {
          if (!confirm("¿Anular esta inscripción? El cupo quedará libre.")) return;
          iniciar(async () => {
            const r = await anularInscripcion(id, salidaId);
            if (r?.error) setError(r.error);
          });
        }}
        className="btn px-3 py-1 text-xs text-acento hover:bg-acento/10"
      >
        Anular
      </button>
      {error && <span className="text-xs font-medium text-acento">{error}</span>}
    </div>
  );
}
