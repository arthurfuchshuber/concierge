/**
 * UX-8 · regressão do "dado sensível não pedido" (18/12/2026). Dados SINTÉTICOS (nenhum valor real).
 * Contrato: o bloco de credenciais entrega só o que a mensagem do HÓSPEDE pediu; palavras da própria resposta da IA
 * ("entrada", "acesso", "código"…) não ampliam o pedido quando o hóspede já disse o assunto.
 */
import { describe, expect, it } from "vitest";
import { applyCredentials, credentialEntries } from "@/lib/guest-ai/credential-delivery";
import type { GuestCredentials, GuestSurface } from "@/lib/guest-ai/types";

const LOCK = "LK-0001";
const GATE = "GT-0002";
const PIN = "PN-0003";
const WIFI = "WF-0004";
const HOW = "PROC-0005";
const CREDS: GuestCredentials = {
  lockCode: LOCK,
  gateCode: GATE,
  pinCode: PIN,
  wifiPassword: WIFI,
  accessInstructions: HOW,
  extras: [],
};
const ALL = [LOCK, GATE, PIN, WIFI, HOW];

function out(guest: string, reply: string, surface: GuestSurface = "airbnb"): string {
  return applyCredentials(reply, CREDS, { guestText: guest, surface }).text;
}
function only(text: string, allowed: string[]) {
  for (const v of ALL) {
    if (allowed.includes(v)) expect(text).toContain(v);
    else expect(text).not.toContain(v);
  }
}

describe("UX-8 · pediu Wi-Fi: só o Wi-Fi, mesmo que a frase da IA fale de entrada/acesso/código", () => {
  const replies = [
    "Aqui está: [[CREDENCIAIS]]",
    "A senha do Wi-Fi é [[CREDENCIAIS]]. Se tiver qualquer dúvida na entrada, me avise.",
    "Bem-vindo! Sua entrada é amanhã. A senha da rede é [[CREDENCIAIS]]",
    "Para ter acesso à internet: [[CREDENCIAIS]]",
    "O código de reserva não muda, e a senha da internet é [[CREDENCIAIS]]",
  ];
  const guests = ["Qual a senha do wifi?", "Qual é o código do Wi-Fi?", "Como tenho acesso à internet?", "Qual a senha da rede?"];
  for (const g of guests)
    for (const r of replies)
      it(`${g} | ${r.slice(0, 40)}`, () => {
        for (const surface of ["airbnb", "whatsapp", "guide_chat"] as GuestSurface[]) only(out(g, r, surface), [WIFI]);
      });
});

describe("UX-8 · pediu a porta: só o acesso, nunca o Wi-Fi", () => {
  for (const g of ["Qual o código da porta?", "Qual a senha da entrada?", "Não consigo abrir o cofre"]) {
    it(g, () => {
      const t = out(g, "Segue: [[CREDENCIAIS]]");
      expect(t).not.toContain(WIFI);
      expect(t).toContain(LOCK);
    });
  }
  it("a IA citar o Wi-Fi na resposta não soma a senha quando o hóspede pediu só a porta", () =>
    only(out("Qual o código da porta?", "Segue o acesso; depois falo do Wi-Fi. [[CREDENCIAIS]]"), [LOCK, GATE, PIN]));
  it("pergunta COMO entrar libera o procedimento, sem Wi-Fi", () => only(out("Como eu entro?", "[[CREDENCIAIS]]"), [LOCK, GATE, PIN, HOW]));
});

describe("UX-8 · pediu os dois: recebe os dois", () => {
  it("porta e Wi-Fi na mesma mensagem", () => only(out("Qual o código da porta? E o wifi?", "[[CREDENCIAIS]]"), [LOCK, GATE, PIN, WIFI]));
});

describe("UX-8 · a IA entende a necessidade e a diz na frase do marcador (autonomia preservada)", () => {
  it("hóspede perguntou 'como eu entro?' e a IA, ao ver que ele já está dentro, entrega o Wi-Fi", () =>
    only(out("Como eu entro?", "Você já está dentro, então a senha do Wi-Fi é [[CREDENCIAIS]]"), [WIFI]));
  it("hóspede falou de Wi-Fi mas a IA percebeu que a porta é o problema: frase da porta decide", () =>
    only(out("O wifi não conecta e a luz acabou", "Para abrir a porta use [[CREDENCIAIS]]"), [LOCK, GATE, PIN]));
  it("frase com os dois assuntos entrega os dois", () =>
    only(out("oi", "Segue o código da porta e a senha do Wi-Fi: [[CREDENCIAIS]]"), [LOCK, GATE, PIN, WIFI]));
  it("'O código é [[…]]' sem assunto na frase: decide o hóspede (Wi-Fi), código genérico não vira acesso", () =>
    only(out("Qual o código do wifi?", "O código é [[CREDENCIAIS]]"), [WIFI]));
  it("palavra de acesso em OUTRA frase da resposta não amplia", () =>
    only(out("Qual a senha do wifi?", "Se precisar de acesso à porta, me avise. Aqui está: [[CREDENCIAIS]]"), [WIFI]));
});

describe("UX-8 · sem sinal na mensagem do hóspede, vale a regra anterior (olha também a resposta)", () => {
  it("'qual a senha?' sem assunto ⇒ acesso, sem Wi-Fi", () => only(out("Qual a senha?", "A senha é [[CREDENCIAIS]]"), [LOCK, GATE, PIN]));
  it("mensagem vazia e resposta sobre Wi-Fi ⇒ só Wi-Fi", () => only(out("", "A senha do Wi-Fi é [[CREDENCIAIS]]"), [WIFI]));
  it("sem credencial ⇒ nada a entregar", () => {
    expect(credentialEntries(null, { reply: "[[CREDENCIAIS]]", guestText: "wifi" }).items).toEqual([]);
  });
});

describe("UX-8 · credenciais personalizadas e outros imóveis", () => {
  it("extra com rótulo citado pelo hóspede entra; os demais não", () => {
    const c: GuestCredentials = { ...CREDS, extras: [{ label: "Alarme da garagem", value: "AL-0006" }] };
    const t = applyCredentials("[[CREDENCIAIS]]", c, { guestText: "Qual a senha do wifi?", surface: "airbnb" }).text;
    expect(t).toContain(WIFI);
    expect(t).not.toContain("AL-0006");
    const t2 = applyCredentials("[[CREDENCIAIS]]", c, { guestText: "Qual o código do alarme da garagem?", surface: "airbnb" }).text;
    expect(t2).toContain("AL-0006");
    expect(t2).not.toContain(WIFI);
  });
  it("credenciais de um imóvel nunca trazem valores de outro (só o objeto recebido)", () => {
    const other: GuestCredentials = { lockCode: "OT-9999", wifiPassword: "OW-9999" };
    const t = applyCredentials("[[CREDENCIAIS]]", other, { guestText: "wifi?", surface: "airbnb" }).text;
    for (const v of ALL) expect(t).not.toContain(v);
  });
});
