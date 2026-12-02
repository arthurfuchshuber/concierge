import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { PANEL_ROUTES, renderRouteCatalog, routeLabelFor } from "../context/routes";

const ROOT = path.resolve(__dirname, "..", "..", "..", "..");
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f);
    if (f === "__tests__") return [];
    return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(f) ? [p] : [];
  });

describe("governança do assistente (Pilar 3: RLS por construção)", () => {
  const files = [
    ...walk(path.join(ROOT, "src/lib/assistant")),
    ...walk(path.join(ROOT, "src/components/assistant")),
    path.join(ROOT, "src/lib/assistant-run.server.ts"),
  ];
  it("só o arquivo do livro de custos importa o cliente administrativo", () => {
    const offenders = files.filter(
      (f) =>
        /supabaseAdmin|client\.server/.test(readFileSync(f, "utf8")) &&
        !f.endsWith("budget.server.ts"),
    );
    expect(offenders.map((f) => path.relative(ROOT, f))).toEqual([]);
  });
  it("ferramentas de leitura nunca selecionam colunas de segredo", async () => {
    const { DOSSIER_SAFE_COLUMNS } = await import("../tools-readonly.server");
    for (const secret of [
      "wifi_password",
      "lock_code",
      "gate_code",
      "pin_code",
      "access_codes_pin",
    ]) {
      expect(DOSSIER_SAFE_COLUMNS).not.toContain(secret);
    }
  });
  it("GOVERNANCE.md existe e cobre os pilares do contrato", () => {
    const md = readFileSync(path.join(ROOT, "src/lib/assistant/GOVERNANCE.md"), "utf8");
    for (const h of ["Pilar 1", "Pilar 2", "Pilar 3", "Pilar 4", "Pilar 5", "Pilar 6", "Pilar 7"])
      expect(md).toContain(h);
  });
  it("catálogo de rotas só tem telas que existem", () => {
    const routes = readdirSync(path.join(ROOT, "src/routes/_authenticated"));
    for (const r of PANEL_ROUTES) {
      const file = r.path.slice(1).replace(/\//g, ".").replace(/:id/, "$id") + ".tsx";
      expect(routes, r.path).toContain(file);
    }
    expect(renderRouteCatalog()).toContain("[Kanban](/admin/dashboard/kanban)");
    expect(routeLabelFor("/admin/properties/abc")).toBe("Imóvel");
    expect(routeLabelFor("/nada")).toBeNull();
  });
});

describe("agenda pessoal (isolamento por operador)", () => {
  it("usa SEMPRE o usuário do contexto, mesmo que o modelo passe outro id", async () => {
    const fetchAllEvents = vi.fn(async () => []);
    vi.doMock("@/lib/google-calendar.server", () => ({ fetchAllEvents }));
    const { buildReadOnlyAssistantTools } = await import("../tools-readonly.server");
    const tools = buildReadOnlyAssistantTools({
      supabase: {} as never,
      userId: "user-A",
      propertyIds: [],
      prepared: { current: null },
    });
    const agenda = tools.find((t) => t.name === "consultar_agenda_pessoal_google")!;
    expect(JSON.stringify(agenda.parameters)).not.toMatch(/user/i);
    await agenda.execute({ dias: 7, userId: "user-B", usuario: "user-B" });
    expect(fetchAllEvents).toHaveBeenCalledWith(expect.anything(), "user-A");
    vi.doUnmock("@/lib/google-calendar.server");
  });
});
