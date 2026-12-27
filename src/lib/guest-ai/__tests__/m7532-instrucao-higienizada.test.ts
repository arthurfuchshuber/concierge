/**
 * M7.5.32 (parte 2) · instrução de entrada sem senha: remoção por igualdade, filtro por estrutura, falha fechada.
 * Valores sintéticos; nenhum código real.
 */
import { describe, expect, it } from "vitest";
import { sanitizeArrivalInstruction } from "@/lib/guest-ai/data/arrival-instruction-sanitize";
import { SECRET_SCRUBBER } from "@/lib/guest-ai/secret-scrub";

const CODE = "7391";
const ok = (r: ReturnType<typeof sanitizeArrivalInstruction>) => (r.status === "ok" ? r.text : null);

describe("instrução de entrada higienizada", () => {
  it("mantém o passo a passo e remove o código por igualdade, em qualquer forma", () => {
    const t = "Digite 7391 seguido pelo botão de confirma. O controle da garagem fica sob a bancada.";
    const out = ok(sanitizeArrivalInstruction(t, [CODE]));
    expect(out).toContain("controle da garagem fica sob a bancada");
    expect(out).not.toContain("7391");
    for (const forma of ["7 3 9 1", "73-91", "7391#"]) {
      const o = ok(sanitizeArrivalInstruction(`Use a senha ${forma} na porta.`, [CODE]));
      expect(o, forma).not.toBeNull();
      expect(o!.replace(/\D/g, "")).not.toContain("7391");
    }
  });
  it("código real de OUTRA coluna sem rótulo no texto também sai (igualdade, não só estrutura)", () => {
    const o = ok(sanitizeArrivalInstruction("Ao chegar, aperte 55a1 e depois a campainha.", ["55A1"]));
    expect(o).not.toBeNull();
    expect(o!.toLowerCase()).not.toContain("55a1");
  });
  it("texto sem segredo passa como está; número de apartamento e horário não são código", () => {
    const o = ok(sanitizeArrivalInstruction("Suba ao apartamento 1204, 12º andar, check-in a partir das 15h.", []));
    expect(o).toContain("apartamento 1204");
    expect(o).toContain("15h");
  });
  it("número por extenso perto de rótulo ⇒ a frase não passa", () => {
    const r = sanitizeArrivalInstruction("A senha da porta é sete três nove um.", []);
    expect(r).toEqual({ status: "withheld", reason: "unknown_code" });
    expect(sanitizeArrivalInstruction("sete três nove um é a senha do portão", []).status).toBe("withheld");
  });
  it("falha fechada: erro ou resposta inválida do filtro retém tudo, sem lançar", () => {
    const boom = () => {
      throw new Error("x");
    };
    expect(sanitizeArrivalInstruction("Gire a chave duas vezes.", [], { scan: boom as never })).toEqual({ status: "withheld", reason: "error" });
    expect(sanitizeArrivalInstruction("Gire a chave duas vezes.", [], { scan: (() => ({ status: "weird", text: "x", findings: [] })) as never })).toEqual({ status: "withheld", reason: "error" });
  });
  it("ambíguo ou bloqueado pelo filtro ⇒ retido; vazio ⇒ retido", () => {
    expect(sanitizeArrivalInstruction("x", [], { scan: () => ({ status: "ambiguous", text: "x", findings: [] }) })).toEqual({ status: "withheld", reason: "ambiguous" });
    expect(sanitizeArrivalInstruction("x", [], { scan: () => ({ status: "blocked", text: "x", findings: [] }) })).toEqual({ status: "withheld", reason: "blocked" });
    expect(sanitizeArrivalInstruction("   ", [CODE])).toEqual({ status: "withheld", reason: "empty" });
    expect(sanitizeArrivalInstruction(null, [CODE])).toEqual({ status: "withheld", reason: "empty" });
  });
  it("sem prova de que nada sobrou ⇒ retém: filtro que devolve o código intacto é pego pela conferência", () => {
    // MUTANTE: filtro que ignora o código e devolve o texto com o código
    const leaky = (t: string) => ({ status: "safe" as const, text: t.replace(/\[segredo removido\]/g, "7391"), findings: [] });
    expect(sanitizeArrivalInstruction("Digite 7391 na porta.", [CODE], { scan: leaky })).toEqual({ status: "withheld", reason: "code_left" });
  });
  it("texto enorme é retido; códigos curtos (menos de 3) não apagam palavra comum", () => {
    expect(sanitizeArrivalInstruction("a ".repeat(2000), []).status).toBe("withheld");
    expect(ok(sanitizeArrivalInstruction("Suba pela escada A e vire à esquerda.", ["a"]))).toContain("escada A");
  });
  it("nunca devolve nem registra o texto original no resultado de retenção", () => {
    const r = sanitizeArrivalInstruction("A senha da porta é sete três nove um 7391.", [CODE]);
    expect(JSON.stringify(r)).not.toContain("7391");
    expect(JSON.stringify(r)).not.toContain("sete");
  });
  it("é idempotente com o filtro real", () => {
    const first = ok(sanitizeArrivalInstruction("Digite 7391 e confirme.", [CODE]));
    expect(first).not.toBeNull();
    expect(SECRET_SCRUBBER.scan(first!).status).toBe("safe");
  });
});

