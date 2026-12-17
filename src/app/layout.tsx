import type { Metadata } from "next";
import { Amatic_SC, Fraunces, Inter } from "next/font/google";
import { OG_BASE, SITIO, urlSitio } from "@/lib/site";

import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const fraunces = Fraunces({ variable: "--font-fraunces", subsets: ["latin"], weight: ["500", "600"] });
const amatic = Amatic_SC({ variable: "--font-amatic", subsets: ["latin"], weight: ["700"] });

// Todo el sitio se genera en cada visita (lee Firestore y SITE_URL al momento).
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return {
    metadataBase: new URL(urlSitio()),
    // Corto (menos de 60 caracteres) y con lo que buscan las familias, para que Google no lo corte.
    title: { default: `${SITIO.nombre} · ${SITIO.tituloBuscador}`, template: `%s · ${SITIO.nombre}` },
    description: SITIO.descripcion,
    applicationName: SITIO.nombre,
    keywords: ["salidas al cerro", "niños", "senderismo", "naturaleza", "Waldorf", "Santiago", "club de verano"],
    authors: [{ name: SITIO.responsable }],
    category: "Actividades para niños",
    formatDetection: { telephone: false, email: false, address: false },
    // Código de Google Search Console (Configuración > Verificación de propiedad > Etiqueta HTML).
    ...(process.env.GOOGLE_SITE_VERIFICATION
      ? { verification: { google: process.env.GOOGLE_SITE_VERIFICATION } }
      : {}),
    openGraph: OG_BASE,
    twitter: {
      card: "summary_large_image",
      title: `${SITIO.nombre} · ${SITIO.bajada}`,
      description: SITIO.descripcion,
    },
  };
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="es-CL"
      className={`${inter.variable} ${fraunces.variable} ${amatic.variable}`}
      suppressHydrationWarning
    >
      <head>
        {/* Marca que hay JS antes de pintar, para ocultar lo que se revela al hacer scroll sin parpadeo. */}
        <script dangerouslySetInnerHTML={{ __html: "document.documentElement.classList.add('js')" }} />
      </head>
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
