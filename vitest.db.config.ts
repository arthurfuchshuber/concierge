import { defineConfig } from "vitest/config";
import path from "node:path";

/**
 * H1 (07/12/2026) — testes de caracterização com Postgres REAL e efêmero (supabase/tests/db/harness.ts).
 * Fora da suíte padrão (vitest.config.ts só inclui src/**): exige initdb/pg_ctl/psql instalados.
 * Rodar: npx vitest run -c vitest.db.config.ts
 *
 * CI (M4.P2, 17/12/2026): o job `testes-banco` de .github/workflows/testes.yml roda esta suíte na `main` e em todo
 * pull request, com o PostgreSQL 16 (instalado pelo apt se faltar; PG_BIN=/usr/lib/postgresql/16/bin). Ela não baixa
 * Postgres sozinha: fora da CI, defina PG_BIN ou instale o 16 nesse caminho.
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
