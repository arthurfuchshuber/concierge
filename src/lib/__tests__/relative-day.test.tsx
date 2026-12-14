/**
 * Regressão da regra global "palavra relativa no lugar da data" (23/11/2026) com o desenho do titular de
 * 14/12/2026: palavra SEMPRE em negrito e NUNCA com cor própria (herda a cor do status da reserva).
 */
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import {
  RelDay,
  RelDayTime,
  RelPeriod,
  dayIsoOf,
  formatDayShortBR,
  formatRelDayHtml,
  formatRelDayText,
  formatRelDayTimeText,
  formatRelPeriodText,
  relativeDayWord,
} from "@/lib/relative-day";

const TODAY = "2026-12-14";

/** Classes de cor neutra que não podem aparecer na palavra relativa de um card colorido. */
const NEUTRAL_COLORS = /\btext-(foreground|muted-foreground|primary|secondary|black|white)\b/;

describe("janela de ±2 dias", () => {
  const cases: Array<[string, string | null, string]> = [
    ["2026-12-11", null, "11/12/2026"],
    ["2026-12-12", "Anteontem", "Anteontem"],
    ["2026-12-13", "Ontem", "Ontem"],
    ["2026-12-14", "Hoje", "Hoje"],
    ["2026-12-15", "Amanhã", "Amanhã"],
    ["2026-12-16", "Depois de Amanhã", "Depois de Amanhã"],
    ["2026-12-17", null, "17/12/2026"],
  ];
  it.each(cases)("%s → %s", (iso, word, text) => {
    expect(relativeDayWord(iso, TODAY)).toBe(word);
    expect(formatRelDayText(iso, TODAY)).toBe(text);
  });

  it("sem data usa o fallback; formato curto quando pedido", () => {
    expect(formatRelDayText(null, TODAY)).toBe("—");
    expect(formatRelDayText(undefined, TODAY, { fallback: "" })).toBe("");
    expect(formatRelDayText("2026-12-20", TODAY, { formatDateFn: formatDayShortBR })).toBe("20/12");
  });

  it("instante com hora vira o dia de São Paulo (01:30Z de 15/12 ainda é 14/12 em SP)", () => {
    expect(dayIsoOf("2026-12-15T01:30:00Z")).toBe("2026-12-14");
    expect(dayIsoOf("2026-12-15")).toBe("2026-12-15");
    expect(formatRelDayText("2026-12-15T01:30:00Z", TODAY)).toBe("Hoje");
  });

  it("textos de período e de dia com hora", () => {
    expect(formatRelPeriodText("2026-12-14", "2026-12-18", TODAY)).toBe("Hoje → 18/12/2026");
    expect(formatRelPeriodText("2026-12-10", "2026-12-15", TODAY)).toBe("10/12/2026 → Amanhã");
    expect(formatRelPeriodText("2026-12-13", null, TODAY)).toBe("Ontem");
    expect(formatRelDayTimeText("2026-12-14T17:30:00Z", TODAY)).toBe("Hoje · 14:30");
    expect(formatRelDayTimeText("2026-12-18T14:00:00Z", TODAY)).toBe("18/12 · 11:00");
  });

  it('HTML do comprovante: palavra em <strong class="font-bold">, data comum sem tag', () => {
    expect(formatRelDayHtml("2026-12-15", TODAY)).toBe('<strong class="font-bold">Amanhã</strong>');
    expect(formatRelDayHtml("2026-12-20", TODAY)).toBe("20/12/2026");
  });
});

describe("<RelDay /> e <RelDayTime />: negrito obrigatório", () => {
  it("palavra relativa sai em <strong> com font-bold", () => {
    const { container } = render(<RelDay iso="2026-12-14" today={TODAY} />);
    const strong = container.querySelector("strong");
    expect(strong?.textContent).toBe("Hoje");
    expect(strong?.className).toBe("font-bold");
  });

  it("fora da janela: data comum, sem negrito", () => {
    const { container } = render(<RelDay iso="2026-12-20" today={TODAY} />);
    expect(container.querySelector("strong")).toBeNull();
    expect(container.textContent).toBe("20/12/2026");
  });

  it("classes passadas são repassadas sem injetar cor conflitante", () => {
    const { container } = render(
      <RelDay iso="2026-12-16" today={TODAY} className="text-orange-600" />,
    );
    const strong = container.querySelector("strong")!;
    expect(strong.textContent).toBe("Depois de Amanhã");
    expect(strong.className.split(" ").sort()).toEqual(["font-bold", "text-orange-600"]);
  });

  it("RelDayTime: 'Ontem · 09:15' com a palavra em negrito", () => {
    const { container } = render(<RelDayTime iso="2026-12-13T12:15:00Z" today={TODAY} />);
    expect(container.textContent).toBe("Ontem · 09:15");
    expect(container.querySelector("strong")?.className).toBe("font-bold");
  });
});

describe("<RelPeriod />: cor do status da reserva é intocável", () => {
  const stages = [
    "text-stage-checkin",
    "text-stage-checkout",
    "text-sky-700 dark:text-sky-300",
    "text-orange-600",
    "text-success",
    "text-destructive",
  ];

  it.each(stages)("dentro de um container %s, nenhuma cor própria é aplicada", (stageClass) => {
    const { container } = render(
      <div className={`flex gap-1.5 ${stageClass}`} data-testid="periodo">
        <RelPeriod checkin="2026-12-14" checkout="2026-12-15" today={TODAY} />
      </div>,
    );
    const wrap = container.firstElementChild as HTMLElement;
    expect(wrap.className).toBe(`flex gap-1.5 ${stageClass}`);
    const strongs = [...wrap.querySelectorAll("strong")];
    expect(strongs.map((s) => s.textContent)).toEqual(["Hoje", "Amanhã"]);
    for (const el of wrap.querySelectorAll("*")) {
      // Só o negrito: a cor vem do container (currentColor).
      expect(el.className).not.toMatch(NEUTRAL_COLORS);
      expect(el.className).not.toMatch(/\btext-(?!\[)/);
    }
    expect(wrap.textContent).toBe("Hoje→Amanhã");
  });

  it("sem checkout: só a chegada, sem seta", () => {
    const { container } = render(<RelPeriod checkin="2026-12-12" checkout={null} today={TODAY} />);
    expect(container.textContent).toBe("Anteontem");
  });

  it("layout inline tem espaços em volta da seta", () => {
    const { container } = render(
      <RelPeriod checkin="2026-12-10" checkout="2026-12-16" today={TODAY} layout="inline" />,
    );
    expect(container.textContent).toBe("10/12/2026 → Depois de Amanhã");
  });
});