import { readArrivalInstructionsSanitized } from "@/lib/guest-ai/data/credentials.server";

const fakeDb = (row: Record<string, unknown> | null, opts: { entriesError?: boolean; selectError?: boolean; entries?: unknown[] } = {}) => ({
  from: (t: string) => ({
    select: () => ({
      eq: () => (t === "properties"
        ? { maybeSingle: async () => ({ data: row, error: opts.selectError ? { message: "x" } : null }) }
        : { like: async () => ({ data: opts.entries ?? [], error: opts.entriesError ? { message: "x" } : null }) }),
    }),
  }),
});

describe("leitor higienizado (credentials.server)", () => {
  const ROW = { lock_code: "7391", gate_code: "G-5502", pin_code: null, wifi_password: "casa2026", access_mode: "public", lock_instructions: "Digite 7391 e confirme. A garagem abre pelo controle.", gate_instructions: "Portão: G-5502 no teclado." };
  const on = {};
  it("a chave em off desliga e não toca no banco; sem ela, vale ligado (M7.5.62)", async () => {
    let touched = false;
    const db = { from: () => { touched = true; throw new Error("x"); } };
    expect(await readArrivalInstructionsSanitized("p1", { db: db as never, env: { GUEST_AI_ARRIVAL_INSTRUCTIONS: "off" } })).toEqual({ status: "off" });
    expect(await readArrivalInstructionsSanitized("p1", { db: db as never, env: { GUEST_AI_ARRIVAL_INSTRUCTIONS: " OFF " } })).toEqual({ status: "off" });
    expect(touched).toBe(false);
  });
  it("ligado: devolve só o texto higienizado, sem nenhum código real", async () => {
    const r = await readArrivalInstructionsSanitized("p1", { db: fakeDb(ROW) as never, env: on });
    expect(r.status).toBe("ok");
    const j = JSON.stringify(r);
    for (const c of ["7391", "G-5502", "casa2026"]) expect(j).not.toContain(c);
    expect(j).toContain("garagem abre pelo controle");
  });
  it("credencial personalizada do Dossiê também sai por igualdade", async () => {
    const row = { ...ROW, lock_instructions: "O alarme é A-9921, desative ao entrar." };
    const r = await readArrivalInstructionsSanitized("p1", { db: fakeDb(row, { entries: [{ field_key: "custom:cred:alarme", custom_label: "Alarme", value: "A-9921" }] }) as never, env: on });
    expect(JSON.stringify(r)).not.toContain("9921");
  });
  it("falhas de leitura ⇒ retido (read_failed), nunca texto parcial", async () => {
    expect(await readArrivalInstructionsSanitized("p1", { db: fakeDb(ROW, { selectError: true }) as never, env: on })).toEqual({ status: "withheld", reason: "read_failed" });
    expect(await readArrivalInstructionsSanitized("p1", { db: fakeDb(null) as never, env: on })).toEqual({ status: "withheld", reason: "read_failed" });
    expect(await readArrivalInstructionsSanitized("p1", { db: fakeDb(ROW, { entriesError: true }) as never, env: on })).toEqual({ status: "withheld", reason: "read_failed" });
    expect(await readArrivalInstructionsSanitized("", { db: fakeDb(ROW) as never, env: on })).toEqual({ status: "withheld", reason: "read_failed" });
    const boom = { from: () => { throw new Error("segredo 7391"); } };
    const r = await readArrivalInstructionsSanitized("p1", { db: boom as never, env: on });
    expect(r).toEqual({ status: "withheld", reason: "read_failed" });
    expect(JSON.stringify(r)).not.toContain("7391");
  });
  it("um dos dois textos ambíguo ⇒ retém os dois (sem meia entrega); sem texto ⇒ empty", async () => {
    const row = { ...ROW, gate_instructions: "A senha do portão é sete três nove um." };
    expect((await readArrivalInstructionsSanitized("p1", { db: fakeDb(row) as never, env: on })).status).toBe("withheld");
    expect(await readArrivalInstructionsSanitized("p1", { db: fakeDb({ ...ROW, lock_instructions: null, gate_instructions: null }) as never, env: on })).toMatchObject({ status: "empty" });
  });
});

