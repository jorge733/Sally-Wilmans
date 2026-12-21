import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { IconoCheck, IconoMochila } from "@/components/Iconos";
import { IconoWhatsapp } from "@/components/Iconos";
import { obtenerAjustes, obtenerInscripcion, obtenerSalida } from "@/lib/data";
import { clp, fechaHora, fechaSalida, edadNino, linkWhatsapp, nombreNino } from "@/lib/format";
import { textoSemanaInscrita } from "@/lib/salida-utils";
import { BotonImprimir } from "./Clientes";

type Props = { params: Promise<{ id: string }> };

export const metadata: Metadata = { title: "Tu inscripción", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function PaginaEstadoInscripcion({ params }: Props) {
  const insc = await obtenerInscripcion((await params).id);
  if (!insc) notFound();
  const [salida, ajustes] = await Promise.all([obtenerSalida(insc.salidaId), obtenerAjustes()]);

  const mensajePago = `Hola Sally, envié la ficha de inscripción para "${insc.salidaTitulo}": ${insc.ninos
    .map(nombreNino)
    .join(", ")}. Total: ${clp(insc.total)} (N.º de inscripción ${insc.id}). ¿Cómo hago el pago?`;

  const resumen = (
    <div className="rounded-2xl bg-marca p-5 text-white">
      <div className="text-xs font-semibold tracking-wider text-marca-claro uppercase">Salida</div>
      <div className="mt-1 font-serif text-xl font-semibold">{insc.salidaTitulo}</div>
      {salida && (
        <div className="mt-1 text-sm text-marca-claro first-letter:uppercase">
          {fechaSalida(salida)} · {salida.horaInicio} a {salida.horaFin} h
        </div>
      )}
      {insc.semanas?.length ? (
        <div className="mt-3 border-t border-white/20 pt-3 text-sm">
          <span className="text-marca-claro">Fechas:</span> {insc.semanas.map(textoSemanaInscrita).join(" · ")}
        </div>
      ) : null}
    </div>
  );

  let contenido: React.ReactNode;

  if (insc.estado === "por_confirmar") {
    contenido = (
      <>
        <div className="rounded-2xl bg-white p-8 text-center">
          <div className="mx-auto flex size-14 items-center justify-center rounded-full bg-bosque text-white">
            <IconoCheck className="size-8" />
          </div>
          <h1 className="mt-4 text-3xl font-semibold text-marca">¡Ficha recibida!</h1>
          <p className="mt-2 text-gris">
            Tu cupo quedó guardado. Enviamos un resumen a <b className="text-tinta">{insc.apoderado.email}</b>.
          </p>
          <div className="mt-6 rounded-xl bg-crema p-5">
            <div className="text-sm text-gris">Total a pagar</div>
            <div className="text-2xl font-bold">{clp(insc.total)}</div>
            <p className="mt-2 text-sm text-gris">
              El pago se coordina directo con Sally por WhatsApp. Escríbele para recibir los datos de pago; ella
              confirma tu inscripción cuando lo reciba.
            </p>
            {ajustes.whatsapp && (
              <a
                href={linkWhatsapp(ajustes.whatsapp, mensajePago)}
                target="_blank"
                rel="noopener"
                className="btn btn-primario mt-4"
              >
                <IconoWhatsapp className="size-5" /> Coordinar el pago por WhatsApp
              </a>
            )}
          </div>
        </div>
        {resumen}
        <div className="rounded-2xl bg-white p-6 text-sm">
          <h2 className="text-xl font-semibold text-marca">Inscritos</h2>
          <div className="mt-3 font-semibold">
            {insc.ninos.map((n, i) => (
              <div key={i}>
                {nombreNino(n)} ({edadNino(n)})
              </div>
            ))}
          </div>
          {salida?.puntoEncuentro && (
            <p className="mt-4">
              <span className="text-gris">Punto de encuentro:</span> <b>{salida.puntoEncuentro}</b>
            </p>
          )}
        </div>
      </>
    );
  } else if (insc.estado === "pagada") {
    contenido = (
      <>
        <div className="rounded-2xl bg-white p-8 text-center">
          <div className="mx-auto flex size-14 items-center justify-center rounded-full bg-bosque text-white">
            <IconoCheck className="size-8" />
          </div>
          <h1 className="mt-4 text-3xl font-semibold text-marca">¡Inscripción confirmada!</h1>
          <p className="mt-2 text-gris">
            Enviamos el comprobante a <b className="text-tinta">{insc.apoderado.email}</b>. Sally también recibió el
            aviso.
          </p>
        </div>
        {resumen}
        <div className="rounded-2xl bg-white p-6">
          <h2 className="text-xl font-semibold text-marca">Comprobante</h2>
          <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-gris">Inscritos</dt>
              <dd className="font-semibold">
                {insc.ninos.map((n, i) => (
                  <div key={i}>
                    {nombreNino(n)} ({edadNino(n)})
                  </div>
                ))}
              </dd>
            </div>
            <div>
              <dt className="text-gris">Total pagado</dt>
              <dd className="font-semibold">{clp(insc.total)}</dd>
            </div>
            {insc.pagadoEn && (
              <div>
                <dt className="text-gris">Fecha de pago</dt>
                <dd className="font-semibold">{fechaHora(insc.pagadoEn)}</dd>
              </div>
            )}
            {salida?.puntoEncuentro && (
              <div className="sm:col-span-2">
                <dt className="text-gris">Punto de encuentro</dt>
                <dd className="font-semibold">{salida.puntoEncuentro}</dd>
              </div>
            )}
          </dl>
          {salida && salida.queLlevar.length > 0 && (
            <>
              <h3 className="mt-6 flex items-center gap-2 font-semibold">
                <IconoMochila className="size-5 text-acento" /> Qué deben llevar
              </h3>
              <ul className="mt-3 grid gap-1.5 text-sm sm:grid-cols-2">
                {salida.queLlevar.map((x) => (
                  <li key={x} className="flex gap-2">
                    <IconoCheck className="size-4 shrink-0 text-bosque" /> {x}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        <div className="no-print flex flex-wrap justify-center gap-3">
          <BotonImprimir />
          <Link href="/#salidas" className="btn btn-primario">
            Ver más salidas
          </Link>
        </div>
      </>
    );
  } else if (insc.estado === "anulada") {
    contenido = (
      <Aviso titulo="Esta inscripción fue anulada">
        El cupo quedó libre. Si crees que es un error, escríbenos.
      </Aviso>
    );
  } else {
    contenido = (
      <Aviso titulo="Esta inscripción no está vigente">
        El cupo se liberó. Si ya pagaste, escríbenos y lo revisamos.
        <div className="mt-6">
          <Link href={`/salidas/${insc.salidaId}/inscripcion`} className="btn btn-primario">
            Inscribir de nuevo
          </Link>
        </div>
      </Aviso>
    );
  }

  return (
    <div className="bg-crema pt-[calc(var(--alto-encabezado)+2.5rem)] pb-10 sm:pt-[calc(var(--alto-encabezado)+3.5rem)] sm:pb-14">
      <div className="mx-auto max-w-3xl space-y-6 px-4 sm:px-6">
        {contenido}
        {insc.estado !== "pagada" && insc.estado !== "por_confirmar" && resumen}
      </div>
    </div>
  );
}

function Aviso({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-white p-8 text-center">
      <h1 className="text-2xl font-semibold text-marca">{titulo}</h1>
      <div className="mt-3 text-gris">{children}</div>
    </div>
  );
}
