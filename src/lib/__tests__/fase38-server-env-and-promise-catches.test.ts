import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Fase 38: a rota de eventos de e-mail (servidor) lê a URL do Supabase de `process.env` antes de `import.meta.env`,
// e os últimos `.catch(() => {})` mudos ganham o comentário canônico `/* silent — <reason> */`.
const src = (p: string) => readFileSync(resolve(process.cwd(), p), "utf-8");

describe("Fase 38 — env de servidor na rota de eventos de e-mail", () => {
  const s = src("src/routes/lovable/email/events.ts");

  it("supabaseUrl prioriza process.env e só cai em import.meta.env por último", () => {
    expect(s).toContain(
      "const supabaseUrl = process.env['SUPABASE_URL'] ?? process.env['VITE_SUPABASE_URL'] ?? import.meta.env['VITE_SUPABASE_URL']",
    );
  });

  it("não sobra leitura isolada de import.meta.env['VITE_SUPABASE_URL']", () => {
    for (const line of s.split("\n").filter((l) => l.includes("import.meta.env['VITE_SUPABASE_URL']"))) {
      expect(line).toMatch(/process\.env\['SUPABASE_URL'\] \?\?/);
    }
  });
});

const EMPTY_CATCH = /\.catch\(\s*\([a-z_]*\)\s*=>\s*\{\s*\}\s*\)/g;
const silentCatches = (s: string) => s.match(/\.catch\(\(\) => \{ \/\* silent — [^*]+ \*\/ \}\)/g) ?? [];

const FILES: Array<[string, Record<string, number>]> = [
  [
    "src/routes/g.$slug.index.tsx",
    {
      "best-effort guide access analytics": 3,
      "guide access code validation is best-effort": 1,
      "clipboard write may be blocked by browser permissions": 1,
    },
  ],
  ["src/routes/g.$slug.explorar.tsx", { "best-effort guide explore access analytics": 1 }],
  [
    "src/lib/app-version.ts",
    {
      "service worker update check may fail when offline": 1,
      "realtime channel subscription may fail or be offline": 1,
    },
  ],
  ["src/lib/airbnb-account.functions.ts", { "full connect conductor assignment is best-effort audit marker": 4 }],
  [
    "src/components/dashboard/OperationWorkspace.tsx",
    {
      "rollback of original manual block is best-effort": 1,
      "query cache invalidation is best effort": 5,
      "occupancy cache invalidation is best effort": 5,
    },
  ],
  ["src/components/handoff/AudioRecorderButton.tsx", { "audio context close may fail if already closed": 1 }],
  ["src/components/handoff/AttachmentBubble.tsx", { "attachment preview download may fail or be offline": 1 }],
  ["src/components/guide/HomeIntelligence.tsx", { "daily tip fetch is optional": 1, "live weather fetch is optional": 1 }],
  ["src/components/guide/CityNewsFeed.tsx", { "city news feed fetch is optional": 1 }],
  ["src/lib/offline/sw-register.ts", { "offline cache registration must not block push activation": 1 }],
  ["src/hooks/useGuidePreviewUrl.ts", { "guide preview token fetch is optional": 1 }],
];

describe("Fase 38 — nenhum .catch(() => {}) mudo", () => {
  it.each(FILES)("%s: zero .catch vazio", (file) => {
    expect(src(file).match(EMPTY_CATCH) ?? []).toEqual([]);
  });

  it.each(FILES)("%s: cada motivo canônico aparece na contagem esperada", (file, reasons) => {
    const found = silentCatches(src(file));
    for (const [reason, count] of Object.entries(reasons)) {
      expect(found.filter((c) => c.includes(`/* silent — ${reason} */`)).length, reason).toBe(count);
    }
  });
});
