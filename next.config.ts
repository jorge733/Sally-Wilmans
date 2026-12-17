import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Permite correr un segundo servidor de desarrollo sin pisar la carpeta .next del primero.
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
  // Las fotos de las salidas se suben por server actions (el navegador las achica antes, de a una).
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  webpack(config, { isServer, dev }) {
    // Los archivos JS del navegador no llevan paréntesis en el nombre (los grupos como "(sitio)"):
    // Chrome los pide como %28sitio%29, Cloudflare los redirige a (sitio) y queda en bucle.
    if (!isServer && !dev) {
      for (const clave of ["filename", "chunkFilename"] as const) {
        const original = config.output[clave];
        config.output[clave] = (datos: { chunk?: { name?: string | null } }, info: unknown) => {
          const plantilla: string = typeof original === "function" ? original(datos, info) : original;
          const nombre = datos.chunk?.name;
          return nombre && /[()]/.test(nombre) ? plantilla.replace("[name]", nombre.replace(/[()]/g, "_")) : plantilla;
        };
      }
    }
    return config;
  },
};

export default nextConfig;

// En `next dev`, deja disponibles los bindings de Cloudflare (getCloudflareContext).
import("@opennextjs/cloudflare").then((m) => m.initOpenNextCloudflareForDev());
