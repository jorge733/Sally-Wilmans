import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// Sin caché de páginas: todas se generan en cada visita, así no hay que crear KV ni D1 en Cloudflare.
export default defineCloudflareConfig();
