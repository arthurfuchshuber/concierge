/**
 * FASE HQ-2 (12/12/2026) — World HQ: alinhamento de layout ao padrão do SaaS e cena da cobertura com a orla de
 * Balneário Camboriú.
 *
 * Trava: (1) item "World HQ" só no menu de admin do SaaS; (2) cabeçalho canônico `PageShell` com as ações
 * (conexão + Modo TV); (3) anti-corte na margem direita; (4) cena sob demanda com fallback; (5) luz da vista pela
 * hora de Brasília; (6) as 4 mesas alimentadas pela telemetria real; (7) nenhuma consulta periódica ao banco;
 * (8) nenhuma migration.
 *
 * Roda nos DOIS executores: `npx vitest run` (jsdom do projeto) e `bun test` (o arquivo monta o jsdom sozinho).
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { createElement, type ReactElement, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { composeFromSnapshot, emptyHqTelemetry, type HqSnapshot } from "@/lib/hq/hq-telemetry";
import {
  brasiliaHour,
  conciergeGlow,
  deskGlows,
  sceneLightFor,
  scenePhaseAt,
} from "@/lib/hq/hq-scene";

if (typeof document === "undefined") {
  // jsdom não traz tipos no projeto: importado pelo nome em variável (só roda no `bun test`, sem DOM).
  const jsdomModule = "jsdom";
  const { JSDOM } = (await import(/* @vite-ignore */ jsdomModule)) as {
    JSDOM: new (html: string, opts: { url: string }) => { window: Window & typeof globalThis };
  };
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
  const g = globalThis as Record<string, unknown>;
  for (const key of Object.getOwnPropertyNames(dom.window)) {
    if (!(key in g)) g[key] = (dom.window as unknown as Record<string, unknown>)[key];
  }
  g.window = dom.window;
  g.document = dom.window.document;
  g.IS_REACT_ACT_ENVIRONMENT = true;
}
const { act, cleanup, render, renderHook, screen } = await import("@testing-library/react");

async function waitFor(check: () => void, timeoutMs = 3000): Promise<void> {
  const start = Date.now();
  for (;;) {
    try {
      check();
      return;
    } catch (e) {
      if (Date.now() - start > timeoutMs) throw e;
      await act(async () => {
        await new Promise((r) => setTimeout(r, 25));
      });
    }
  }
}

