import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

const read = (p: string) => readFileSync(resolve(__dirname, "../..", p), "utf8");

const CHANNEX = [
  "lib/channex-full-connect.server.ts",
  "lib/channex-sender.server.ts",
  "lib/channex-twins.server.ts",
  "lib/channex-channel-cache.server.ts",
];

/** Toda chamada `JSON.parse(` precisa estar dentro de um bloco `try {` ainda aberto. */
function unguardedJsonParse(src: string): number {
  let bad = 0;
  for (let at = src.indexOf("JSON.parse("); at !== -1; at = src.indexOf("JSON.parse(", at + 1)) {
    const before = src.slice(0, at);
    const tryAt = before.lastIndexOf("try {");
    const catchAt = before.lastIndexOf("} catch");
    if (tryAt === -1 || catchAt > tryAt) bad++;
  }
  return bad;
}

describe("Fase 27: login no tema escuro", () => {
  const src = read("routes/auth.tsx");
  it("fundo creme só no tema claro; no escuro acompanha --background", () => {
    expect(src).not.toContain('style={{ backgroundColor: "#FDF9F2" }}');
    expect(src).toContain("bg-[#FDF9F2] dark:bg-background");
  });
  it("marca do cabeçalho sem text-black", () => {
    // Jornada (13/12/2026): logo + nome vêm do BrandHeader, no mesmo lugar em todas as telas.
    expect(src).toContain("<BrandHeader />");
    const brand = read("components/onboarding/BrandHeader.tsx");
    expect(brand).toMatch(/text-foreground">\s*ConciergeIA\s*<\/span>/);
    expect(src + brand).not.toMatch(/font-display text-xl text-black/);
  });
  it("balão de hóspede do mini-mockup legível sobre o degradê nos dois temas", () => {
    expect(src).toContain("bg-white px-3 py-2 text-[13px] text-zinc-900");
  });
});

describe("Fase 27: JSON protegido em rota pública e no Channex", () => {
  it("guest-doc-upload usa parseJsonObject e não chama JSON.parse", () => {
    const src = read("routes/api/public/guest-doc-upload.ts");
    expect(src).toContain("parseJsonObject<{ legible?: boolean; reason?: string }>(cleaned) ?? {}");
    expect(src).not.toContain("JSON.parse");
  });
  it.each(CHANNEX)("%s não tem JSON.parse fora de try/catch", (f) => {
    const src = read(f);
    expect(src).toContain("JSON.parse(");
    expect(unguardedJsonParse(src)).toBe(0);
  });
  it("__root: catch do storage com comentário explicativo", () => {
    // H5.2 PR 1C: a leitura da empresa ativa saiu do __root para `lib/active-account-sync.ts` (mesma regra, mesmo comentário).
    expect(read("routes/__root.tsx") + read("lib/active-account-sync.ts")).toContain(
      "/* silent — browser storage may be restricted or corrupt */",
    );
  });
});

describe("Fase 27: Channex com página HTML de erro", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("busca de canal não lança SyntaxError com corpo HTML e se recupera na próxima", async () => {
    vi.stubEnv("CHANNEX_API_KEY", "k");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    let html = true;
    const fetchMock = vi.fn(async () =>
      new Response(html ? "<html>502 Bad Gateway</html>" : JSON.stringify({ data: { id: "c1", attributes: {} } }), {
        status: 200,
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    vi.doMock("@/lib/channex-raw.server", () => ({ saveRawRecords: vi.fn(async () => 1) }));
    vi.doMock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));
    vi.doMock("@/lib/airbnb-sender-credentials.server", () => ({ captureChannelToken: vi.fn(async () => undefined) }));
    const mod = await import("@/lib/channex-channel-cache.server");
    await expect(mod.refreshChannel("c1")).resolves.toBeNull();
    html = false;
    await expect(mod.refreshChannel("c1")).resolves.toMatchObject({ id: "c1" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
