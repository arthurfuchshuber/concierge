import { describe, expect, it, vi, beforeEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { mudouDePessoa, precisaRevalidarAoAbrir } from "@/lib/session-events";

vi.mock("@tanstack/react-start/server", () => ({ getRequestUrl: () => new URL("https://app.test/x") }));
vi.mock("../guest-pass.server", () => ({ signGuestPass: () => "tok", verifyGuestPass: () => null }));

const read = (p: string) => fs.readFileSync(path.resolve(__dirname, "../../..", p), "utf8");

describe("abertura do painel: nada é relido à toa (29/12/2026)", () => {
  it("o aviso de login repetido para a mesma pessoa não é login novo", () => {
    expect(mudouDePessoa("u1", "SIGNED_IN", "u1")).toBe(false);
  });
  it("o primeiro aviso da abertura, quando ainda não se sabe quem estava, não é login novo", () => {
    expect(mudouDePessoa(undefined, "SIGNED_IN", "u1")).toBe(false);
  });
  it("entrar depois de estar deslogado, ou trocar de pessoa, é login novo", () => {
    expect(mudouDePessoa(null, "SIGNED_IN", "u1")).toBe(true);
    expect(mudouDePessoa("u1", "SIGNED_IN", "u2")).toBe(true);
  });
  it("renovação de token e sessão inicial nunca contam como login novo", () => {
    expect(mudouDePessoa(null, "TOKEN_REFRESHED", "u1")).toBe(false);
    expect(mudouDePessoa(null, "INITIAL_SESSION", "u1")).toBe(false);
  });
  it("ao abrir, só se revalida o que já tem dado e não está sendo lido", () => {
    expect(precisaRevalidarAoAbrir({ state: { dataUpdatedAt: 0, fetchStatus: "fetching" } })).toBe(false);
    expect(precisaRevalidarAoAbrir({ state: { dataUpdatedAt: 0, fetchStatus: "idle" } })).toBe(false);
    expect(precisaRevalidarAoAbrir({ state: { dataUpdatedAt: 5, fetchStatus: "fetching" } })).toBe(false);
    expect(precisaRevalidarAoAbrir({ state: { dataUpdatedAt: 5, fetchStatus: "idle" } })).toBe(true);
  });
  it("a raiz usa as duas regras e não invalida tudo sem critério", () => {
    const root = read("src/routes/__root.tsx");
    expect(root).toContain('if (event === "SIGNED_IN" && !mudou) return;');
    expect(root).toContain("queryClient.invalidateQueries({ predicate: precisaRevalidarAoAbrir })");
  });
  it("telas que só precisam saber quem está logado não vão ao servidor para isso", () => {
    for (const f of [
      "src/hooks/useMyPermissions.ts",
      "src/hooks/usePresence.ts",
      "src/routes/_authenticated/admin.tsx",
      "src/components/admin-pages/EquipePage.tsx",
      "src/components/handoff/ConversationView.tsx",
    ]) {
      expect(read(f), f).not.toMatch(/supabase\.auth\.getUser\(\)/);
    }
  });
});

describe("Registros: muitas mídias não derrubam a lista (29/12/2026)", () => {
  beforeEach(() => vi.clearAllMocks());

  function fakeDb(fail?: (lot: string[]) => boolean) {
    const lots: string[][] = [];
    const db = {
      from: () => ({
        select: () => ({
          in: (_c: string, lot: string[]) => {
            lots.push(lot);
            if (fail?.(lot)) return Promise.resolve({ data: null, error: { message: "Bad Request" } });
            return Promise.resolve({
              data: lot.map((p) => ({ id: `rec-${p}`, property_id: p.slice(0, 36), storage_path: p })),
              error: null,
            });
          },
        }),
      }),
    };
    return { db, lots };
  }
  const PROP = "11111111-1111-4111-8111-111111111111";
  const paths = Array.from({ length: 346 }, (_, i) => `${PROP}/reserva/arquivo-${i}.jpg`);

  it("346 arquivos (o caso real que falhava) são lidos em lotes pequenos e todos recebem endereço", async () => {
    const { reservationMediaLinks, MEDIA_PATHS_PER_READ } = await import("../reservation-media.server");
    const { db, lots } = fakeDb();
    const out = await reservationMediaLinks(db, paths, "user-1");
    expect(out.size).toBe(346);
    expect(lots.length).toBe(Math.ceil(346 / MEDIA_PATHS_PER_READ));
    expect(Math.max(...lots.map((l) => l.length))).toBeLessThanOrEqual(MEDIA_PATHS_PER_READ);
    // medido: 150 caminhos de ~120 caracteres passam, 200 são recusados; o lote fica bem abaixo disso
    expect(MEDIA_PATHS_PER_READ).toBeLessThanOrEqual(100);
  });

  it("um lote recusado ainda falha a leitura inteira (nunca galeria pela metade)", async () => {
    const { reservationMediaLinks } = await import("../reservation-media.server");
    const { db } = fakeDb((lot) => lot.includes(paths[300]!));
    await expect(reservationMediaLinks(db, paths, "user-1")).rejects.toThrow("Não foi possível consultar os arquivos da reserva.");
  });

  it("a tela não confunde falha com lista vazia", () => {
    const ui = read("src/components/dashboard/RecordsWorkspace.tsx");
    expect(ui.match(/q\.isError && !q\.data \? \(\s*<RecordsLoadError/g)?.length).toBe(2);
    expect(ui).toContain("loading={q.isLoading || (q.isError && !q.data)}");
  });
});

describe("eventos do guia: as páginas saem juntas", () => {
  function fakeClient(total: number, log: Array<{ from: number; at: number }>) {
    let clock = 0;
    return {
      from: () => {
        const st: { count: boolean; from: number } = { count: false, from: 0 };
        const q: any = {
          select: (_c: string, o?: { count?: string }) => { st.count = !!o?.count; return q; },
          in: () => q,
          order: () => q,
          range: (a: number, b: number) => {
            log.push({ from: a, at: clock++ });
            const n = Math.max(0, Math.min(b + 1, total) - a);
            const data = Array.from({ length: n }, (_, i) => ({ id: `e${a + i}`, property_id: "p", section: "home", guest_name: null, guest_phone: null, created_at: "2026-12-01" }));
            return Promise.resolve({ data, error: null, count: st.count ? total : null });
          },
        };
        return q;
      },
    };
  }

  it("4.283 eventos: 5 páginas, nenhuma linha perdida nem repetida", async () => {
    const { fetchEngagementSectionEvents } = await import("../engagement-events.server");
    const log: Array<{ from: number; at: number }> = [];
    const rows = await fetchEngagementSectionEvents(fakeClient(4283, log) as never, ["p"], ["home"]);
    expect(rows.length).toBe(4283);
    expect(new Set(rows.map((r) => r.id)).size).toBe(4283);
    expect(log.map((l) => l.from)).toEqual([0, 1000, 2000, 3000, 4000]);
  });

  it("menos de uma página: uma única leitura", async () => {
    const { fetchEngagementSectionEvents } = await import("../engagement-events.server");
    const log: Array<{ from: number; at: number }> = [];
    const rows = await fetchEngagementSectionEvents(fakeClient(120, log) as never, ["p"], ["home"]);
    expect(rows.length).toBe(120);
    expect(log.length).toBe(1);
  });

  it("exatamente 1.000 eventos: não pede página vazia", async () => {
    const { fetchEngagementSectionEvents } = await import("../engagement-events.server");
    const log: Array<{ from: number; at: number }> = [];
    const rows = await fetchEngagementSectionEvents(fakeClient(1000, log) as never, ["p"], ["home"]);
    expect(rows.length).toBe(1000);
    expect(log.length).toBe(1);
  });
});
