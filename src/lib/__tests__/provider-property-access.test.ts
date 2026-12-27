import { describe, expect, it } from "vitest";
import { syncProviderPropertyAccess } from "@/lib/provider-property-access.server";

const OWNER = "titular";
const base = {
  accountId: OWNER,
  propertyId: "imovel",
  propertyLabel: 'Residência "Casa Exemplo"',
  memberUserId: "prestador" as string | null,
};
const saved = { data: [{ id: "1" }], error: null };
const none = { data: [], error: null };
const refused = { data: null, error: { message: "recusado" } };

/** Banco falso: responde por tabela e guarda a ordem e os filtros do que foi pedido. */
function fakeDb(answers: Record<string, unknown>) {
  const calls: Array<{ table: string; op: string; filters: string[] }> = [];
  const from = (table: string) => {
    const call = { table, op: "", filters: [] as string[] };
    calls.push(call);
    const chain = {
      update: () => ((call.op = "update"), chain),
      upsert: (_row: unknown, o: { onConflict: string }) => ((call.op = `upsert:${o.onConflict}`), chain),
      delete: () => ((call.op = "delete"), chain),
      eq: (c: string, v: string) => (call.filters.push(`${c}=${v}`), chain),
      select: async () => answers[table],
    };
    return chain;
  };
  return { db: { from }, calls };
}
const run = (answers: Record<string, unknown>, over: { userId: string; link: boolean; memberUserId?: string | null }) => {
  const f = fakeDb(answers);
  return syncProviderPropertyAccess(f.db, { ...base, ...over }).then((warning) => ({ warning, calls: f.calls }));
};

describe("vínculo do prestador: o que não foi confirmado vira aviso", () => {
  it("prestador sem login: nada a gravar e nenhum aviso", async () => {
    const r = await run({}, { userId: OWNER, link: true, memberUserId: null });
    expect(r).toEqual({ warning: null, calls: [] });
  });

  it("tudo gravado: sem aviso, sempre preso à conta, ao imóvel e ao prestador", async () => {
    for (const link of [true, false]) {
      const r = await run({ account_members: saved, property_assignments: saved }, { userId: OWNER, link });
      expect(r.warning).toBeNull();
      expect(r.calls[0].filters).toEqual(["owner_id=titular", "member_user_id=prestador"]);
      if (link) expect(r.calls[1].op).toBe("upsert:tenant_id,property_id,user_id");
      else expect(r.calls[1].filters).toEqual(["tenant_id=titular", "property_id=imovel", "user_id=prestador"]);
    }
  });

  it("titular sem nada a mudar (zero linhas) não recebe aviso falso", async () => {
    const r = await run({ account_members: none, property_assignments: none }, { userId: OWNER, link: false });
    expect(r.warning).toBeNull();
  });

  it("a primeira gravação falha: a segunda acontece mesmo assim, e o aviso diz o que faltou", async () => {
    const r = await run({ account_members: refused, property_assignments: saved }, { userId: OWNER, link: true });
    expect(r.calls.map((c) => c.table)).toEqual(["account_members", "property_assignments"]);
    expect(r.warning).toBe(
      'Residência "Casa Exemplo" vinculada ao prestador, mas não foi possível confirmar que ele atende só as residências vinculadas a ele. Tente desvincular e vincular de novo.',
    );
  });

  it("a segunda gravação falha ao vincular e ao desvincular", async () => {
    const a = await run({ account_members: saved, property_assignments: refused }, { userId: OWNER, link: true });
    expect(a.warning).toContain("não foi possível confirmar que ele já vê este imóvel");
    const b = await run({ account_members: saved, property_assignments: refused }, { userId: OWNER, link: false });
    expect(b.warning).toContain("desvinculada do prestador, mas");
    expect(b.warning).toContain("deixou de ver este imóvel");
    expect(b.warning).toContain("Tente vincular e desvincular de novo.");
  });

  it("quem não é o titular: zero linhas não vale como gravado, e o texto manda pedir ao titular", async () => {
    const r = await run({ account_members: none, property_assignments: none }, { userId: "equipe", link: false });
    expect(r.warning).toContain("Peça ao titular da conta");
    const ok = await run({ account_members: saved, property_assignments: saved }, { userId: "equipe", link: true });
    expect(ok.warning).toBeNull();
  });

  it("o aviso nunca mostra a mensagem técnica do banco", async () => {
    const r = await run({ account_members: refused, property_assignments: refused }, { userId: OWNER, link: true });
    expect(r.warning).not.toContain("recusado");
  });
});