const ROOT = path.resolve(__dirname, "../../..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

/** Instante em que são `hh:mm` em Brasília (UTC−3) no dia 12/12/2026. */
const atBrasilia = (hh: number, mm = 0) => Date.UTC(2026, 11, 12, hh + 3, mm);

const SNAPSHOT: HqSnapshot = {
  generatedAt: new Date().toISOString(),
  lastGuestMessage: {
    conversationId: "conv-1",
    channel: "whatsapp",
    content: "Posso deixar as malas antes?",
    createdAt: new Date(Date.now() - 60_000).toISOString(),
    propertyTitle: "Studio 101",
    repliedAt: null,
  },
  openCleaningIds: ["c1", "c2", "c3"],
  completedTodayIds: ["c9", "c8"],
  released: [{ id: "k1", releasedAt: new Date(Date.now() - 3 * 3_600_000).toISOString() }],
  nextScheduledRelease: { date: "2026-12-14", time: "14:00", propertyTitle: "Loft Atlântica" },
  pendingDecisions: [
    {
      id: "d1",
      topic: "Late check-out",
      conversationId: "conv-z",
      createdAt: new Date().toISOString(),
    },
  ],
};

async function renderInRouter(node: () => ReactElement) {
  const { RouterProvider, createMemoryHistory, createRootRoute, createRouter } =
    await import("@tanstack/react-router");
  window.scrollTo = (() => undefined) as typeof window.scrollTo; // jsdom não implementa; o roteador chama ao montar
  const router = createRouter({
    routeTree: createRootRoute({ component: node }),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  render(createElement(RouterProvider, { router } as never));
}

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────
describe("HQ-2 · menu lateral: World HQ só para admin do SaaS", () => {
  const src = read("src/routes/_authenticated/admin.tsx");

  it("World HQ está na lista adminOnlyNav com ícone Landmark", () => {
    const block = src.slice(
      src.indexOf("const adminOnlyNav = ["),
      src.indexOf("] as const;", src.indexOf("const adminOnlyNav = [")),
    );
    expect(block).toContain('{ to: "/admin/hq", label: "World HQ", icon: Landmark, exact: false }');
    expect(src).toMatch(/import \{[^}]*\bLandmark\b[^}]*\} from "lucide-react";/);
  });

  it("a lista de admin só aparece com has_role(admin) e o menu não importa nada do HQ", () => {
    expect(src).toMatch(/\{isAdmin && \([\s\S]{0,400}adminOnlyNav\.map/);
    expect(src).not.toMatch(/["']@\/(components\/hq|lib\/hq)\//);
    expect(read("src/hooks/useIsAdmin.ts")).toMatch(/checkIsAdmin|has_role/);
  });
});

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────
describe("HQ-2 · cabeçalho canônico (PageShell)", () => {
  const src = read("src/components/hq/WorldHqPage.tsx");

  it("usa o PageShell oficial, sem <header> manual, com conexão e Modo TV nas ações", () => {
    expect(src).toContain('import { PageShell } from "@/components/ds/PageShell";');
    expect(src).not.toMatch(/<header\b/);
    expect(src).toMatch(
      /<PageShell[\s\S]*title=[\s\S]*World HQ · Central de Inteligência Autônoma[\s\S]*actions=/,
    );
    expect(src).toMatch(/ACTION_SEGMENT/);
  });

  it("renderiza a data por extenso, o título e as ações agrupadas numa peça só", async () => {
    const { WorldHqView } = await import("@/components/hq/WorldHqPage");
    const telemetry = composeFromSnapshot(SNAPSHOT, Date.now());
    await renderInRouter(() =>
      createElement(WorldHqView, { telemetry, connection: "live", hasError: false }),
    );
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 })).toBeTruthy());

    const eyebrow = document.querySelector(".ds-eyebrow.ds-data");
    const hoje = new Date()
      .toLocaleDateString("pt-BR", {
        timeZone: "America/Sao_Paulo",
        weekday: "long",
        day: "numeric",
        month: "long",
      })
      .replace(/^\w/, (c) => c.toUpperCase());
    expect(eyebrow?.textContent).toBe(hoje);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "World HQ · Central de Inteligência Autônoma",
    );

    const tv = screen.getByRole("button", { name: /Modo TV/ });
    expect(tv.getAttribute("type")).toBe("button");
    const bar = tv.parentElement as HTMLElement;
    expect(bar.className).toContain("ds-3d");
    expect(bar.textContent).toContain("Conectado em tempo real");
    expect(bar.textContent).toContain("Ao vivo");
    cleanup();
  });
});

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────
describe("HQ-2 · regra permanente anti-corte (360 px a 4K)", () => {
  const files = [
    "src/components/hq/WorldHqPage.tsx",
    "src/components/hq/PenthouseScene.tsx",
    "src/components/hq/hq-desks.tsx",
  ];

  it("nenhuma largura fixa maior que a menor tela e nenhum overflow horizontal", () => {
    for (const f of files) {
      const src = read(f);
      for (const m of src.matchAll(/(?<![\w-])(?:[a-z0-9]+:)?(?:min-)?w-\[(\d+)px\]/g))
        expect(Number(m[1]), `${f}: ${m[0]}`).toBeLessThanOrEqual(320);
      expect(src, f).not.toMatch(/\boverflow-x-(auto|scroll|visible)\b/);
      expect(src, f).not.toMatch(/\bwhitespace-nowrap\b/);
    }
  });

  it("página, cena e mesas encolhem dentro da largura disponível", () => {
    const page = read("src/components/hq/WorldHqPage.tsx");
    expect(page).toContain("min-w-0 max-w-full overflow-x-clip");
    expect(page).toContain('className="block whitespace-normal break-words"'); // título quebra linha, nunca some
    expect(page).toMatch(/flex h-full flex-col overflow-y-auto/); // Modo TV ocupa a tela inteira sem quebrar a grade

    const scene = read("src/components/hq/PenthouseScene.tsx");
    expect(scene).toMatch(/relative isolate mt-4 w-full min-w-0 max-w-full overflow-hidden/);
    expect(scene).toMatch(/grid w-full min-w-0 max-w-\[1680px\] gap-4 md:grid-cols-2/);
    expect(scene).toContain('preserveAspectRatio="xMidYMax slice"');

    const desks = read("src/components/hq/hq-desks.tsx");
    expect(desks).toMatch(/className="relative min-w-0"/);
    // Textos das mesas quebram linha em vez de serem cortados com reticências.
    expect(desks).not.toMatch(/\btruncate\b/);
    expect((desks.match(/min-w-0 break-words/g) ?? []).length).toBeGreaterThanOrEqual(8);
  });
});

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────
describe("HQ-2 · cena da cobertura sob demanda", () => {
  it("a página carrega a cena com React.lazy e Suspense, com fallback elegante", () => {
    const page = read("src/components/hq/WorldHqPage.tsx");
    expect(page).toMatch(
      /const PenthouseScene = lazy\(\(\) => import\("@\/components\/hq\/PenthouseScene"\)\);/,
    );
    expect(page).toMatch(/<Suspense fallback=\{<SceneFallback \/>\}>/);
    expect(page).toContain("Preparando a cobertura…");
    const statics = [...page.matchAll(/^import [\s\S]*? from "([^"]+)";$/gm)].map((m) => m[1]);
    expect(statics).not.toContain("@/components/hq/PenthouseScene");
    expect(statics).not.toContain("@/components/hq/hq-desks");
    expect(read("src/routes/_authenticated/admin.hq.tsx")).toMatch(
      /lazy\(\(\) => import\("@\/components\/hq\/WorldHqPage"\)\)/,
    );
  });

  it("fora do HQ ninguém importa a cena nem as mesas", () => {
    const hqDirs = [
      path.join(ROOT, "src/components/hq") + path.sep,
      path.join(ROOT, "src/lib/hq") + path.sep,
    ];
    const offenders = walk(path.join(ROOT, "src"))
      .filter(
        (f) =>
          !hqDirs.some((d) => f.startsWith(d)) && !f.includes(`${path.sep}__tests__${path.sep}`),
      )
      .filter((f) => !f.endsWith("admin.hq.tsx") && !f.endsWith("routeTree.gen.ts"))
      .filter((f) => /["']@\/(components\/hq|lib\/hq)\//.test(readFileSync(f, "utf8")));
    expect(offenders.map((f) => path.relative(ROOT, f))).toEqual([]);
  });

  it("a vista é ilustração própria (SVG), sem baixar imagem de fora nem citar a integração", () => {
    for (const f of [
      "src/components/hq/PenthouseScene.tsx",
      "src/components/hq/hq-desks.tsx",
      "src/components/hq/WorldHqPage.tsx",
    ]) {
      const src = read(f);
      expect(src, f).not.toMatch(/https?:\/\//);
      expect(src, f).not.toMatch(/<img\b|url\(["']?http/);
      expect(src, f).not.toMatch(/Channex/);
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────
describe("HQ-2 · luz da vista pela hora de Brasília", () => {
  it("relógio de Brasília e fases do dia", () => {
    expect(brasiliaHour(atBrasilia(18, 30))).toBeCloseTo(18.5, 5);
    expect(scenePhaseAt(3)).toBe("madrugada");
    expect(scenePhaseAt(6)).toBe("amanhecer");
    expect(scenePhaseAt(12)).toBe("dia");
    expect(scenePhaseAt(18)).toBe("entardecer");
    expect(scenePhaseAt(21)).toBe("noite");
  });

  it("sol de dia, lua à noite, janelas acesas só no escuro e céu diferente em cada fase", () => {
    const meioDia = sceneLightFor(atBrasilia(12));
    const noite = sceneLightFor(atBrasilia(22));
    const fim = sceneLightFor(atBrasilia(18, 15));
    expect(meioDia.orb.kind).toBe("sol");
    expect(meioDia.orb.y).toBeGreaterThan(0.9);
    expect(noite.orb.kind).toBe("lua");
    expect(meioDia.windowsLit).toBe(0);
    expect(noite.windowsLit).toBeGreaterThan(fim.windowsLit);
    expect(new Set([meioDia.skyTop, noite.skyTop, fim.skyTop]).size).toBe(3);
    expect(noite.interiorWarmth).toBeGreaterThan(meioDia.interiorWarmth);
  });

  it("a cena desenha a orla com a fase atual e o horário de Brasília", async () => {
    const { default: PenthouseScene } = await import("@/components/hq/PenthouseScene");
    await renderInRouter(() => createElement(PenthouseScene, { telemetry: emptyHqTelemetry() }));
    await waitFor(() =>
      expect(screen.getByRole("img", { name: /Vista da orla de Balneário Camboriú/ })).toBeTruthy(),
    );
    const scene = document.querySelector("[data-hq-scene]") as HTMLElement;
    expect(scene.getAttribute("data-phase")).toBe(sceneLightFor(Date.now()).phase);
    expect(screen.getByText(/Balneário Camboriú · \d{2}:\d{2} em Brasília/)).toBeTruthy();
    cleanup();
  });
});

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────
describe("HQ-2 · as 4 mesas com a telemetria real", () => {
  it("brilho: âmbar processando, verde respondido; governança âmbar com decisão pendente", () => {
    expect(conciergeGlow("processing")).toBe("warning");
    expect(conciergeGlow("replied")).toBe("success");
    expect(conciergeGlow("idle")).toBe("idle");
    const t = composeFromSnapshot(SNAPSHOT, Date.now());
    expect(deskGlows(t)).toEqual({
      concierge: "warning",
      vault: "success",
      dispatch: "warning",
      governance: "warning",
    });
    expect(deskGlows(emptyHqTelemetry())).toEqual({
      concierge: "idle",
      vault: "success",
      dispatch: "idle",
      governance: "idle",
    });
  });

  it("renderiza as mesas na ordem da planta com os dados e o atalho para o atendimento", async () => {
    const { default: PenthouseScene } = await import("@/components/hq/PenthouseScene");
    const telemetry = composeFromSnapshot(SNAPSHOT, Date.now());
    await renderInRouter(() => createElement(PenthouseScene, { telemetry }));
    await waitFor(() => expect(screen.getAllByRole("article")).toHaveLength(4));

    const desks = screen.getAllByRole("article");
    expect(desks.map((d) => d.getAttribute("aria-label"))).toEqual([
      "Mesa 1: Concierge Hóspede",
      "Mesa 2: Cofre D9 & Credenciais",
      "Mesa 3: Despacho & Limpeza",
      "Mesa 4: Diretoria & Governança",
    ]);
    expect(desks[0].getAttribute("data-glow")).toBe("warning");
    expect(desks[0].textContent).toContain("Canal: WhatsApp");
    expect(desks[0].textContent).toContain("Posso deixar as malas antes?");
    expect(desks[1].textContent).toContain("Próxima liberação: 14/12 · 14:00 · Loft Atlântica");
    expect(desks[1].textContent).toContain("Cofre vigilante");
    expect(desks[2].textContent).toMatch(/3\s*Limpezas em andamento/);
    expect(desks[2].textContent).toMatch(/2\s*Finalizadas hoje/);
    expect(desks[3].getAttribute("data-alert")).toBe("true");
    expect(desks[3].textContent).toContain("Pedido mais recente: Late check-out");
    expect(screen.getByText("Abrir decisão").getAttribute("href")).toBe(
      "/admin/atendimento?conv=conv-z",
    );
    cleanup();
  });

  it("respondido acende verde e sem decisão a mesa da diretoria fica calma", async () => {
    const { default: PenthouseScene } = await import("@/components/hq/PenthouseScene");
    const base = composeFromSnapshot(
      {
        ...SNAPSHOT,
        pendingDecisions: [],
        lastGuestMessage: { ...SNAPSHOT.lastGuestMessage!, repliedAt: new Date().toISOString() },
      },
      Date.now(),
    );
    await renderInRouter(() => createElement(PenthouseScene, { telemetry: base }));
    await waitFor(() => expect(screen.getAllByRole("article")).toHaveLength(4));
    const desks = screen.getAllByRole("article");
    expect(desks[0].getAttribute("data-glow")).toBe("success");
    expect(desks[3].getAttribute("data-alert")).toBeNull();
    expect(screen.queryByText("Abrir decisão")).toBeNull();
    cleanup();
  });
});

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────
const fake = {
  handlers: [] as Array<{ table: string; cb: (p: Record<string, unknown>) => void }>,
  status: null as null | ((s: string) => void),
  calls: 0,
};
vi.mock("@/integrations/supabase/client", () => {
  const channel = () => {
    const ch = {
      on: (_t: string, filter: { table: string }, cb: (p: Record<string, unknown>) => void) => {
        fake.handlers.push({ table: filter.table, cb });
        return ch;
      },
      subscribe: (cb: (s: string) => void) => {
        fake.status = cb;
        return ch;
      },
    };
    return ch;
  };
  return { supabase: { channel, removeChannel: async () => undefined } };
});
vi.mock("@/lib/realtime-auth", () => ({ ensureRealtimeAuth: async () => undefined }));
vi.mock("@/lib/hq/hq-telemetry.functions", () => ({
  getHqTelemetrySnapshot: async () => {
    fake.calls += 1;
    return { ...SNAPSHOT, generatedAt: new Date().toISOString() };
  },
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));

describe("HQ-2 · zero consulta periódica ao banco", () => {
  beforeEach(() => {
    fake.handlers = [];
    fake.status = null;
    fake.calls = 0;
  });

  it("o hook não tem releitura por tempo; os relógios da tela são locais", () => {
    const hook = read("src/lib/hq/use-hq-telemetry.ts");
    expect(hook).toMatch(/refetchInterval: false/);
    expect(hook).not.toMatch(/HQ_REFETCH_MS/);
    const intervals = [...hook.matchAll(/setInterval\(([\s\S]*?)\);/g)].map((m) => m[1]);
    expect(intervals).toHaveLength(1);
    expect(intervals[0]).toMatch(/dispatch\(\{ type: "tick"/);
    const scene = read("src/components/hq/PenthouseScene.tsx");
    const sceneIntervals = [...scene.matchAll(/setInterval\(([\s\S]*?)\);/g)].map((m) => m[1]);
    expect(sceneIntervals).toEqual([expect.stringMatching(/setNow\(Date\.now\(\)\)/)]);
    expect(scene).not.toMatch(/useQuery|useServerFn|supabase/);
  });

  it("só relê a fotografia quando chega um evento do tempo real", async () => {
    const { useHqTelemetry, HQ_RESYNC_DEBOUNCE_MS } = await import("@/lib/hq/use-hq-telemetry");
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client: qc }, children);
    const { unmount } = renderHook(() => useHqTelemetry(), { wrapper });
    await waitFor(() => expect(fake.handlers.length).toBe(4));
    act(() => fake.status?.("SUBSCRIBED"));
    await waitFor(() => expect(fake.calls).toBe(1));

    // tempo passando sem evento: nenhuma nova leitura
    await act(async () => {
      await new Promise((r) => setTimeout(r, HQ_RESYNC_DEBOUNCE_MS + 300));
    });
    expect(fake.calls).toBe(1);

    // um evento ⇒ uma releitura
    act(() =>
      fake.handlers
        .filter((h) => h.table === "guest_ai_human_decisions")
        .forEach((h) =>
          h.cb({
            table: "guest_ai_human_decisions",
            eventType: "UPDATE",
            new: { id: "d1", status: "decided" },
            old: { id: "d1" },
          }),
        ),
    );
    await waitFor(() => expect(fake.calls).toBe(2), HQ_RESYNC_DEBOUNCE_MS + 2000);
    unmount();
    qc.clear();
  });
});

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────
describe("HQ-2 · nenhuma migration e somente leitura", () => {
  it("nenhuma migration do HQ e o servidor continua só lendo", () => {
    const migs = readdirSync(path.join(ROOT, "supabase/migrations"));
    expect(migs.filter((m) => /hq|world|penthouse/i.test(m))).toEqual([]);
    for (const f of walk(path.join(ROOT, "src/lib/hq"))) {
      expect(readFileSync(f, "utf8"), f).not.toMatch(
        /\.(insert|update|upsert|delete)\(|\brpc\("(?!has_role)/,
      );
    }
  });
});
