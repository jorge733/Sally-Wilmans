"use client";

export function BotonImprimir() {
  return (
    <button onClick={() => window.print()} className="btn btn-secundario text-marca">
      Imprimir comprobante
    </button>
  );
}
