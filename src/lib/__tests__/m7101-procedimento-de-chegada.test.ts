import { describe, expect, it } from "vitest";
import { PLAYBOOK_FIELDS, PLAYBOOK_LAYOUT } from "@/lib/playbook-catalog";
import { ENTRY_FIELDS } from "@/lib/playbook-build";
import { arrivalProcedureProblem, arrivalProcedurePairProblem, assertArrivalProcedureSafe, ARRIVAL_PROCEDURE_ROW } from "@/lib/arrival-procedure";
import { projectDossier, type DossierRowLike } from "@/lib/guest-ai/data/dossier-projection";
import { CREDENTIAL_ROW_KEYS } from "@/lib/guest-ai/data/projections";
import { classifyBulkRow } from "@/lib/playbook-bulk";
import { readFileSync } from "node:fs";

const KEY = "procedimento_de_chegada";
const row = (over: Partial<DossierRowLike> = {}): DossierRowLike => ({
  id: `f:${KEY}`, label: "Procedimento de chegada", value: "x", raw: "A chave fica guardada no local combinado, ao lado da entrada.",
  empty: false, secret: false, au: "G", note: "", ...over,
});

describe("M7.1-CREDS-01 passo 1: procedimento de chegada", () => {
  it("é campo do catálogo: reserva ativa, não secreto, sem coluna própria e dentro do grupo Check-in", () => {
    const f = PLAYBOOK_FIELDS.find((x) => x.key === KEY);
    expect(f).toBeTruthy();
    expect(f?.au).toBe("G");
    expect(f?.secret).toBe(false);
    expect(ENTRY_FIELDS.has(KEY)).toBe(true);
    const checkin = PLAYBOOK_LAYOUT.flat().find(([g]) => g === "Check-in");
    expect(checkin?.[1]).toContain(KEY);
  });

  it("NÃO é credencial: a política de senhas e a lista de chaves de credencial não mudam", () => {
    expect(CREDENTIAL_ROW_KEYS.has(KEY)).toBe(false);
    const out = readFileSync("src/lib/guest-ai/outbound-text.ts", "utf8");
    expect(out).toContain('"checkin-instructions"');
    expect(out).not.toContain(KEY);
  });

  it("chega à IA só com audiência G concedida (reserva confirmada) e nunca na pública", () => {
    const com = projectDossier([row()], new Set(["P", "G"] as const));
    expect(com.items.map((i) => i.id)).toContain(`f:${KEY}`);
    const sem = projectDossier([row()], new Set(["P"] as const));
    expect(sem.items).toHaveLength(0);
    expect(sem.withheldByPolicy).toBe(1);
  });

  it("linha vazia não chega à IA e a linha de credencial segue retida", () => {
    expect(projectDossier([row({ empty: true, raw: "" })], new Set(["P", "G"] as const)).items).toHaveLength(0);
    expect(projectDossier([row({ id: "f:codigo_da_porta", raw: "x" })], new Set(["P", "G"] as const)).items).toHaveLength(0);
  });

  it("curadoria: localização da chave escondida é aceita; senha ou código é recusado", () => {
    expect(arrivalProcedureProblem("A chave fica guardada embaixo do vaso, ao lado da entrada do bloco 2, apartamento 302.")).toBeNull();
    expect(arrivalProcedureProblem("Rua Exemplo, 1500: toque o interfone e peça a chave.")).toBeNull();
    expect(arrivalProcedureProblem("")).toBeNull();
    expect(arrivalProcedureProblem("Senha: 1234")).not.toBeNull();
    expect(arrivalProcedureProblem("O código do cadeado é 4821, na caixinha do portão.")).not.toBeNull();
    expect(arrivalProcedureProblem("Digite 123456 no teclado")).not.toBeNull();
    expect(() => assertArrivalProcedureSafe("senha da porta = abc")).toThrow(/senha ou código/);
  });

  it("acesso em etapas (portaria, garagem, bloco, andar) é aceito: é contexto, não segredo", () => {
    expect(arrivalProcedureProblem("Pegue a chave na portaria. Depois siga até a garagem, vaga 14, suba pelo bloco 25 e vá ao segundo andar, apartamento 22.")).toBeNull();
    expect(arrivalProcedureProblem("A chave fica guardada embaixo do vaso ao lado da porta do bloco B. Entre pelo portão lateral e suba ao 3º andar, apartamento 302.")).toBeNull();
    expect(arrivalProcedureProblem("Retire a chave com o porteiro (Rua Exemplo, 1500), pegue o elevador social e vá ao andar 7.")).toBeNull();
  });

  it("2ª camada na gravação: o detector do prompt barra número separado, com hífen ou em grupos (parecer do GPT)", () => {
    for (const t of ["o código é 12 34 56", "digite 1-2-3-4 no teclado", "use a combinação do cadeado 4821", "Senha: 1234"]) {
      expect(arrivalProcedureProblem(t), t).not.toBeNull();
    }
  });

  it("limitação conhecida e aceita: número por extenso sem estrutura não é detectável por nenhuma heurística de texto", () => {
    // fica explícito para não parecer garantia absoluta; a curadoria humana segue sendo a primeira barreira
    expect(arrivalProcedureProblem("A senha é quatro cinco seis sete")).toBeNull();
  });

  it("os dois caminhos de gravação (valor e nota) aplicam a guarda", () => {
    const src = readFileSync("src/lib/playbook.functions.ts", "utf8");
    expect(src).toMatch(/assertArrivalProcedurePairSafe\(data\.value, /);
    expect(src).toMatch(/assertArrivalProcedurePairSafe\(\(cur as \{ value\?: string \| null \} \| null\)\?\.value, data\.note\)/);
  });

  it("não é replicável em massa (cada imóvel tem o seu)", () => {
    expect(classifyBulkRow(`f:${KEY}`).ok).toBe(false);
  });

  it("segredo dividido entre valor e nota é recusado nas duas ordens (parecer do GPT)", () => {
    expect(arrivalProcedurePairProblem("Senha", "1234")).not.toBeNull();
    expect(arrivalProcedurePairProblem("1234", "Senha")).not.toBeNull();
    expect(arrivalProcedurePairProblem("Pegue a chave na portaria e suba ao andar 7.", "Apartamento 22, bloco 25.")).toBeNull();
    expect(arrivalProcedurePairProblem("só valor", "")).toBeNull();
    expect(arrivalProcedurePairProblem(null, null)).toBeNull();
  });

  it("a linha do Dossiê é reconhecida com ou sem prefixo", () => {
    expect(ARRIVAL_PROCEDURE_ROW.test("f:procedimento_de_chegada")).toBe(true);
    expect(ARRIVAL_PROCEDURE_ROW.test("procedimento_de_chegada")).toBe(true);
    expect(ARRIVAL_PROCEDURE_ROW.test("f:instrucoes_da_porta")).toBe(false);
  });

  it("o composer retém o procedimento cujo par valor+nota tem segredo (dado antigo ou gravação alternativa)", () => {
    const c = readFileSync("src/lib/guest-ai/composer.ts", "utf8");
    expect(c).toMatch(/ARRIVAL_PROCEDURE_ROW\.test\(e\.id\) && arrivalProcedurePairProblem\(e\.value, e\.note\) !== null/);
    expect(c).toMatch(/valor: held \? null : g\(e\.value\)/);
    expect(c).toMatch(/if \(e\.note && !held\)/);
  });
});
