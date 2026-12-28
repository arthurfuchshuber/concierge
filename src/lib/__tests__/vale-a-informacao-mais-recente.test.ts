import { describe, expect, it } from "vitest";
import { canon, canonOf, heldColumns, markFormat, resolveLatestWins, type SyncState } from "@/lib/listing-latest-wins";
import { airbnbEditorUrl, divergenceBannerMessage, divergenceLabel } from "@/lib/listing-divergence";

/**
 * Regra do titular (28/12/2026): entre o Dossiê e o Airbnb vale SEMPRE a informação mais recente, para qualquer campo.
 * Caso real: em 26/12/2026 a rede Wi-Fi desfeito pelo anúncio foi corrigida no Dossiê ("RedeNova") e a leitura
 * seguinte do anúncio devolveu o valor antigo ("RedeAntiga").
 */
/** Impressão de teste (a real, criptográfica, é do servidor): distingue valores sem os conter. */
const plain = (text: string) => `${text.length}.${[...text].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7)}`;
const fingerprint = markFormat((column, v) => plain(canonOf(column, v)));
/** Formato gravado até 28/12/2026: a ordem contava e não havia marca. */
const oldFingerprint = (v: unknown) => plain(canon(v));
const NOW = "2026-12-28T15:00:00.000Z";
const LATER = "2026-12-28T21:00:00.000Z";

function read(args: { listing: Record<string, unknown>; dossier: Record<string, unknown>; state: SyncState | null; now?: string; sovereign?: string[]; accept?: string[]; bootstrapHold?: boolean; stateUnreadable?: boolean; source?: "full" | "channel" }) {
  const patch: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(args.listing)) if (canon(v) !== canon(args.dossier[k])) patch[k] = v;
  const r = resolveLatestWins({
    view: args.listing,
    patch,
    current: args.dossier,
    state: args.state,
    now: args.now ?? NOW,
    ...(args.source ? { source: args.source } : {}),
    ...(args.sovereign ? { sovereign: args.sovereign } : {}),
    ...(args.accept ? { accept: args.accept } : {}),
    fingerprint,
    bootstrapHold: args.bootstrapHold ?? false,
    ...(args.stateUnreadable ? { stateUnreadable: true } : {}),
  });
  const state: SyncState = { v: 2, listingId: "123456", cols: r.cols, at: args.now ?? NOW };
  return { ...r, state };
}

