import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { permissionForPath } from "@/lib/permissions/routeAreas";
import { routeLabelFor } from "@/lib/assistant/context/routes";

const read = (p: string) => readFileSync(p, "utf8");
const admin = read("src/routes/_authenticated/admin.tsx");

/** Menu reestruturado (15/12/2026): Dashboard, Envolvidos, Chat Atendimento, Acomodações, Guias Digitais,
 *  Inteligência Artificial, Administrativo. */
describe("menu de navegação reestruturado", () => {
  it("ordem da sidebar exatamente como pedida", () => {
    const order = admin.match(/const SIDEBAR_ORDER = \[([\s\S]*?)\] as const;/)?.[1] ?? "";
    const entries = [...order.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    expect(entries).toEqual([
      "group:dashboard",
      "group:envolvidos",
      "/admin/atendimento",
      "/admin/acomodacoes",
      "/admin/guias",
      "group:ia_grupo",
      "group:administrativo_grupo",
    ]);
  });

  it("os 4 grupos existem com os rótulos e filhos certos, sem 'Stakeholders' na interface", () => {
    for (const key of ["dashboard", "envolvidos", "ia_grupo", "administrativo_grupo"]) {
      expect(admin).toContain(`key: "${key}"`);
    }
    expect(admin).toContain('label: "Envolvidos"');
    expect(admin).toContain('label: "Inteligência Artificial"');
    expect(admin).toMatch(/to: "\/admin\/aprendizados", label: "Aprendizados"/);
    // Envolvidos: exatamente Hóspedes, Prestadores, Proprietários (Equipe foi para Administrativo).
    const env = admin.slice(admin.indexOf('key: "envolvidos"'), admin.indexOf('key: "ia_grupo"'));
    const kids = [...env.matchAll(/to: "([^"]+)"/g)].map((m) => m[1]);
    expect(kids).toEqual(["/admin/hospedes", "/admin/prestadores", "/admin/proprietarios"]);
    // Nenhum texto "Stakeholders" visível (só nomes de código, como listStakeholders, fora daqui).
    expect(admin).not.toMatch(/>\s*Stakeholders\s*</);
    expect(admin).not.toMatch(/label: "Stakeholders"/);
  });

  it("Chat Atendimento mantém o número de pendentes e rótulos curtos da barra do celular", () => {
    expect(admin).toMatch(
      /label: "Chat Atendimento", icon: Headphones, exact: false, badge: pending\.data\?\.count \?\? 0/,
    );
    expect(admin).toContain('"Chat Atendimento": "Chat"');
    expect(admin).toContain('"Guias Digitais": "Guias"');
  });

  it("grupos usam + e − e, recolhido, o ícone leva ao primeiro filho", () => {
    expect(admin).toMatch(/<Minus className="size-3 shrink-0 text-muted-foreground opacity-70"/);
    expect(admin).toMatch(/<Plus className="size-3 shrink-0 text-muted-foreground opacity-70"/);
    expect(admin).toMatch(/collapsed \? \(\s*<Link\s+to=\{kids\[0\]\.to\}/);
  });

  it("barra inferior do celular: no máximo 5 botões, Envolvidos reúne as 3 páginas de pessoas", () => {
    const paths = admin.match(/const BOTTOM_NAV_PATHS = \[([\s\S]*?)\];/)?.[1] ?? "";
    const list = [...paths.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    const people = ["/admin/hospedes", "/admin/prestadores", "/admin/proprietarios"];
    expect(admin).toContain(
      `const BOTTOM_NAV_PEOPLE_PATHS: string[] = ${JSON.stringify(people).replace(/,/g, ", ")};`,
    );
    const buttons = new Set(list.map((p) => (people.includes(p) ? "people" : p)));
    expect([...buttons]).toEqual([
      "/admin/dashboard",
      "people",
      "/admin/guias",
      "/admin/atendimento",
    ]);
    expect(buttons.size).toBeLessThanOrEqual(5);
    expect(admin).toMatch(/>\s*Envolvidos\s*<\/span>/);
  });

  it("permissões: Acomodações na área dos Guias e Recomendações continua do Admin SaaS", () => {
    expect(permissionForPath("/admin/acomodacoes")).toBe("tenant.guias");
    expect(permissionForPath("/admin/recomendacoes-sigma")).toBe("admin.recomendacoes-sigma");
    // Recomendações (Admin SaaS) fora dos Guias do cliente: seção própria no fim do menu, só com isAdmin.
    expect(admin).not.toMatch(/key: "guias_grupo"/);
    expect(admin).toMatch(
      /const adminOnlyNav = \[\s*\{ to: "\/admin\/recomendacoes-sigma", label: "Recomendações", icon: Star/,
    );
    expect(admin).toMatch(
      /\{isAdmin && \(\s*<div className="pt-6 mt-2 border-t border-border\/60">/,
    );
    expect(admin).toMatch(/<Shield className="size-3" \/> Admin SaaS/);
    const groups = admin.slice(
      admin.indexOf("const SIDEBAR_GROUPS"),
      admin.indexOf("const SIDEBAR_ORDER"),
    );
    expect(groups).not.toContain("recomendacoes-sigma");
    expect(admin).toContain(
      '{ to: "/admin/guias", label: "Guias Digitais", icon: Compass, exact: false }',
    );
    expect(routeLabelFor("/admin/acomodacoes")).toBe("Acomodações");
    expect(routeLabelFor("/admin/atendimento")).toBe("Chat Atendimento");
  });

  it("página Acomodações: casca oficial, aviso 'Em construção' e só tokens de cor", () => {
    const page = read("src/routes/_authenticated/admin.acomodacoes.tsx");
    expect(page).toContain('createFileRoute("/_authenticated/admin/acomodacoes")');
    expect(page).toContain('{ title: "Acomodações | ConciergeIA" }');
    expect(page).toContain('{ property: "og:title", content: "Acomodações | ConciergeIA" }');
    expect(page).toContain('<PageShell title="Acomodações" />');
    expect(page).toContain("Em construção");
    expect(page).toMatch(/bg-card/);
    expect(page).toMatch(/border-border/);
    expect(page).toMatch(/rounded-2xl/);
    expect(page).not.toMatch(/text-white|bg-\[#|text-\[#/);
    expect(read("src/routeTree.gen.ts")).toContain("'/admin/acomodacoes'");
  });

  it("grupo Administrativo: Perfil & Assinatura, Integrações e Equipe & Permissões", () => {
    const start = admin.indexOf('key: "administrativo_grupo"');
    const grp = admin.slice(start, admin.indexOf("] as const;", start));
    expect(grp).toContain("icon: Settings2");
    const kids = [...grp.matchAll(/to: "([^"]+)", label: "([^"]+)"/g)].map((m) => [m[1], m[2]]);
    expect(kids).toEqual([
      ["/admin/administrativo", "Perfil & Assinatura"],
      ["/admin/integracoes", "Integrações"],
      ["/admin/equipe", "Equipe & Permissões"],
    ]);
    expect(permissionForPath("/admin/administrativo")).toBe("tenant.administrativo");
    expect(permissionForPath("/admin/integracoes")).toBe("tenant.administrativo.integracoes");
    expect(permissionForPath("/admin/equipe")).toBe("tenant.administrativo.permissoes");
    expect(routeLabelFor("/admin/administrativo")).toBe("Perfil & Assinatura");
    expect(routeLabelFor("/admin/integracoes")).toBe("Integrações");
    expect(routeLabelFor("/admin/equipe")).toBe("Equipe & Permissões");
  });

  it("sem menu repetido: Perfil e Assinatura não tem aba de Integrações e redireciona o link antigo", () => {
    const page = read("src/routes/_authenticated/admin.administrativo.tsx");
    expect(page).not.toMatch(
      /IntegracoesPage|<EquipePage|value: "integracoes"|label: "Integrações"/,
    );
    expect(page).toMatch(
      /\.tab === "integracoes"\) \{\s*throw redirect\(\{ to: "\/admin\/integracoes", replace: true \}\)/,
    );
    const tabs = page.match(/const tabs[^=]*= \[([\s\S]*?)\];/)?.[1] ?? "";
    expect([...tabs.matchAll(/label: "([^"]+)"/g)].map((m) => m[1])).toEqual([
      "Perfil",
      "Assinatura",
    ]);
    expect(page).toContain("const showMobileTabs = canSeeBilling && !isLg;");
    expect(page).toContain("lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]");
  });

  it("Integrações e Equipe & Permissões são páginas próprias com a casca oficial e sem abas", () => {
    const integ = read("src/routes/_authenticated/admin.integracoes.tsx");
    expect(integ).not.toMatch(/redirect\(/);
    expect(integ).toContain('<PageShell title="Integrações da Conta" />');
    expect(integ).toContain("<IntegracoesPage />");
    expect(integ).toContain('{ title: "Integrações da Conta | ConciergeIA" }');
    const equipe = read("src/routes/_authenticated/admin.equipe.tsx");
    expect(equipe).toContain('<PageShell title="Equipe & Permissões" />');
    expect(equipe).toContain("<EquipePage />");
    expect(equipe).toContain('{ title: "Equipe & Permissões | ConciergeIA" }');
    for (const src of [integ, equipe]) {
      expect(src).not.toMatch(/ds-tabs|<Tabs|Stepper|text-white|bg-\[#/);
    }
  });
});
