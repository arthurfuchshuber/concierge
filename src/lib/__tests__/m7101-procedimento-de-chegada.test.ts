import { describe, expect, it } from "vitest";
import { PLAYBOOK_FIELDS, PLAYBOOK_LAYOUT } from "@/lib/playbook-catalog";
import { ENTRY_FIELDS } from "@/lib/playbook-build";
import { arrivalProcedureProblem, arrivalProcedurePairProblem, assertArrivalProcedureSafe, ARRIVAL_PROCEDURE_ROW, savePairChecked } from "@/lib/arrival-procedure";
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

  it("os dois caminhos de gravação (valor e nota) usam a rotina que confere o par", () => {
    const src = readFileSync("src/lib/playbook.functions.ts", "utf8");
    expect((src.match(/\.savePairChecked\(sb, data\.propertyId, data\.rowId, "value"/g) ?? []).length).toBe(1);
    expect((src.match(/\.savePairChecked\(sb, data\.propertyId, data\.rowId, "note"/g) ?? []).length).toBe(1);
  });

  describe("gravação do par (leitura com erro e gravações simultâneas)", () => {
    type Row = { value: string | null; note: string | null };
    // tabela de uma linha; `hook` roda no meio de cada leitura, para simular a outra gravação
    function fake(init: Row | null, opts: { failRead?: number; afterWrite?: () => void } = {}) {
      const st = { row: init, reads: 0, writes: 0 };
      const client = {
        from: () => ({
          select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => {
            st.reads += 1;
            if (opts.failRead === st.reads) return { data: null, error: { message: "falha" } };
            return { data: st.row ? { ...st.row } : null, error: null };
          } }) }) }),
          update: (v: Partial<Row>) => {
            const conds: Array<[string, string | null]> = [];
            const q: any = {
              eq: (a: string, b: string) => { if (a === "value" || a === "note") conds.push([a, b]); return q; },
              is: (a: string, b: null) => { conds.push([a, b]); return q; },
              select: () => q,
              then: (res: (x: { error: null; data: unknown[] }) => unknown) => {
                const row = st.row ?? { value: null, note: null };
                const hit = conds.every(([k, val]) => (row as Record<string, string | null>)[k] === val);
                if (hit) st.row = { ...row, ...v };
                return Promise.resolve({ error: null, data: hit ? [{ field_key: "x" }] : [] }).then(res);
              },
            };
            return q;
          },
        }),
      };
      const write = async (patch: Partial<Row>) => { st.writes += 1; st.row = { ...(st.row ?? { value: null, note: null }), ...patch }; opts.afterWrite?.(); };
      return { st, client, write };
    }

    it("falha ao ler o campo complementar ao gravar o valor: não grava", async () => {
      const f = fake({ value: "x", note: "y" }, { failRead: 1 });
      await expect(savePairChecked(f.client, "p", "f:procedimento_de_chegada", "value", "Pegue a chave na portaria.", f.write)).rejects.toThrow(/Nada foi salvo/);
      expect(f.st.writes).toBe(0);
    });

    it("falha ao ler o valor ao gravar a nota: não grava", async () => {
      const f = fake({ value: "x", note: "y" }, { failRead: 1 });
      await expect(savePairChecked(f.client, "p", "f:procedimento_de_chegada", "note", "Bloco 25.", f.write)).rejects.toThrow(/Nada foi salvo/);
      expect(f.st.writes).toBe(0);
    });

    it("falha ao reler depois de gravar: recusa (não presume que ficou bem)", async () => {
      const f = fake({ value: "x", note: "y" }, { failRead: 2 });
      await expect(savePairChecked(f.client, "p", "f:procedimento_de_chegada", "value", "Pegue a chave na portaria.", f.write)).rejects.toThrow();
    });

    it("duas gravações simultâneas que juntas formariam segredo: o par não fica gravado", async () => {
      // a gravação do valor já leu a nota antiga ("Apto 22") e valida; antes de reler, a outra grava a nota "1234"
      const f = fake({ value: null, note: "Apto 22" });
      f.write = async (patch: Partial<Row>) => { f.st.row = { ...f.st.row!, ...patch }; f.st.row = { ...f.st.row, note: "1234" }; };
      await expect(savePairChecked(f.client, "p", "f:procedimento_de_chegada", "value", "Senha", f.write)).rejects.toThrow();
      expect(f.st.row!.value).toBeNull(); // devolveu o campo ao valor anterior
    });

    it("falha ao reler depois de gravar: devolve o campo ao valor anterior", async () => {
      const f = fake({ value: "Antigo", note: "Bloco 25." }, { failRead: 2 });
      await expect(savePairChecked(f.client, "p", "f:procedimento_de_chegada", "value", "Pegue a chave na portaria.", f.write)).rejects.toThrow(/desfeito/);
      expect(f.st.row).toEqual({ value: "Antigo", note: "Bloco 25." });
    });

    it("duas execuções concorrentes reais (barreiras): nenhuma deixa o par segredo gravado", async () => {
      const st: { row: Row } = { row: { value: null, note: null } };
      const gate = (n: number) => { let k = 0; let go!: () => void; const p = new Promise<void>((r) => (go = r)); return { arrive: () => { if (++k >= n) go(); }, wait: () => p }; };
      const afterInitialReads = gate(2);
      const afterWrites = gate(2);
      let reads = 0;
      const client = {
        from: () => ({
          select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => {
            const n = ++reads;
            if (n <= 2) { afterInitialReads.arrive(); await afterInitialReads.wait(); } else { await afterWrites.wait(); }
            return { data: { ...st.row }, error: null };
          } }) }) }),
          update: (v: Partial<Row>) => {
            const conds: Array<[string, string | null]> = [];
            const q: any = {
              eq: (a: string, b: string) => { if (a === "value" || a === "note") conds.push([a, b]); return q; },
              is: (a: string, b: null) => { conds.push([a, b]); return q; },
              select: () => q,
              then: (res: (x: { error: null; data: unknown[] }) => unknown) => { const hit = conds.every(([k, val]) => (st.row as Record<string, string | null>)[k] === val); if (hit) st.row = { ...st.row, ...v }; return Promise.resolve({ error: null, data: hit ? [{}] : [] }).then(res); },
            };
            return q;
          },
        }),
      };
      const w = async (patch: Partial<Row>) => { st.row = { ...st.row, ...patch }; afterWrites.arrive(); };
      const results = await Promise.allSettled([
        savePairChecked(client, "p", "f:procedimento_de_chegada", "value", "Senha", w),
        savePairChecked(client, "p", "f:procedimento_de_chegada", "note", "1234", w),
      ]);
      expect(results.every((r) => r.status === "rejected")).toBe(true);
      expect(st.row).toEqual({ value: null, note: null });
    });

    it("a devolução não apaga uma edição posterior do mesmo campo", async () => {
      const f = fake({ value: null, note: "Apto 22" });
      f.write = async (patch: Partial<Row>) => {
        f.st.row = { ...f.st.row!, ...patch, note: "1234" }; // a outra gravação deixa o par inválido…
        f.st.row = { ...f.st.row, value: "Senha:" }; // …e alguém edita o valor antes da devolução
      };
      await expect(savePairChecked(f.client, "p", "f:procedimento_de_chegada", "value", "Senha", f.write)).rejects.toThrow(/não foi desfeito porque outra edição/);
      expect(f.st.row!.value).toBe("Senha:");
    });

    it("atualização normal preserva o campo complementar e grava", async () => {
      const f = fake({ value: "Pegue a chave na portaria.", note: "Bloco 25, apartamento 22." });
      await savePairChecked(f.client, "p", "f:procedimento_de_chegada", "value", "Pegue a chave na portaria e suba ao andar 7.", f.write);
      expect(f.st.row).toEqual({ value: "Pegue a chave na portaria e suba ao andar 7.", note: "Bloco 25, apartamento 22." });
    });

    it("linha ainda inexistente: grava o primeiro campo", async () => {
      const f = fake(null);
      await savePairChecked(f.client, "p", "f:procedimento_de_chegada", "note", "Bloco 25.", f.write);
      expect(f.st.row).toEqual({ value: null, note: "Bloco 25." });
    });

    it("segredo dividido ao gravar o valor também é recusado antes de gravar", async () => {
      const f = fake({ value: null, note: "1234" });
      await expect(savePairChecked(f.client, "p", "f:procedimento_de_chegada", "value", "Senha", f.write)).rejects.toThrow();
      expect(f.st.writes).toBe(0);
    });

    it("se não for possível devolver o trecho recusado, avisa em vez de calar", async () => {
      const f = fake({ value: null, note: "Apto 22" });
      f.write = async (patch: Partial<Row>) => { f.st.row = { ...f.st.row!, ...patch, note: "1234" }; };
      const qBad: any = { eq: () => qBad, is: () => qBad, select: () => qBad, then: (r: (x: { error: unknown }) => unknown) => Promise.resolve({ error: { message: "x" } }).then(r) };
      const bad = { from: () => ({ ...f.client.from(), update: () => qBad }) };
      await expect(savePairChecked(bad, "p", "f:procedimento_de_chegada", "value", "Senha", f.write)).rejects.toThrow(/desfazer/);
    });

    it("segredo dividido entre o salvo e o novo é recusado antes de gravar", async () => {
      const f = fake({ value: "Senha", note: null });
      await expect(savePairChecked(f.client, "p", "f:procedimento_de_chegada", "note", "1234", f.write)).rejects.toThrow();
      expect(f.st.writes).toBe(0);
    });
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

  it("o caminho de produção do turno passa pelo composer que retém (não é só o padrão NO_COMPOSER do orquestrador)", () => {
    const gen = readFileSync("src/lib/guest-ai/turn/generate.server.ts", "utf8");
    const chain = readFileSync("src/lib/guest-ai/turn-chain.ts", "utf8");
    expect(gen).toMatch(/import \{[^}]*runTurnChain[^}]*\} from "@\/lib\/guest-ai\/turn-chain"/);
    expect(gen).toMatch(/await runTurnChain\(/);
    expect(chain).toMatch(/composeTurnPrompt\(/);
    // o Dossiê chega ao modelo só pelo bloco <dossies> do composer (nenhuma outra montagem de prompt lê as entradas do Dossiê)
    const other = ["turn/generate.server.ts", "turn/generator.server.ts", "turn-chain.ts"].map((f) => readFileSync(`src/lib/guest-ai/${f}`, "utf8")).join("\n");
    expect(other).not.toMatch(/nota_do_anfitriao/);
  });
  it("o composer retém o procedimento cujo par valor+nota tem segredo (dado antigo ou gravação alternativa)", () => {
    const c = readFileSync("src/lib/guest-ai/composer.ts", "utf8");
    expect(c).toMatch(/ARRIVAL_PROCEDURE_ROW\.test\(e\.id\) && arrivalProcedurePairProblem\(e\.value, e\.note\) !== null/);
    expect(c).toMatch(/valor: held \? null : g\(e\.value\)/);
    expect(c).toMatch(/if \(e\.note && !held\)/);
  });
});