describe("vale a informação mais recente", () => {
  it("Dossiê editado depois da última leitura do anúncio NÃO é sobrescrito (caso do Wi-Fi desfeito pelo anúncio)", () => {
    const seed = read({ listing: { wifi_ssid: "RedeAntiga" }, dossier: { wifi_ssid: "RedeAntiga" }, state: null });
    const r = read({ listing: { wifi_ssid: "RedeAntiga" }, dossier: { wifi_ssid: "RedeNova" }, state: seed.state });
    expect(r.patch).toEqual({});
    expect(r.held).toEqual(["wifi_ssid"]);
    expect(heldColumns(r.state)).toEqual([{ column: "wifi_ssid", since: NOW, lv: "RedeAntiga" }]);
  });

  it("a diferença continua de pé nas leituras seguintes, com a data em que começou", () => {
    const seed = read({ listing: { wifi_ssid: "RedeAntiga" }, dossier: { wifi_ssid: "RedeAntiga" }, state: null });
    const first = read({ listing: { wifi_ssid: "RedeAntiga" }, dossier: { wifi_ssid: "Pousada" }, state: seed.state });
    const again = read({ listing: { wifi_ssid: "RedeAntiga" }, dossier: { wifi_ssid: "Pousada" }, state: first.state, now: LATER });
    expect(again.patch).toEqual({});
    expect(heldColumns(again.state)[0]).toMatchObject({ column: "wifi_ssid", since: NOW });
  });

  it("anúncio alterado depois, com o Dossiê parado, entra no Dossiê", () => {
    const seed = read({ listing: { checkin_instructions: "Chave na portaria" }, dossier: { checkin_instructions: "Chave na portaria" }, state: null });
    const r = read({ listing: { checkin_instructions: "Fechadura digital" }, dossier: { checkin_instructions: "Chave na portaria" }, state: seed.state });
    expect(r.patch).toEqual({ checkin_instructions: "Fechadura digital" });
    expect(r.held).toEqual([]);
  });

  it("anúncio alterado DEPOIS de uma diferença em aberto passa a valer (é o mais recente)", () => {
    const seed = read({ listing: { wifi_ssid: "RedeAntiga" }, dossier: { wifi_ssid: "RedeAntiga" }, state: null });
    const held = read({ listing: { wifi_ssid: "RedeAntiga" }, dossier: { wifi_ssid: "Pousada" }, state: seed.state });
    const r = read({ listing: { wifi_ssid: "Casa5G" }, dossier: { wifi_ssid: "Pousada" }, state: held.state, now: LATER });
    expect(r.patch).toEqual({ wifi_ssid: "Casa5G" });
    expect(heldColumns(r.state)).toEqual([]);
  });

  it("a pessoa ajustou no Airbnb: os dois lados iguais encerram a diferença", () => {
    const seed = read({ listing: { wifi_ssid: "RedeAntiga" }, dossier: { wifi_ssid: "RedeAntiga" }, state: null });
    const held = read({ listing: { wifi_ssid: "RedeAntiga" }, dossier: { wifi_ssid: "Pousada" }, state: seed.state });
    const r = read({ listing: { wifi_ssid: "Pousada" }, dossier: { wifi_ssid: "Pousada" }, state: held.state });
    expect(r.patch).toEqual({});
    expect(heldColumns(r.state)).toEqual([]);
  });

  it("os dois lados mudaram entre duas leituras: o Dossiê fica e a diferença é marcada para conferir", () => {
    const seed = read({ listing: { address_note: "Portão azul" }, dossier: { address_note: "Portão azul" }, state: null });
    const r = read({ listing: { address_note: "Portão verde" }, dossier: { address_note: "Portão branco" }, state: seed.state });
    expect(r.patch).toEqual({});
    expect(heldColumns(r.state)[0]).toMatchObject({ column: "address_note", amb: true });
  });

  it("Dossiê vazio nunca segura nada: o valor do anúncio entra", () => {
    const r = read({ listing: { wifi_ssid: "RedeAntiga", gallery_images: ["a"] }, dossier: { wifi_ssid: "  ", gallery_images: [] }, state: null, bootstrapHold: true });
    expect(r.patch).toEqual({ wifi_ssid: "RedeAntiga", gallery_images: ["a"] });
  });

  it("vale para qualquer campo, não só senhas", () => {
    const fields = { name: "Casa Exemplo", address: "Rua A, 10", checkout_instructions: "Lixo fora", airbnb_guest_count: 4, checkin_time: "15:00", maps_url: "https://maps.app/x" };
    const seed = read({ listing: fields, dossier: fields, state: null });
    const edited = { name: "Casa Exemplo 2", address: "Rua B, 20", checkout_instructions: "Louça lavada", airbnb_guest_count: 5, checkin_time: "16:00", maps_url: "https://maps.app/y" };
    const r = read({ listing: fields, dossier: edited, state: seed.state });
    expect(r.patch).toEqual({});
    expect(r.held.sort()).toEqual(Object.keys(fields).sort());
  });

  it("mesma informação em formatos diferentes não é diferença nem edição", () => {
    expect(canon("15:00:00")).toBe(canon("15:00"));
    expect(canon(" Rua A \r\n")).toBe(canon("Rua A"));
    expect(canon({ b: 1, a: [2, { d: 1, c: 2 }] })).toBe(canon({ a: [2, { c: 2, d: 1 }], b: 1 }));
    const r = read({ listing: { checkin_time: "15:00" }, dossier: { checkin_time: "15:00:00" }, state: null });
    expect(r.patch).toEqual({});
    expect(r.held).toEqual([]);
  });

  it("senha: a diferença é registrada sem guardar o valor do anúncio", () => {
    const seed = read({ listing: { wifi_password: "antiga123" }, dossier: { wifi_password: "antiga123" }, state: null });
    const r = read({ listing: { wifi_password: "antiga123" }, dossier: { wifi_password: "nova456" }, state: seed.state });
    expect(r.held).toEqual(["wifi_password"]);
    expect(JSON.stringify(r.state)).not.toContain("antiga123");
    expect(JSON.stringify(r.state)).not.toContain("nova456");
  });

  it("par inseparável: latitude mantida no Dossiê mantém a longitude", () => {
    const seed = read({ listing: { lat: -25.5, lng: -54.5 }, dossier: { lat: -25.5, lng: -54.5 }, state: null });
    // o Dossiê corrigiu a latitude; o anúncio mudou só a longitude
    const r = read({ listing: { lat: -25.5, lng: -54.9 }, dossier: { lat: -25.7, lng: -54.5 }, state: seed.state });
    expect(r.patch).toEqual({});
    expect(r.held.sort()).toEqual(["lat", "lng"]);
  });

  it("\"usar o do Airbnb\" aplica o valor do anúncio e encerra a diferença", () => {
    const seed = read({ listing: { wifi_ssid: "RedeAntiga" }, dossier: { wifi_ssid: "RedeAntiga" }, state: null });
    const held = read({ listing: { wifi_ssid: "RedeAntiga" }, dossier: { wifi_ssid: "Pousada" }, state: seed.state });
    const r = read({ listing: { wifi_ssid: "RedeAntiga" }, dossier: { wifi_ssid: "Pousada" }, state: held.state, accept: ["wifi_ssid"] });
    expect(r.patch).toEqual({ wifi_ssid: "RedeAntiga" });
    expect(heldColumns(r.state)).toEqual([]);
  });

  it("recusa do Airbnb a um envio nosso devolve o valor do anúncio, mas não desfaz uma diferença já mantida", () => {
    const seed = read({ listing: { checkin_time: "15:00" }, dossier: { checkin_time: "15:00" }, state: null });
    const restore = read({ listing: { checkin_time: "15:00" }, dossier: { checkin_time: "15:30" }, state: seed.state, sovereign: ["checkin_time"] });
    expect(restore.patch).toEqual({ checkin_time: "15:00" });
    const held = read({ listing: { wifi_ssid: "RedeAntiga" }, dossier: { wifi_ssid: "Pousada" }, state: read({ listing: { wifi_ssid: "RedeAntiga" }, dossier: { wifi_ssid: "RedeAntiga" }, state: null }).state });
    const kept = read({ listing: { wifi_ssid: "RedeAntiga" }, dossier: { wifi_ssid: "Pousada" }, state: held.state, sovereign: ["wifi_ssid"] });
    expect(kept.patch).toEqual({});
  });

  it("primeira leitura com a regra nova: imóvel editado depois da última sincronização fica com o Dossiê", () => {
    const edited = read({ listing: { wifi_ssid: "RedeAntiga" }, dossier: { wifi_ssid: "Pousada" }, state: null, bootstrapHold: true });
    expect(edited.patch).toEqual({});
    expect(edited.held).toEqual(["wifi_ssid"]);
    // não há prova de qual lado mudou: fica para conferir
    expect(heldColumns(edited.state)[0]).toMatchObject({ amb: true });
    const untouched = read({ listing: { wifi_ssid: "RedeAntiga" }, dossier: { wifi_ssid: "Pousada" }, state: null });
    expect(untouched.patch).toEqual({ wifi_ssid: "RedeAntiga" });
  });

  it("sem conseguir ler o que foi visto antes, o Dossiê não é sobrescrito", () => {
    const r = read({ listing: { wifi_ssid: "RedeAntiga" }, dossier: { wifi_ssid: "Pousada" }, state: null, stateUnreadable: true });
    expect(r.patch).toEqual({});
  });

  it("campo que a leitura não trouxe não mexe na diferença já registrada", () => {
    const seed = read({ listing: { wifi_ssid: "RedeAntiga" }, dossier: { wifi_ssid: "RedeAntiga" }, state: null });
    const held = read({ listing: { wifi_ssid: "RedeAntiga" }, dossier: { wifi_ssid: "Pousada" }, state: seed.state });
    // leitura só das configurações (sem os dados do anfitrião)
    const partial = read({ listing: { checkin_time: "15:00" }, dossier: { checkin_time: "15:00", wifi_ssid: "Pousada" }, state: held.state });
    expect(heldColumns(partial.state).map((h) => h.column)).toEqual(["wifi_ssid"]);
    const next = read({ listing: { wifi_ssid: "RedeAntiga" }, dossier: { wifi_ssid: "Pousada" }, state: partial.state });
    expect(next.patch).toEqual({});
  });

  it("a cópia do canal, montada de outro jeito, não conta como mudança do anúncio e não desfaz a edição do Dossiê", () => {
    const full = { airbnb_house_rules: "Sem festas\n\nOrientações do anfitrião:\nTire os sapatos" };
    const copy = { airbnb_house_rules: "Sem festas" };
    const seed = read({ listing: full, dossier: full, state: null });
    const semEdicao = read({ listing: copy, dossier: full, state: seed.state, source: "channel" });
    expect(semEdicao.patch).toEqual({});
    expect(semEdicao.held).toEqual([]);
    const mine = { airbnb_house_rules: "Regras novas" };
    const held = read({ listing: full, dossier: mine, state: semEdicao.state });
    const viaCopy = read({ listing: copy, dossier: mine, state: held.state, source: "channel" });
    const viaFull = read({ listing: full, dossier: mine, state: viaCopy.state });
    for (const r of [held, viaCopy, viaFull]) {
      expect(r.patch).toEqual({});
      expect(r.held).toEqual(["airbnb_house_rules"]);
    }
  });

  it("a cópia do canal que muda de verdade entra no Dossiê", () => {
    const seed = read({ listing: { checkin_time: "15:00" }, dossier: { checkin_time: "15:00" }, state: null, source: "channel" });
    const r = read({ listing: { checkin_time: "16:00" }, dossier: { checkin_time: "15:00" }, state: seed.state, source: "channel" });
    expect(r.patch).toEqual({ checkin_time: "16:00" });
  });

  it("ordem trocada pelo Airbnb (descrição, comodidades, cômodos) não é diferença nem mudança do anúncio", () => {
    const a = { airbnb_description_full: "Casa ampla.\n\nPerto do centro.", airbnb_amenities: [{ name: "Wi-Fi", available: true }, { name: "Piscina", available: true }], airbnb_rooms_beds: [{ room: "Quarto", beds: "1" }, { room: "Sala", beds: "0" }] };
    const b = { airbnb_description_full: "Perto do centro.\n\nCasa ampla.", airbnb_amenities: [...a.airbnb_amenities].reverse(), airbnb_rooms_beds: [...a.airbnb_rooms_beds].reverse() };
    const first = read({ listing: b, dossier: a, state: null, bootstrapHold: true });
    expect(first.held).toEqual([]);
    expect(first.patch).toEqual({}); // não regrava só para trocar a ordem
    // e uma edição da equipe não é desfeita porque o Airbnb trocou a ordem na leitura seguinte
    const edited = { ...a, airbnb_description_full: "Casa ampla e reformada.\n\nPerto do centro." };
    const held = read({ listing: a, dossier: edited, state: first.state });
    const shuffled = read({ listing: b, dossier: edited, state: held.state });
    expect(shuffled.patch).toEqual({});
    expect(shuffled.held).toEqual(["airbnb_description_full"]);
    expect(canonOf("name", "B\n\nA")).not.toBe(canonOf("name", "A\n\nB"));
  });

  describe("impressões gravadas no formato antigo (a ordem contava)", () => {
    const COL = "airbnb_description_full";
    const LISTING = "Perto do centro.\n\nCasa ampla.";
    const old = (dossier: string, extra: object = {}): SyncState => ({ v: 2, listingId: "123456", at: NOW, cols: { [COL]: { l: oldFingerprint(LISTING), d: oldFingerprint(dossier), ...extra } } });
    const held = { held: { since: NOW, amb: true as const } };

    it.each([
      ["um parágrafo só", "Texto novo da equipe."],
      ["parágrafos já em ordem alfabética", "A equipe escreveu.\n\nZona turística."],
      ["parágrafos fora de ordem", "Zona turística.\n\nA equipe escreveu."],
    ])("edição mantida da equipe não é apagada, em nenhuma fonte: %s", (_n, mine) => {
      for (const extra of [held, { ...held, lc: oldFingerprint(LISTING) }, {}]) {
        for (const source of ["full", "channel"] as const) {
          const first = read({ listing: { [COL]: LISTING }, dossier: { [COL]: mine }, state: old(mine, extra), source, now: LATER });
          expect(first.patch).toEqual({});
          expect(heldColumns(first.state)[0]).toMatchObject({ column: COL, amb: true, since: "held" in extra ? NOW : LATER });
          // e continua mantida nas leituras seguintes, na mesma fonte e na outra
          for (const next of ["channel", "full"] as const) {
            const r = read({ listing: { [COL]: "Casa ampla.\n\nPerto do centro." }, dossier: { [COL]: mine }, state: first.state, source: next });
            expect(r.patch).toEqual({});
            expect(r.held).toEqual([COL]);
          }
        }
      }
    });

    it("diferença falsa, com os dois lados equivalentes, se encerra sem regravar", () => {
      const mine = "Casa ampla.\n \n\nPerto do centro."; // também com separação de parágrafos diferente
      const r = read({ listing: { [COL]: LISTING }, dossier: { [COL]: mine }, state: old(mine, held) });
      expect(r.patch).toEqual({});
      expect(heldColumns(r.state)).toEqual([]);
    });

    it("depois de refeita, a impressão volta a reconhecer a mudança do anúncio", () => {
      const seed = read({ listing: { [COL]: LISTING }, dossier: { [COL]: LISTING }, state: old(LISTING) });
      const r = read({ listing: { [COL]: "Casa reformada." }, dossier: { [COL]: LISTING }, state: seed.state });
      expect(r.patch).toEqual({ [COL]: "Casa reformada." });
    });

    it("os outros campos seguem comparáveis", () => {
      const state: SyncState = { v: 2, listingId: "123456", at: NOW, cols: { ...old("x").cols, wifi_ssid: { l: oldFingerprint("RedeAntiga"), d: oldFingerprint("RedeAntiga") } } };
      expect(read({ listing: { wifi_ssid: "Casa5G" }, dossier: { wifi_ssid: "RedeAntiga" }, state }).patch).toEqual({ wifi_ssid: "Casa5G" });
      expect(heldColumns(read({ listing: { wifi_ssid: "RedeAntiga" }, dossier: { wifi_ssid: "RedeNova" }, state }).state)).toEqual([{ column: "wifi_ssid", since: NOW, lv: "RedeAntiga" }]);
    });
  });

  it("a leitura completa vê o campo pela primeira vez, já diferente do Dossiê: fica para conferir", () => {
    const seed = read({ listing: { name: "Studio A" }, dossier: { name: "Studio A" }, state: null, source: "channel" });
    const r = read({ listing: { name: "Studio B" }, dossier: { name: "Studio A" }, state: seed.state });
    expect(r.patch).toEqual({});
    expect(heldColumns(r.state)[0]).toMatchObject({ column: "name", amb: true });
  });

  it("nota e link do anúncio são do próprio Airbnb: sem leitura anterior, entram", () => {
    const listing = { airbnb_rating: 4.9, airbnb_listing_url: "https://www.airbnb.com.br/rooms/2" };
    const r = read({ listing, dossier: { airbnb_rating: 4.8, airbnb_listing_url: "https://www.airbnb.com.br/rooms/1" }, state: null, bootstrapHold: true });
    expect(r.patch).toEqual(listing);
  });

  it("texto que pode trazer código de acesso não é guardado na diferença", () => {
    const seed = read({ listing: { checkin_instructions: "Cofre 7788" }, dossier: { checkin_instructions: "Cofre 7788" }, state: null });
    const r = read({ listing: { checkin_instructions: "Cofre 7788" }, dossier: { checkin_instructions: "Cofre 9876" }, state: seed.state });
    expect(r.held).toEqual(["checkin_instructions"]);
    expect(JSON.stringify(r.state)).not.toMatch(/7788|9876/);
  });
});

