import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import kvIncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/kv-incremental-cache";
import d1NextTagCache from "@opennextjs/cloudflare/overrides/tag-cache/d1-next-tag-cache";
import memoryQueue from "@opennextjs/cloudflare/overrides/queue/memory-queue";

/**
 * Caché de las páginas con `revalidate` (inicio, salidas, blog):
 * - Las páginas generadas se guardan en KV (NEXT_INC_CACHE_KV).
 * - `revalidatePath` desde el panel se anota en D1 (NEXT_TAG_CACHE_D1), así los cambios se ven al tiro.
 * - La regeneración cada 60 s se hace en el mismo worker (memoryQueue): basta para el tráfico del club.
 */
export default defineCloudflareConfig({
  incrementalCache: kvIncrementalCache,
  tagCache: d1NextTagCache,
  queue: memoryQueue,
});
