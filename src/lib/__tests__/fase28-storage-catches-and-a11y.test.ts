import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(resolve(__dirname, "../..", p), "utf8");

/** Catch silencioso (vazio ou só `return`) sem comentário explicativo. Ignora scripts inline (`catch(e){}`). */
function undocumentedCatches(src: string): string[] {
  const out: string[] = [];
  const re = /catch(?: \([^)]*\))? \{\s*(\}|return\b)/g;
  for (let m = re.exec(src); m; m = re.exec(src)) out.push(src.slice(m.index, m.index + 60));
  return out;
}

const STORAGE_FILES = [
  "routes/__root.tsx",
  "components/GuestNotificationsPrompt.tsx",
  "components/GuideAccessGate.tsx",
  "hooks/useImpersonation.ts",
  "lib/meta-pixel.ts",
];

describe("Fase 28: catches silenciosos documentados", () => {
  it.each(STORAGE_FILES)("%s sem /* noop */ nem // ignore", (f) => {
    const src = read(f);
    expect(src).not.toContain("/* noop */");
    expect(src).not.toContain("// ignore");
  });

  it.each(["routes/__root.tsx", "hooks/useImpersonation.ts", "lib/meta-pixel.ts", "components/GuestNotificationsPrompt.tsx"])(
    "%s: todo catch silencioso tem comentário",
    (f) => {
      expect(undocumentedCatches(read(f))).toEqual([]);
    },
  );

  it("comentários canônicos nos pontos citados", () => {
    const root = read("routes/__root.tsx");
    expect(root).toContain("/* silent — realtime client may be disconnected or uninitialized */");
    // Fase 48.2: `currentAuthUserIdSync` saiu do __root para `lib/auth-user-sync.ts` (usado também pelo window-restore).
    // H5.2 PR 1C: `activeAccountIdSync` saiu do __root para `lib/active-account-sync.ts` (usado também pelo hook de capas).
    const rootAndAuthSync = root + read("lib/auth-user-sync.ts") + read("lib/active-account-sync.ts");
    expect(rootAndAuthSync.match(/\/\* silent — browser storage may be restricted or corrupt \*\//g)?.length).toBeGreaterThanOrEqual(2);
    expect(read("lib/meta-pixel.ts").match(/Meta Pixel script blocked by browser or ad blocker/g)).toHaveLength(4);
    expect(read("lib/reservation-records.functions.ts")).toContain(
      "/* silent — best-effort storage file cleanup; orphan paths cleaned by storage maintenance */",
    );
    expect(read("lib/live-weather.functions.ts")).toContain(
      "/* silent — geocoding service lookup failed, fallback to direct coordinates */",
    );
    expect(read("lib/live-weather.functions.ts")).not.toContain("// ignore");
    expect(read("lib/reservation-records.functions.ts")).not.toMatch(/catch \{\s*\/\/ ignore/);
  });
});

describe("Fase 28: acessibilidade e proteção de dados", () => {
  it("busca do Explorar tem aria-label", () => {
    const src = read("routes/g.$slug.explorar.tsx");
    const at = src.indexOf('type="search"');
    expect(at).toBeGreaterThan(-1);
    const tag = src.slice(src.lastIndexOf("<input", at), src.indexOf("/>", at));
    expect(tag).toContain('aria-label={placeholder ?? "Buscar pontos de interesse"}');
  });

  it("ops-push protege payload nulo/indefinido", () => {
    expect(read("lib/ops-push.server.ts")).toContain(
      "payload: opts.payload ? JSON.parse(JSON.stringify(opts.payload)) : {},",
    );
  });
});