describe("fronteira: o leitor só existe em credentials.server.ts e só o contexto da IA o chama", () => {
  it("nenhum outro arquivo de produção usa o leitor (lista nominal)", async () => {
    const { readFileSync, readdirSync, statSync } = await import("node:fs");
    const path = await import("node:path");
    const SRC = path.resolve(__dirname, "..", "..", "..");
    const walk = (d: string): string[] => readdirSync(d).flatMap((n) => { const f = path.join(d, n); if (n === "node_modules" || n === "__tests__" || n === "generated") return []; return statSync(f).isDirectory() ? walk(f) : /\.(ts|tsx)$/.test(f) ? [f] : []; });
    const users = walk(SRC).filter((f) => /readArrivalInstructionsSanitized/.test(readFileSync(f, "utf8"))).map((f) => path.relative(SRC, f));
    expect(users.sort()).toEqual(["lib/guest-ai/context/builder.server.ts", "lib/guest-ai/data/credentials.server.ts"]);
  });
});

describe("presunção de retenção (parecer do GPT, PR 724)", () => {
  const retido = (t: string, codes: string[] = []) => sanitizeArrivalInstruction(t, codes).status === "withheld";
  it("A: código ausente do campo próprio é retido", () => {
    for (const t of ["Digite 8842 e gire a maçaneta", "Ao chegar, tecle 8842#", "Pressione * 8842 # no painel", "O número é 8842, basta confirmar", "Use 1204A e entre", "Data de nascimento 0812 abre a caixa"]) expect(retido(t), t).toBe(true);
  });
  it("B: por extenso sem rótulo é retido", () => {
    expect(retido("Digite sete três nove um e confirme")).toBe(true);
  });
  it("C: dígitos espalhados, mesmo com o código conhecido, são retidos", () => {
    expect(retido("Tecle 7, depois 3, depois 9 e por fim 1", ["7391"])).toBe(true);
    expect(retido("Tecle 7 depois 3 e depois 9")).toBe(true);
  });
  it("D: campo com dois códigos, um deles só no texto, é retido", () => {
    expect(retido("Aperte 5502 e puxe", ["7391"])).toBe(true);
    expect(retido("porta 7391 / cofre 5502", ["7391"])).toBe(true);
  });
  it("falso contexto: código conhecido sai por igualdade mesmo colado a hora/apartamento", () => {
    for (const t of ["Chegue às 7391 h", "Suba ao apartamento 7391"]) {
      const r = sanitizeArrivalInstruction(t, ["7391"]);
      expect(JSON.stringify(r)).not.toContain("7391");
    }
    expect(retido("Chegue às 7391 h")).toBe(true);
  });
  it("pedaços de 3+ caracteres com dígito do campo de credencial contam como código", () => {
    const r = sanitizeArrivalInstruction("Digite 4471 e entre pela porta lateral.", ["4471 B22X"]);
    expect(r.status).toBe("ok");
    expect(JSON.stringify(r)).not.toMatch(/4471/);
    const r2 = sanitizeArrivalInstruction("Gire a chave B22X na porta.", ["4471 B22X"]);
    expect(JSON.stringify(r2)).not.toMatch(/B22X/i);
  });
  it("não retém à toa: apto, bloco, andar, telefone e horário passam; uns e duas palavras comuns não", () => {
    for (const t of ["Suba ao apartamento 1204, bloco B, 3º andar.", "Em caso de dúvida ligue para telefone 45 99999-1234.", "Check-in às 14:30 ou 8h30.", "Há um portão e uma garagem coberta."]) {
      expect(retido(t), t).toBe(false);
    }
  });
  it("alfanumérico fragmentado e vários códigos no texto", () => {
    expect(retido("Digite A 4 7 e depois B 2 9", ["A47B29"])).toBe(true);
    const r = sanitizeArrivalInstruction("Porta A47 e cofre 5502 e portão 7391", ["A47", "5502", "7391"]);
    expect(JSON.stringify(r)).not.toMatch(/A47|5502|7391/);
  });
});

