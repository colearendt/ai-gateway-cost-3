import { defineConfig } from "astro/config";

// Built as static assets and served by the Worker (see wrangler.jsonc).
export default defineConfig({
  output: "static",
});
