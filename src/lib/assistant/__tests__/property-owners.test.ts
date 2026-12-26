import { describe, expect, it } from "vitest";
import type { PendingAction } from "@/lib/assistant-types";
import { cardWithOwner, loadPropertyOwners, withPropertyOwners } from "../property-owners";

const owners = {
  byId: new Map([
    ["p1", "Marta"],
    ["p2", "João"],
  ]),
  byName: new Map([["Casa 1", "Marta"]]),
};
const fakeDb = (pages: Array<{ data: unknown; error: unknown }>) => ({
  from: () => ({ select: () => ({ in: () => ({ limit: async () => pages.shift() }) }) }),
});

describe("proprietário ao lado do imóvel", () => {
  it("anota por id em qualquer nível, sem repetir dentro do mesmo imóvel", () => {
    expect(
      withPropertyOwners(
        {
          itens: [
            { imovelId: "p1", imovel: "Casa 1", tarefas: [{ propertyId: "p1", t: 1 }] },
            { id: "p2", nome: "Casa 2" },
            { imovelId: "p3", imovel: "Casa 1" },
          ],
        },
        owners,
      ),
    ).toEqual({
      itens: [
        { imovelId: "p1", imovel: "Casa 1", tarefas: [{ propertyId: "p1", t: 1 }], proprietario: "Marta" },
        { id: "p2", nome: "Casa 2", proprietario: "João" },
        // imóvel conhecido pelo id e sem proprietário visível: o nome igual não empresta o de outro
        { imovelId: "p3", imovel: "Casa 1" },
      ],
    });
  });

  it("sem id, usa o nome exato do imóvel; o que a ferramenta já disse não muda", () => {
    expect(withPropertyOwners({ imovel: "Casa 1" }, owners)).toEqual({ imovel: "Casa 1", proprietario: "Marta" });
    expect(withPropertyOwners({ imovel: "Outra" }, owners)).toEqual({ imovel: "Outra" });
    expect(withPropertyOwners({ id: "p1", proprietario: null }, owners)).toEqual({ id: "p1", proprietario: null });
  });

  it("não faz o resultado passar do teto: melhor a lista inteira", () => {
    const itens = Array.from({ length: 300 }, () => ({ imovelId: "p1", t: "x".repeat(40) }));
    expect(JSON.stringify({ itens }).length).toBeLessThan(20_000);
    expect(withPropertyOwners({ itens }, owners)).toEqual({ itens });
  });

  it("nome repetido não identifica imóvel; falha de leitura só omite", async () => {
    const o = await loadPropertyOwners(
      fakeDb([
        {
          error: null,
          data: [
            { id: "a", name: "Casa", owner: { name: "Ana", trade_name: null } },
            { id: "b", name: "Casa", owner: null },
            { id: "c", name: "Apê", owner: { name: "Bia", trade_name: "Bia Imóveis" } },
          ],
        },
      ]),
      ["a", "b", "c"],
    );
    expect([...o.byName]).toEqual([["Apê", "Bia Imóveis"]]);
    expect(o.byId.get("a")).toBe("Ana");
    const falhou = await loadPropertyOwners(fakeDb([{ data: null, error: { code: "42501" } }]), ["a"]);
    expect(falhou.byId.size).toBe(0);
  });

  it("o cartão de confirmação diz o proprietário logo abaixo do imóvel", () => {
    const card = {
      action: { kind: "create_task", payload: { propertyId: "p1" } },
      confirmLabel: "Criar",
      preview: [
        { label: "Imóvel", value: "Casa 1" },
        { label: "Título", value: "Trocar" },
      ],
    } as unknown as PendingAction;
    expect(cardWithOwner(card, owners)!.preview.map((r) => r.value)).toEqual(["Casa 1", "Marta", "Trocar"]);
    expect(cardWithOwner(null, owners)).toBeNull();
  });
});
