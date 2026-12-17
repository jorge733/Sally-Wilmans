import { AnimacionesScroll } from "@/components/AnimacionesScroll";
import { BotonWhatsapp, Encabezado, Pie } from "@/components/Estructura";
import { obtenerAjustes } from "@/lib/data";

// Lee los ajustes de Firestore en cada visita.
export const dynamic = "force-dynamic";

export default async function LayoutSitio({ children }: { children: React.ReactNode }) {
  const ajustes = await obtenerAjustes();
  return (
    <>
      <Encabezado whatsapp={ajustes.whatsapp} />
      <main>{children}</main>
      <Pie ajustes={ajustes} />
      <BotonWhatsapp numero={ajustes.whatsapp} />
      <AnimacionesScroll />
    </>
  );
}
