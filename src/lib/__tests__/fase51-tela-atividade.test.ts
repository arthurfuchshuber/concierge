import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** Fase 51 (tela): regras de interface da "Atividade da Equipe" travadas por leitura do código. */
const root = join(__dirname, "../../..");
const page = readFileSync(join(root, "src/components/admin-pages/AtividadeEquipePage.tsx"), "utf8");
const tabs = readFileSync(join(root, "src/components/admin-pages/EquipeTabs.tsx"), "utf8");
const route = readFileSync(join(root, "src/routes/_authenticated/admin.equipe_.atividade.tsx"), "utf8");
const equipe = readFileSync(join(root, "src/routes/_authenticated/admin.equipe.tsx"), "utf8");

describe("Fase 51: tela Atividade da Equipe", () => {
  it("rota própria /admin/equipe/atividade com as abas da Equipe", () => {
    expect(route).toContain('createFileRoute("/_authenticated/admin/equipe_/atividade")');
    expect(route).toContain('<EquipeTabs current="atividade" />');
    expect(equipe).toContain('<EquipeTabs current="equipe" />');
  });

  it("abas em linha única (TabsList ds-segmented) e escondidas de quem não pode auditar", () => {
    expect(tabs).toContain("<TabsList>");
    expect(tabs).toMatch(/current === "equipe" && !allowed\.isSuccess\) return null/);
  });

  it("período usa o calendário do sistema, nunca campo de data do navegador", () => {
    expect(page).not.toMatch(/type=["']date["']/);
    expect(page).toContain("ds-segmented");
    expect(page).toContain("Personalizado");
    // anticorte: no computador o período fica numa coluna da largura do próprio conteúdo
    expect(page).toContain("lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto]");
  });

  it("listas de escolha têm busca (Command) e o título dentro do campo com o \"i\" quando há valor", () => {
    expect(page).toContain("CommandInput");
    expect(page).toContain("InfoTip");
  });

  it("valores protegidos aparecem como protegidos, nunca o conteúdo", () => {
    expect(page).toMatch(/v === RESTRICTED\) return "protegido"/);
  });
});
