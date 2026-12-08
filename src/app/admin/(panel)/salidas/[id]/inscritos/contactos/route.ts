import { haySesion } from "@/lib/auth";
import { inscripcionesDeSalida, obtenerSalida } from "@/lib/data";
import { telefonoInternacional } from "@/lib/format";

/** Escapa texto para una tarjeta vCard. */
const vc = (s: string) => s.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/;/g, "\;").replace(/,/g, "\\,");

/**
 * Contactos de los apoderados inscritos (.vcf). Sally lo abre en su celular, los importa
 * a la agenda y arma la lista de difusión de WhatsApp eligiendo «Club Montaña».
 */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await haySesion())) return new Response("No autorizado", { status: 401 });
  const { id } = await params;
  const [salida, inscripciones] = await Promise.all([obtenerSalida(id), inscripcionesDeSalida(id)]);
  if (!salida) return new Response("No existe", { status: 404 });

  const vistos = new Set<string>();
  const tarjetas: string[] = [];
  for (const i of inscripciones.filter((x) => x.estado === "pagada" || x.estado === "por_confirmar")) {
    const tel = telefonoInternacional(i.apoderado.telefono);
    if (!tel || vistos.has(tel)) continue;
    vistos.add(tel);
    const nombre = `${i.apoderado.nombre} - Club Montaña - ${salida.titulo}`;
    tarjetas.push(
      [
        "BEGIN:VCARD",
        "VERSION:3.0",
        `FN:${vc(nombre)}`,
        `N:${vc(nombre)};;;;`,
        `TEL;TYPE=CELL:${tel}`,
        `EMAIL:${vc(i.apoderado.email)}`,
        "END:VCARD",
      ].join("\r\n"),
    );
  }
  if (!tarjetas.length) return new Response("No hay teléfonos válidos para exportar", { status: 404 });

  return new Response(tarjetas.join("\r\n") + "\r\n", {
    headers: {
      "Content-Type": "text/vcard; charset=utf-8",
      "Content-Disposition": `attachment; filename="contactos-${id}.vcf"`,
      "Cache-Control": "no-store",
    },
  });
}
