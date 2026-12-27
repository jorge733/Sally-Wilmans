import { BotonCopiarEnlace } from "./BotonCopiarEnlace";

/** Enlace secreto de la ficha, para enviarlo a cada familia después de recibir su pago. */
export function EnlaceFicha({ url }: { url: string }) {
  return (
    <section className="mb-8 rounded-2xl border-2 border-bosque/40 bg-white p-6">
      <h2 className="font-semibold">Enlace de la ficha de inscripción</h2>
      <p className="mt-1 text-sm text-gris">
        Envíalo por WhatsApp a cada familia cuando recibas su pago: es la única forma de llegar a la ficha. Al
        llenarla, el cupo queda tomado y tú confirmas el pago en <b>Inscritos</b>. No lo publiques: sirve para
        cualquiera que lo tenga.
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <input
          readOnly
          value={url}
          className="min-w-0 flex-1 rounded-xl border border-linea bg-white px-3 py-2 text-sm"
          aria-label="Enlace de la ficha de inscripción"
        />
        <BotonCopiarEnlace url={url} />
      </div>
    </section>
  );
}
