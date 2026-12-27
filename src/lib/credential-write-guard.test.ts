/**
 * M7.1-CREDS-02 · fronteira única de escrita de credenciais. Dados sintéticos; sem IA, sem rede.
 * Oráculo: máscara rejeitada em cada escritor, valor anterior preservado, códigos curtos legítimos aceitos,
 * vazio/null com semântica própria, lote atômico e erro sem repetir o valor recebido.
 */
import { describe, expect, it, vi } from "vitest";
import {
  withoutInvalidCredentials,
  assertCredentialEntryWritable,
  assertCredentialsWritable,
  CREDENTIAL_COLUMNS,
  CredentialWriteError,
} from "@/lib/credential-write-guard";

const MASKS = ["[redacted]", "{senha}", "<codigo>", "***", "xxxx", "---", "(sem código)", "N/A", "oculto", "[protegido]x".replace("x", "")];

describe("assertCredentialsWritable", () => {
  it("rejeita máscara estrutural em cada coluna de credencial", () => {
    for (const col of CREDENTIAL_COLUMNS) {
      for (const m of MASKS) {
        expect(() => assertCredentialsWritable({ [col]: m }), `${col}=${m}`).toThrow(CredentialWriteError);
      }
    }
  });

  it("aceita credencial real, inclusive curta (0000, 1234, A1) e com símbolos", () => {
    for (const ok of ["0000", "1234", "A1", "(1234)", "Ab#9-x", "  4321  ", "porta 12"]) {
      expect(() => assertCredentialsWritable({ lock_code: ok, wifi_password: ok })).not.toThrow();
    }
  });

  it("null, vazio e campo omitido não são máscara (contrato de limpeza de cada escritor)", () => {
    expect(() => assertCredentialsWritable({ lock_code: null })).not.toThrow();
    expect(() => assertCredentialsWritable({ lock_code: "" })).not.toThrow();
    expect(() => assertCredentialsWritable({ lock_code: undefined })).not.toThrow();
    expect(() => assertCredentialsWritable({ name: "[redacted]" })).not.toThrow(); // campo que não é credencial
    expect(() => assertCredentialsWritable(null)).not.toThrow();
  });

  it("rejeita tipo incompatível (número, booleano, objeto, array)", () => {
    for (const bad of [1234, true, { a: 1 }, ["1"]]) {
      expect(() => assertCredentialsWritable({ pin_code: bad })).toThrow(CredentialWriteError);
    }
  });

  it("é atômico: um campo inválido no patch invalida o patch todo e a mensagem não repete o valor", () => {
    try {
      assertCredentialsWritable({ lock_code: "9876", gate_code: "[redacted]" });
      throw new Error("deveria ter lançado");
    } catch (e) {
      expect(e).toBeInstanceOf(CredentialWriteError);
      expect((e as CredentialWriteError).columns).toEqual(["gate_code"]);
      expect((e as Error).message).not.toContain("redacted");
      expect((e as Error).message).not.toContain("9876");
      expect((e as Error).message).toMatch(/Nada foi alterado/);
    }
  });
});

describe("withoutInvalidCredentials (importação/sincronização)", () => {
  it("tira só a credencial inválida e mantém o resto do patch; credencial real passa", () => {
    const out = withoutInvalidCredentials({ wifi_ssid: "Rede", wifi_password: "[redacted]", lock_code: "4321", lat: 1 });
    expect(out).toEqual({ wifi_ssid: "Rede", lock_code: "4321", lat: 1 });
    expect(withoutInvalidCredentials({ gate_code: 12 })).toEqual({});
  });
});

describe("assertCredentialEntryWritable (entradas de credencial do Dossiê)", () => {
  it("só vale para entradas de credencial; texto livre com colchetes passa", () => {
    expect(() => assertCredentialEntryWritable(true, "[redacted]")).toThrow(CredentialWriteError);
    expect(() => assertCredentialEntryWritable(true, "5566")).not.toThrow();
    expect(() => assertCredentialEntryWritable(false, "[confira o mapa]")).not.toThrow();
    expect(() => assertCredentialEntryWritable(true, null)).not.toThrow();
    expect(() => assertCredentialEntryWritable(true, undefined)).not.toThrow();
    expect(() => assertCredentialEntryWritable(true, "")).not.toThrow(); // vazio: contrato de limpeza
    for (const bad of [1234, true, { a: 1 }, ["1"]]) expect(() => assertCredentialEntryWritable(true, bad)).toThrow(CredentialWriteError);
    expect(() => assertCredentialEntryWritable(false, 1234)).not.toThrow(); // texto livre não é tocado
  });
});