describe("atalho para o Airbnb e aviso", () => {
  it("abre a tela do campo no editor de anúncios; sem anúncio numérico não há atalho", () => {
    expect(airbnbEditorUrl("861064410587298479", "wifi_ssid")).toBe("https://www.airbnb.com.br/hosting/listings/editor/861064410587298479/arrival/wifi-details");
    expect(airbnbEditorUrl("861064410587298479", "campo_novo")).toBe("https://www.airbnb.com.br/hosting/listings/editor/861064410587298479/details");
    expect(airbnbEditorUrl("", "wifi_ssid")).toBeNull();
    expect(airbnbEditorUrl("abc", "wifi_ssid")).toBeNull();
  });

  it("todo campo tem nome; desconhecido recebe um nome genérico", () => {
    expect(divergenceLabel("wifi_password")).toBe("Senha do Wi-Fi");
    expect(divergenceLabel("campo_novo")).toBe("Informação do anúncio");
  });

  it("texto do aviso concorda em número", () => {
    expect(divergenceBannerMessage(1, 1)).toContain("1 informação diferente do Airbnb em 1 imóvel");
    expect(divergenceBannerMessage(1, 1)).not.toMatch(/mais recente/);
    expect(divergenceBannerMessage(3, 7)).toContain("7 informações diferentes do Airbnb em 3 imóveis");
  });
});
