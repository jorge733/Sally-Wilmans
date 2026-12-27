import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { obtenerAjustes, obtenerSalida } from "@/lib/data";
import { liberarReservasVencidas } from "@/lib/inscripciones";
import { tokenExternoValido } from "@/lib/enlace-externo";
import { hoyChile, mensajeReserva, linkWhatsapp } from "@/lib/format";
import { cuposLibres, diaAbierto, diasSemana, porDia, salidaAbierta, semanaCompletaAbierta } from "@/lib/salida-utils";
import type { Salida } from "@/lib/types";
import { IconoWhatsapp } from "@/components/Iconos";
import { FormularioInscripcion } from "./FormularioInscripcion";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ k?: string | string[] }> };

export const metadata: Metadata = { title: "Inscripción", robots: { index: false } };

/** Siempre al día: los cupos se revisan en cada visita. */
export const dynamic = "force-dynamic";

/** Días que todavía se pueden elegir: uno por uno con precio por día, o los de cada semana completa abierta. */
function diasAbiertos(salida: Salida): string[] {
  const hoy = hoyChile();
  const conDias = porDia(salida);
  return salida.semanas.flatMap((w) =>
    conDias
      ? diasSemana(w).filter((f) => diaAbierto(w, f, hoy))
      : semanaCompletaAbierta(w, hoy)
        ? diasSemana(w)
        : [],
  );
}

export default async function PaginaInscripcion({ params, searchParams }: Props) {
  const [{ id }, { k }] = await Promise.all([params, searchParams]);
  const token = typeof k === "string" && tokenExternoValido(id, k) ? k : null;
  // Así un cupo de una reserva que venció sin pagar vuelve a aparecer libre.
  await liberarReservasVencidas(id).catch((e) => console.error("No se pudieron liberar reservas vencidas", e));
  const [salida, ajustes] = await Promise.all([obtenerSalida(id), obtenerAjustes()]);
  if (!salida || salida.estado === "borrador") notFound();

  return (
    <div className="bg-crema pt-[calc(var(--alto-encabezado)+2.5rem)] pb-10 sm:pt-[calc(var(--alto-encabezado)+3.5rem)] sm:pb-14">
      <div className="mx-auto max-w-3xl px-4 sm:px-6">
        <Link href={`/salidas/${salida.id}`} className="text-sm font-medium text-gris hover:text-tinta">
          ← Volver a la salida
        </Link>
        {salidaAbierta(salida) && token ? (
          <FormularioInscripcion
            salida={salida}
            maxNinos={Math.min(cuposLibres(salida), 5)}
            diasAbiertos={diasAbiertos(salida)}
            textoAutorizacion={ajustes.textoAutorizacion}
            token={token}
          />
        ) : salidaAbierta(salida) ? (
          <div className="mt-6 rounded-2xl bg-white p-8 text-center">
            <h1 className="text-2xl font-semibold text-marca">Primero coordina el pago con Sally</h1>
            <p className="mt-3 text-gris">
              Cuando reciba tu pago, te enviará por WhatsApp el enlace para llenar la ficha de inscripción. Si ya
              tienes un enlace y ves este mensaje, pídele que te lo envíe de nuevo.
            </p>
            <a
              href={linkWhatsapp(ajustes.whatsapp, mensajeReserva(salida))}
              target="_blank"
              rel="noopener"
              className="btn btn-primario mt-6"
            >
              <IconoWhatsapp className="size-5" /> Escribir por WhatsApp
            </a>
          </div>
        ) : (
          <div className="mt-6 rounded-2xl bg-white p-8 text-center">
            <h1 className="text-2xl font-semibold text-marca">Esta salida ya está completa</h1>
            <Link href="/#salidas" className="btn btn-primario mt-6">
              Ver otras salidas
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
