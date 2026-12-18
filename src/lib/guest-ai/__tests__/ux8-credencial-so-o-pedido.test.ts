/**
 * UX-8 · regressão do "dado sensível sem necessidade" (18/12/2026). Dados SINTÉTICOS (nenhum valor real).
 * Critério do titular: a IA entende a NECESSIDADE REAL do momento (nem sempre igual ao pedido literal) e não despeja
 * informação desnecessária. A frase do marcador expressa a necessidade que a IA decidiu atender; a mensagem do hóspede
 * desempata quando a frase é neutra; palavras soltas em outras frases da resposta não ampliam a entrega.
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

describe("UX-8 · limites da frase do marcador (parecer do GPT)", () => {
  const w = (guest: string, reply: string) => out(guest, reply);
  it("'chave de segurança da rede' é Wi-Fi, não chave física", () => only(w("wifi?", "A chave de segurança da rede é [[CREDENCIAIS]]"), [WIFI]));
  it("travessão encerra a frase", () => only(w("wifi?", "A senha do Wi-Fi é [[CREDENCIAIS]] — para entrar, use a porta."), [WIFI]));
  it("ponto e vírgula encerra a frase", () => only(w("wifi?", "Senha do Wi-Fi: [[CREDENCIAIS]]; para abrir o portão, me avise"), [WIFI]));
  it("o que está entre parênteses é aparte", () => only(w("wifi?", "Senha do Wi-Fi: [[CREDENCIAIS]] (a porta usa fechadura eletrônica)"), [WIFI]));
  it("o aparte também não vale ANTES do marcador", () => only(w("wifi?", "(a porta é eletrônica) A senha do Wi-Fi é [[CREDENCIAIS]]"), [WIFI]));
  it("vírgula NÃO encerra: a IA dizendo que entrega a porta junto é a necessidade dela", () =>
    only(w("wifi?", "A senha do Wi-Fi é [[CREDENCIAIS]], e o código da porta fica no mesmo bloco"), [LOCK, GATE, PIN, WIFI]));
  it("'porta de rede' com Wi-Fi na frase: limitação conhecida (conta como ponto de entrada)", () =>
    only(w("wifi?", "A porta de rede está ligada e a senha do Wi-Fi é [[CREDENCIAIS]]"), [LOCK, GATE, PIN, WIFI]));
});

describe("UX-8 · credenciais extras só pela necessidade (frase do marcador ou, se neutra, mensagem do hóspede)", () => {
  const C2: GuestCredentials = { ...CREDS, extras: [{ label: "Alarme da garagem", value: "AL-0006" }] };
  const o = (guest: string, reply: string) => applyCredentials(reply, C2, { guestText: guest, surface: "airbnb" }).text;
  it("extra citado em OUTRA frase da resposta não entra", () => {
    expect(o("Qual a senha do wifi?", "Sobre a garagem eu aviso depois. Senha do Wi-Fi: [[CREDENCIAIS]]")).not.toContain("AL-0006");
  });
  it("extra citado depois do marcador, em outra frase, não entra", () => {
    expect(o("Qual a senha do wifi?", "Senha do Wi-Fi: [[CREDENCIAIS]]. O alarme da garagem eu explico depois.")).not.toContain("AL-0006");
  });
  it("extra citado na frase do marcador entra", () => {
    expect(o("oi", "Para desarmar o alarme da garagem use [[CREDENCIAIS]]")).toContain("AL-0006");
  });
  it("frase neutra e hóspede citou o alarme: entra", () => {
    expect(o("Como desarmo o alarme da garagem?", "Aqui está: [[CREDENCIAIS]]")).toContain("AL-0006");
  });
  it("palavra que apenas CONTÉM o termo não casa", () => {
    expect(o("Aqui só tem desalarmes hoje", "Aqui está: [[CREDENCIAIS]]")).not.toContain("AL-0006");
  });
  it("flexão que começa pelo termo casa (alarmes)", () => {
    expect(o("Como desligo os alarmes da garagem?", "Segue: [[CREDENCIAIS]]")).toContain("AL-0006");
  });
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
