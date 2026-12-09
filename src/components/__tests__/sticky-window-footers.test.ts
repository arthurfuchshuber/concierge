import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Fase 25: rodapés de janela colados na base (principalmente na tela cheia do celular, onde a página
 * inteira rola). Os rodapés precisam do marcador `data-window-foot`, de `sticky bottom-0` e de fundo opaco,
 * senão o conteúdo que rola aparece por baixo do total.
 */
const read = (p: string) => readFileSync(resolve(__dirname, "../..", p), "utf8");

function footerTag(src: string, marker: string): string {
  const at = src.indexOf(marker);
  expect(at, `marcador ${marker}`).toBeGreaterThan(-1);
  const start = src.lastIndexOf("<div", at);
  const end = src.indexOf(">", src.indexOf('className="', start));
  return src.slice(start, end + 1);
}

const STICKY = ["data-window-foot", "sticky", "bottom-0", "z-20", "mt-auto", "bg-[var(--panel)]"];

describe("rodapés fixos das janelas (Fase 25)", () => {
  it("Detalhe do dia de limpeza: rodapé com data-window-foot, sticky e fundo opaco", () => {
    const src = read("components/dashboard/CleaningDayDetail.tsx");
    const tag = footerTag(src, "data-window-foot");
    for (const c of STICKY) expect(tag).toContain(c);
    expect(tag).toContain("pb-[calc(0.875rem+env(safe-area-inset-bottom,0px))]");
    expect(tag).not.toContain("bg-foreground/[0.03]");
    // o rodapé vem depois da área que rola (o último card não fica escondido atrás dele)
    expect(src.indexOf("data-window-foot")).toBeGreaterThan(src.indexOf("overflow-y-auto"));
  });

  it("Pendências: total em aberto com data-window-foot, sticky e fundo opaco", () => {
    const src = read("components/dashboard/CleaningPendencies.tsx");
    const tag = footerTag(src, "data-window-foot");
    for (const c of STICKY) expect(tag).toContain(c);
    expect(tag).toContain("pb-[calc(0.875rem+env(safe-area-inset-bottom,0px))]");
    expect(src.slice(src.indexOf("data-window-foot"))).toMatch(/Total em aberto/);
  });

  it("CSS da tela cheia cobre rodapés aninhados e .sg-foot-row em qualquer nível", () => {
    const css = read("styles.css");
    const at = css.indexOf('[role="dialog"].sg-tela-cheia [data-window-foot]:not(.contents)');
    expect(at).toBeGreaterThan(-1);
    const rule = css.slice(css.lastIndexOf("}", at), css.indexOf("}", at));
    expect(rule).toContain('[role="dialog"].sg-tela-cheia > [data-window-foot] > *');
    expect(rule).toContain('[role="dialog"].sg-tela-cheia .sg-foot-row');
    expect(rule).toMatch(/position:\s*sticky/);
    expect(rule).toMatch(/bottom:\s*0/);
    expect(rule).toMatch(/z-index:\s*20/);
    expect(rule).toMatch(/margin-top:\s*auto/);
    expect(rule).toMatch(/background:\s*var\(--/);
  });
});