// ─── Escritores reais: o valor anterior fica intacto (nenhum update chega ao banco) ───
vi.mock("@tanstack/react-start", () => {
  const make = (): Record<string, unknown> => {
    const b: Record<string, unknown> = {};
    b.middleware = () => b;
    b.inputValidator = () => b;
    b.handler = () => () => null;
    return b;
  };
  return { createServerFn: () => make(), createServerOnlyFn: <T,>(fn: T) => fn };
});
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));

describe("escritores reais rejeitam máscara sem gravar", () => {
  const PID = "11111111-1111-4111-8111-111111111111";
  function fakeDb() {
    const ops: Array<{ table: string; op: string }> = [];
    const from = (table: string) => {
      const rec = { table, op: "select" };
      ops.push(rec);
      const b: Record<string, unknown> = {};
      for (const m of ["select", "update", "delete", "insert", "upsert"]) b[m] = () => ((rec.op = m === "select" && rec.op !== "select" ? rec.op : m), b);
      for (const m of ["eq", "in", "order", "limit"]) b[m] = () => b;
      b.maybeSingle = () => Promise.resolve({ data: null, error: null });
      b.then = (res: (v: unknown) => unknown) => Promise.resolve({ data: rec.op === "update" ? [{ id: PID }] : table === "properties" ? [{ id: PID, owner_id: "u1" }] : [], error: null }).then(res);
      return b;
    };
    return { ops, ctx: { userId: "u1", supabase: { from, rpc: async () => ({ data: true, error: null }) } } };
  }

  it("Dossiê/API v1: runSavePlaybookRow (campo da porta, do wifi e do portão)", async () => {
    const { runSavePlaybookRow } = await import("@/lib/playbook.functions");
    for (const rowId of ["f:codigo_da_porta", "f:senha_do_wi_fi", "f:codigo_do_portao"]) {
      const { ops, ctx } = fakeDb();
      await expect(runSavePlaybookRow({ propertyId: PID, rowId, value: "[redacted]" }, ctx)).rejects.toThrow(/parece um texto no lugar de um código/);
      expect(ops.filter((o) => o.table === "properties" && o.op === "update")).toHaveLength(0);
    }
  });

  it("runSavePlaybookRow continua gravando um código real", async () => {
    const { runSavePlaybookRow } = await import("@/lib/playbook.functions");
    const { ops, ctx } = fakeDb();
    await runSavePlaybookRow({ propertyId: PID, rowId: "f:codigo_da_porta", value: "4321" }, ctx);
    expect(ops.filter((o) => o.table === "properties" && o.op === "update")).toHaveLength(1);
  });

  it("entrada de credencial extra do Dossiê com máscara não é gravada", async () => {
    const { runSavePlaybookRow } = await import("@/lib/playbook.functions");
    const { ops, ctx } = fakeDb();
    await expect(runSavePlaybookRow({ propertyId: PID, rowId: "custom:cred:cofre", value: "[redacted]", audience: "G" }, ctx)).rejects.toThrow();
    expect(ops.filter((o) => o.op === "upsert")).toHaveLength(0);
  });
});

// ─── Teste de fronteira (complementar, estático): quem grava em `properties` e conhece colunas de credencial passa pela
// fronteira. Um escritor novo sem a guarda falha aqui. Os testes de integração acima provam o comportamento.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

function walk(dir: string, out: string[] = []): string[] {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) {
      if (n === "__tests__" || n === "generated" || n === "node_modules") continue;
      walk(p, out);
    } else if (/\.(ts|tsx)$/.test(n) && !/\.test\.tsx?$/.test(n) && !n.endsWith(".d.ts")) out.push(p);
  }
  return out;
}

describe("fronteira: escritores de `properties` com colunas de credencial usam a guarda", () => {
  it("nenhum arquivo grava credencial sem passar por credential-write-guard", () => {
    const writers = walk("src").filter((f) => {
      const s = readFileSync(f, "utf8");
      const writesProperties = /from\("properties"\)[\s\S]{0,200}?\.(update|insert|upsert)\(/.test(s) || /\.from\("properties"\)\s*\.(update|insert|upsert)\(/.test(s);
      const knowsCredential = CREDENTIAL_COLUMNS.some((c) => s.includes(c));
      return writesProperties && knowsCredential;
    });
    // stakeholders.functions.ts só LÊ as colunas de credencial (grava dono e coordenadas).
    const READ_ONLY = new Set(["src/lib/stakeholders.functions.ts"]);
    const unguarded = writers.filter((f) => !READ_ONLY.has(f.replace(/\\/g, "/")) && !readFileSync(f, "utf8").includes("credential-write-guard"));
    expect(unguarded, `escritores sem guarda: ${unguarded.join(", ")}`).toEqual([]);
  });
});
