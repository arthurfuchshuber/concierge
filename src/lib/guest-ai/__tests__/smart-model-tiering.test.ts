/**
 * ROTEAMENTO POR CRITICIDADE (02/12/2026, diretiva do titular). Rotina ⇒ Gemini Flash; incidente, segurança, dano
 * ou atrito sério ⇒ GPT-6 Astra (com o Flash em paralelo pela corrida protegida). `GUEST_AI_MODEL` válido manda
 * sempre. A leitura é do texto do HÓSPEDE, nunca do prompt composto.
 */
import { describe, expect, it } from "vitest";
import { GUEST_AI_DEFAULT_MODEL, GUEST_AI_RESERVE_MODEL } from "@/lib/guest-ai/orchestrator/contracts";
import { isCriticalGuestText, selectTurnModel } from "@/lib/guest-ai/turn/contracts";
import { currentGuestText } from "@/lib/guest-ai/turn/generate.server";

const FLASH = GUEST_AI_RESERVE_MODEL;
const ASTRA = GUEST_AI_DEFAULT_MODEL;

describe("rotina ⇒ Gemini Flash", () => {
  for (const t of [
    "Qual é a senha do Wi-Fi?",
    "Que horas é o check-in?",
    "Pode me indicar um restaurante perto?",
    "Vai chover amanhã?",
    "Como funciona o processo de check-in?", // "processo" comum não é litígio
    "Tem um vazamento pequeno na pia da cozinha", // manutenção de conforto
    "Obrigado, foi tudo ótimo!",
  ])
    it(t, () => expect(selectTurnModel(t, {})).toBe(FLASH));
  it("sem texto ⇒ Flash", () => {
    expect(selectTurnModel(null, {})).toBe(FLASH);
    expect(selectTurnModel("", {})).toBe(FLASH);
  });
});

describe("criticidade ⇒ GPT-6 Astra", () => {
  for (const t of [
    "Deu um curto-circuito na tomada do quarto e saiu faísca",
    "Tem cheiro de gás forte na cozinha",
    "Vazamento grave no banheiro, está alagando tudo",
    "Meu filho se machucou, onde fica o hospital mais próximo?",
    "Arrombaram a porta e levaram minha mochila",
    "Vou entrar com um processo, isso é inaceitável",
    "Vou acionar o Procon e meu advogado",
    "Quero meu dinheiro de volta, isso é um golpe",
    "O apartamento está imundo, nojento. Vou cancelar a reserva",
    "LEVEI UM CHOQUE no chuveiro", // caixa e acento não importam
  ])
    it(t, () => {
      expect(isCriticalGuestText(t)).toBe(true);
      expect(selectTurnModel(t, {})).toBe(ASTRA);
    });
});

describe("variáveis", () => {
  it("GUEST_AI_MODEL válido sobrepõe a classificação, nos dois sentidos", () => {
    expect(selectTurnModel("Deu curto-circuito e saiu fumaça", { GUEST_AI_MODEL: FLASH })).toBe(FLASH);
    expect(selectTurnModel("Qual a senha do Wi-Fi?", { GUEST_AI_MODEL: ASTRA })).toBe(ASTRA);
  });
  it("GUEST_AI_MODEL fora do catálogo é ignorado (segue a classificação)", () => {
    expect(selectTurnModel("Qual a senha do Wi-Fi?", { GUEST_AI_MODEL: "nao/existe" })).toBe(FLASH);
    expect(selectTurnModel("Cheiro de gás na cozinha", { GUEST_AI_MODEL: "nao/existe" })).toBe(ASTRA);
  });
  it("GUEST_AI_MODEL_TIERING=off desliga o roteamento (fica o Flash)", () => {
    expect(selectTurnModel("Cheiro de gás na cozinha", { GUEST_AI_MODEL_TIERING: "off" })).toBe(FLASH);
  });
});

describe("texto do turno atual do hóspede", () => {
  const e = (speaker: string, text: string) => ({ speaker, text });
  it("só a rajada do hóspede no fim do histórico (nunca falas anteriores nem da equipe)", () => {
    const h = {
      status: "available",
      entries: [e("guest", "Teve um incêndio no prédio ano passado?"), e("ai", "Não tenho esse registro."), e("guest", "Ok"), e("guest", "Qual a senha do Wi-Fi?")],
    };
    expect(currentGuestText(h)).toBe("Ok\nQual a senha do Wi-Fi?");
    expect(selectTurnModel(currentGuestText(h), {})).toBe(FLASH);
  });
  it("histórico indisponível ou terminando em fala nossa ⇒ null (rotina)", () => {
    expect(currentGuestText(null)).toBeNull();
    expect(currentGuestText({ status: "unavailable" })).toBeNull();
    expect(currentGuestText({ status: "available", entries: [e("guest", "oi"), e("team", "olá")] })).toBeNull();
  });
});
