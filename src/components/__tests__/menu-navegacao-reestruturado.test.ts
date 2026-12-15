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
      "group:guias_grupo",
      "group:ia_grupo",
      "/admin/administrativo",
    ]);
  });

  it("os 4 grupos existem com os rótulos e filhos certos, sem 'Stakeholders' na interface", () => {
    for (const key of ["dashboard", "envolvidos", "guias_grupo", "ia_grupo"]) {
      expect(admin).toContain(`key: "${key}"`);
    }
    expect(admin).toContain('label: "Envolvidos"');
    expect(admin).toContain('label: "Inteligência Artificial"');
    expect(admin).toMatch(/to: "\/admin\/recomendacoes-sigma", label: "Recomendações"/);
    expect(admin).toMatch(/to: "\/admin\/aprendizados", label: "Aprendizados"/);
    // Envolvidos: Hóspedes, Prestadores, Proprietários (Equipe preservada por permissão).
    const env = admin.slice(
      admin.indexOf('key: "envolvidos"'),
      admin.indexOf('key: "guias_grupo"'),
    );
    const kids = [...env.matchAll(/to: "([^"]+)"/g)].map((m) => m[1]);
    expect(kids).toEqual([
      "/admin/hospedes",
      "/admin/prestadores",
      "/admin/proprietarios",
      "/admin/equipe",
    ]);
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
    expect(admin).toContain('"Administrativo": "Config."');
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
    expect(admin).toMatch(
      /permission\?\.startsWith\("admin\."\)\) return isAdmin \|\| areaAccess\.can\(permission\)/,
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
});
