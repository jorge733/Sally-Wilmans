"use client";

import { useState } from "react";
import { IconoWhatsapp } from "@/components/Iconos";
import { clp, fechaSalida, linkWhatsapp } from "@/lib/format";
import { calcularEleccion, claveEleccion } from "@/lib/salida-utils";
import type { Salida } from "@/lib/types";
import { SelectorSemanas } from "./SelectorSemanas";

/**
 * Antes de pagar: la familia elige los días (o semanas) y cuántos niños van, y le escribe a Sally
 * por WhatsApp con el mensaje listo. Lo elegido queda en el navegador para traerlo a la ficha.
 */
export function ReservaWhatsapp({
  salida,
  maxNinos: maxNinosSalida,
  diasAbiertos,
  whatsapp,
}: {
  salida: Salida;
  maxNinos: number;
  /** Días (YYYY-MM-DD) que todavía reciben inscripciones (salidas por semanas) */
  diasAbiertos: string[];
  whatsapp: string;
}) {
  const [elegidos, setElegidos] = useState<string[]>([]);
  const [ninos, setNinos] = useState(1);
  const [error, setError] = useState("");
  const { conSemanas, conDias, eleccion, total, maxNinos, detalle, fechas } = calcularEleccion(
    salida,
    elegidos,
    ninos,
    maxNinosSalida,
  );

  const cantidad = `${ninos} ${ninos === 1 ? "niño" : "niños"}`;
  const mensaje = conSemanas
    ? `Hola Sally, quiero inscribir a ${cantidad} en "${salida.titulo}" ${conDias ? "estos días" : "estas semanas"}:\n${fechas
        .map((f) => `• ${f}`)
        .join("\n")}\nTotal: ${clp(total)}. ¿Me envías los datos para pagar?`
    : `Hola Sally, quiero inscribir a ${cantidad} en "${salida.titulo}" (${fechaSalida(salida)}).\nTotal: ${clp(total)}. ¿Me envías los datos para pagar?`;

  function escribir(e: React.MouseEvent<HTMLAnchorElement>) {
    if (conSemanas && eleccion.length === 0) {
      e.preventDefault();
      setError(conDias ? "Elige al menos un día del club." : "Elige al menos una semana del club.");
      document.getElementById("semanas")?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    try {
      localStorage.setItem(claveEleccion(salida.id), JSON.stringify({ dias: elegidos, ninos }));
    } catch {
      // Sin acceso al almacenamiento del navegador: en la ficha se elige de nuevo.
    }
  }

  return (
    <div className="mt-6 space-y-6">
      <div className="rounded-2xl bg-marca p-5 text-white">
        <div className="text-xs font-semibold tracking-wider text-marca-claro uppercase">Salida</div>
        <div className="mt-1 font-serif text-xl font-semibold">{salida.titulo}</div>
        <div className="mt-1 text-sm text-marca-claro first-letter:uppercase">
          {fechaSalida(salida)} · {salida.horaInicio} a {salida.horaFin} h
        </div>
      </div>
      <div>
        <h1 className="text-3xl font-semibold text-marca">Inscripción</h1>
        <p className="mt-2 text-gris">
          {conSemanas ? (conDias ? "Elige los días" : "Elige las semanas") : "Elige"} y cuántos niños van, y escríbele a
          Sally por WhatsApp con el mensaje listo. Cuando reciba tu pago, te enviará el enlace para llenar la ficha.
        </p>
      </div>

      <div className="rounded-2xl bg-white p-6">
        <div className="text-lg font-semibold">¿Cuántos niños van?</div>
        <div className="mt-3 flex items-center gap-4">
          <button
            type="button"
            onClick={() => setNinos((n) => Math.max(1, n - 1))}
            disabled={ninos <= 1}
            aria-label="Un niño menos"
            className="flex size-10 items-center justify-center rounded-full border-2 border-linea text-xl font-semibold disabled:opacity-40"
          >
            −
          </button>
          <span className="min-w-8 text-center text-2xl font-bold" aria-live="polite">
            {ninos}
          </span>
          <button
            type="button"
            onClick={() => setNinos((n) => Math.min(maxNinos, n + 1))}
            disabled={ninos >= maxNinos}
            aria-label="Un niño más"
            className="flex size-10 items-center justify-center rounded-full border-2 border-linea text-xl font-semibold disabled:opacity-40"
          >
            +
          </button>
        </div>
      </div>

      {conSemanas && (
        <fieldset id="semanas" className="scroll-mt-24 rounded-2xl bg-white p-6">
          <legend className="float-left mb-1 w-full text-lg font-semibold">
            {conDias ? "¿Qué días vienen?" : "¿Qué semanas vienen?"}
          </legend>
          <p className="clear-both mb-5 text-sm text-gris">
            {conDias ? (
              <>
                Toca cada día que quieras tomar, o «Semana completa». Cada día cuesta {clp(salida.precioDia!)} por niño
                y la semana completa sale más conveniente.
              </>
            ) : (
              "Toca cada semana que quieras tomar. Se inscriben completas y el precio es por niño."
            )}
            {ninos > 1 && (conDias ? " Todos los niños van los mismos días." : " Todos los niños van a las mismas semanas.")}
          </p>
          <SelectorSemanas
            semanas={salida.semanas}
            precioDia={conDias ? salida.precioDia : null}
            abiertos={diasAbiertos}
            elegidos={elegidos}
            cambiar={(dias) => {
              setElegidos(dias);
              setError("");
            }}
            ninos={ninos}
          />
        </fieldset>
      )}

      {error && (
        <p role="alert" className="rounded-xl bg-acento/10 px-4 py-3 text-sm font-medium text-acento">
          {error}
        </p>
      )}

      <div className="sticky bottom-0 -mx-4 flex flex-wrap items-center justify-between gap-4 border-t border-linea bg-white/95 px-4 py-4 backdrop-blur sm:static sm:mx-0 sm:rounded-2xl sm:border-0 sm:px-6">
        <div>
          <div className="text-xs text-gris">{detalle}</div>
          <div className="text-2xl font-bold">{clp(total)}</div>
          <div className="text-xs text-gris">Pagas directo a Sally y ella te envía el enlace de la ficha.</div>
        </div>
        <a
          href={linkWhatsapp(whatsapp, mensaje)}
          onClick={escribir}
          target="_blank"
          rel="noopener"
          className="btn btn-primario"
        >
          <IconoWhatsapp className="size-5" /> Enviar por WhatsApp
        </a>
      </div>
    </div>
  );
}
