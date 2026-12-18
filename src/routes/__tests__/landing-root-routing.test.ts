/**
 * Regressão: a raiz ("/") abre SEMPRE a landing pública; o sistema interno só por `/admin`
 * (ordem do titular, 18/12/2026).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { destinoAoAbrirRaiz } from "@/lib/root-entry";

const raiz = path.resolve(__dirname, "../../..");
const ler = (rel: string) => readFileSync(path.join(raiz, rel), "utf8");

describe("rota / resolve para a landing", () => {
  it("o arquivo da rota / declara a landing como componente", () => {
    const fonte = ler("src/routes/index.tsx");
    expect(fonte).toMatch(/createFileRoute\("\/"\)/);
    expect(fonte).toMatch(/component:\s*Landing\b/);
    expect(fonte).toMatch(/<LandingDesktop\s*\/>/);
    expect(fonte).toMatch(/<LandingMobile\s*\/>/);
  });

  it("a árvore de rotas liga o caminho / ao arquivo routes/index", () => {
    const arvore = ler("src/routeTree.gen.ts");
    expect(arvore).toMatch(/import \{ Route as IndexRouteImport \} from '\.\/routes\/index'/);
    expect(arvore).toMatch(/IndexRouteImport\.update\(\{\s*id: '\/',\s*path: '\/'/);
  });

  it("a rota / não redireciona: nem beforeLoad nem loader com redirect", () => {
    const fonte = ler("src/routes/index.tsx");
    expect(fonte).not.toMatch(/beforeLoad|redirect\(|loader:/);
    expect(fonte).not.toMatch(/\/admin["'`]/);
  });
});

describe("abrir / nunca leva ao painel", () => {
  const ultimas = [
    null,
    undefined,
    "/",
    "/admin",
    "/admin/",
    "/admin/dashboard",
    "/admin/atendimento?conv=1",
    "/auth",
    "/dashboard",
    "/painel",
    "/checklist",
    "//evil.example/g/x",
    "/g",
    "/g/",
  ];
  for (const ultimaRota of ultimas) {
    for (const comoApp of [true, false]) {
      it(`fica na landing (última rota ${String(ultimaRota)}, app=${comoApp})`, () => {
        expect(destinoAoAbrirRaiz({ pathname: "/", ultimaRota, comoApp })).toBeNull();
      });
    }
  }

  it("única exceção: hóspede no app volta para o guia", () => {
    expect(destinoAoAbrirRaiz({ pathname: "/", ultimaRota: "/g/studio-105", comoApp: true })).toBe(
      "/g/studio-105",
    );
    expect(
      destinoAoAbrirRaiz({ pathname: "/", ultimaRota: "/g/studio-105/explorar", comoApp: true }),
    ).toBe("/g/studio-105/explorar");
  });

  it("no navegador comum o hóspede também vê a landing", () => {
    expect(
      destinoAoAbrirRaiz({ pathname: "/", ultimaRota: "/g/studio-105", comoApp: false }),
    ).toBeNull();
  });

  it("fora da raiz a função não interfere", () => {
    expect(
      destinoAoAbrirRaiz({ pathname: "/admin", ultimaRota: "/g/studio-105", comoApp: true }),
    ).toBeNull();
  });

  it("__root.tsx não troca / por /admin (nem window.location.replace nem router.navigate)", () => {
    const fonte = ler("src/routes/__root.tsx");
    expect(fonte).not.toContain('destino.startsWith("/admin") ? "/admin" : destino');
    expect(fonte).not.toContain("ci-app-retomou");
    // Todo efeito que reage ao caminho "/" só pode decidir pela função pura.
    const blocos = fonte.split("useEffect(").slice(1);
    const daRaiz = blocos.filter((b) => /pathname !== "\/"|pathname === "\/"/.test(b.slice(0, 200)));
    expect(daRaiz.length).toBeGreaterThan(0);
    for (const b of daRaiz) {
      const corpo = b.slice(0, b.indexOf("}, ["));
      expect(corpo).not.toMatch(/replace\(\s*["'`]\/admin/);
      expect(corpo).not.toMatch(/navigate\(\{\s*to:\s*["'`]\/admin/);
      expect(corpo).not.toMatch(/startsWith\("\/admin"\)/);
      expect(corpo).toContain("destinoAoAbrirRaiz(");
    }
  });
});

describe("app instalado da equipe abre direto o painel", () => {
  it("manifest.webmanifest: start_url é /admin", () => {
    const manifest = JSON.parse(ler("public/manifest.webmanifest")) as { start_url: string };
    expect(manifest.start_url).toBe("/admin");
  });
});

describe("botões Entrar e CTAs da landing levam ao login com next=/admin", () => {
  for (const arquivo of [
    "src/components/landing/LandingDesktop.tsx",
    "src/components/landing/LandingMobile.tsx",
    "src/components/landing/MobileMenu.tsx",
  ]) {
    it(arquivo, () => {
      const fonte = ler(arquivo);
      const links = [...fonte.matchAll(/<Link\s+to="\/auth"([\s\S]*?)>/g)].map((m) => m[1]);
      expect(links.length).toBeGreaterThan(0);
      for (const props of links) expect(props).toMatch(/search=\{\{\s*next:\s*"\/admin"\s*\}/);
      // Nenhum link da landing aponta direto para o painel sem passar pelo login.
      expect(fonte).not.toMatch(/<Link\s+to="\/admin/);
    });
  }
});