describe("a saída é validada pela mesma regra de retenção", () => {
  it("um filtro que devolve texto com código novo não passa (segunda varredura permissiva não basta)", () => {
    const leaky = (_t: string) => ({ status: "safe" as const, text: "Digite 8842 e entre", findings: [] });
    expect(sanitizeArrivalInstruction("Entre pela porta lateral.", [], { scan: leaky as never })).toEqual({ status: "withheld", reason: "unknown_code" });
  });
});

describe("rodada 2 do GPT: contagem no texto inteiro e rótulo exige marcador", () => {
  const retido = (t: string, codes: string[] = []) => sanitizeArrivalInstruction(t, codes).status === "withheld";
  it("espalhado em frases, pares, dezenas por extenso, alfanumérico curto, senha em palavra", () => {
    for (const t of ["Aperte 7. Depois 3. Depois 9. Por fim 1.", "Tecle 88 e depois 42.", "Digite setenta e três noventa e um", "Digite oitenta e oito quarenta e dois", "Senha: mil duzentos e trinta e quatro", "Digite A1B2", "Use A-1-B", "Senha girassol", "PIN: favor usar girassol", "Digite A-B-C-D", "Digite A 1 B 2", "Digite sete 3 nove 1"]) expect(retido(t, ["7391"]), t).toBe(true);
  });
  it("contexto inofensivo não mascara código vizinho", () => {
    expect(retido("Chegue às 15h 8842")).toBe(true);
    expect(retido("Suba ao apartamento 1204 8842")).toBe(true);
  });
  it("marcador só vale logo depois do rótulo", () => {
    expect(retido("Senha [segredo removido]. Entre pela porta lateral.")).toBe(false);
    expect(retido("A senha do portão é [segredo removido].")).toBe(false);
    // M7.5.62: a unidade de retenção é a frase; a que fala da senha sem marcador fica de fora
    expect(sanitizeArrivalInstruction("Entre pela lateral [segredo removido]. A senha chega depois.", [])).toEqual({ status: "ok", text: "Entre pela lateral [segredo removido].", partial: true });
  });
  it("frases inofensivas continuam passando", () => {
    for (const t of ["Suba ao apartamento 1204, 12º andar, chegada a partir das 15h", "Gire a chave duas vezes para a esquerda"]) expect(retido(t), t).toBe(false);
  });
});

describe("bateria da auditoria: verbo de teclado conta 'um' e horário", () => {
  const retido = (t: string) => sanitizeArrivalInstruction(t, []).status === "withheld";
  it("um, uma, meia e 'dobro de' depois de verbo de teclado contam como algarismo", () => {
    for (const t of ["Tecle sete, três e um", "Tecle dobro de sete, três e um", "Aperte um e depois um, dois e um", "Digite meia dúzia, meia, sete, um"]) expect(retido(t), t).toBe(true);
  });
  it("horário depois de verbo de teclado conta como algarismos; horário comum segue livre", () => {
    for (const t of ["Digite 14:30 no visor", "Digite 12h34 no painel"]) expect(retido(t), t).toBe(true);
    for (const t of ["Chegada a partir das 15h", "Aperte o botão uma vez e aguarde.", "Há um portão e uma garagem coberta."]) expect(retido(t), t).toBe(false);
  });
});
