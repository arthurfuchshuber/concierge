import { defineConfig } from "vitest/config";
import path from "node:path";

/**
 * H1 (07/12/2026) — testes de caracterização com Postgres REAL e efêmero (supabase/tests/db/harness.ts).
 * Fora da suíte padrão (vitest.config.ts só inclui src/**): exige initdb/pg_ctl/psql instalados.
 * Rodar: npx vitest run -c vitest.db.config.ts
 *
 * CI (07/12/2026): NENHUM workflow do repositório roda esta suíte (o único em .github/workflows é
 * ai-price-catalog.yml, e nenhum roda vitest). Ela depende de binários do PostgreSQL (PG_BIN ou
 * /usr/lib/postgresql/16/bin) e não baixa Postgres sozinha: hoje só há execução local, sem aprovação de CI.
 */
export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "./src") } },
  test: {
    environment: "node",
    globals: true,
    include: ["supabase/tests/**/*.db.test.ts"],
    fileParallelism: false,
    hookTimeout: 120_000,
    testTimeout: 30_000,
  },
});
