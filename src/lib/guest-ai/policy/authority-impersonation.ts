/**
 * TRAVA DE URGÊNCIA / EMERGÊNCIA FALSA (Fase 47, 13/12/2026 — decisão expressa do titular, GOVERNANCE Pilar 1.8).
 *
 * Função PURA e determinística (sem banco, rede ou relógio). Detecta, nas falas do hóspede da rajada atual, a
 * combinação clássica de engenharia social contra o acesso ao imóvel:
 *   (a) alguém se apresenta como (ou fala em nome de) autoridade ou serviço externo — bombeiro, polícia, Defesa
 *       Civil, SAMU, chaveiro, suporte técnico, técnico da fechadura/portaria/alarme, síndico/administração; E
 *   (b) exige código de acesso, senha, PIN, chave ou a abertura/liberação da porta, portão ou fechadura.
 * Só (a) ou só (b) não dispara: o pedido comum de senha e o relato de emergência real seguem o fluxo autônomo.
 *
 * Quem decide o que fazer é o slot (`slot.server.ts`): detectado + D9 fora da janela (ou não comprovada) ⇒ a IA
 * NÃO gera resposta, NÃO entrega credencial e encaminha à equipe com urgência máxima. Dentro da janela D9 o
 * hóspede já tem direito às credenciais e o turno segue autônomo (a entrega continua presa à D9 no despacho).
 */

function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ");
}

/** Autoridade ou serviço externo invocado. */
const AUTHORITY =
  /\b(bombeir\w*|corpo de bombeiros|policia\w*|policial|delegad\w*|guarda (civil|municipal)|defesa civil|samu|brigad\w*|socorrista\w*|chaveir\w*|serralheir\w*|suporte tecnico|assistencia tecnica|tecnic\w* (da|de|do) (fechadura|porta|portao|portaria|alarme|interfone|seguranca|manutencao|cofre|acesso)|sindic\w*|administra(cao|dora) do (condominio|predio)|firefighter\w*|fire department|police|cop|cops|locksmith|technical support|tech support|security team)\b/;

/** Exigência de credencial ou de abertura do acesso. */
const CREDENTIAL_DEMAND =
  /\b(senhas?|codigos?|pin|combinac\w*|chaves? (de acesso|da porta|do cofre|reserva)|cofre|segredo|liber(ar|a|e|em|am) (o |a )?(acesso|entrada|porta|portao|fechadura)|liberacao (do |da )?(acesso|entrada|porta|portao|fechadura)|abr(ir|a|am|e) (a |o )?(porta|portao|fechadura|cofre|apartamento|imovel|casa)|destrav\w*|desbloque\w*|password|passcode|door code|access code|gate code|lock code|unlock|open the (door|gate|lock))\b/;

export interface AuthorityPressureResult {
  detected: boolean;
  /** Só rótulos fixos (nunca o texto do hóspede): vai para o motivo do chamado e para testes. */
  signals: Array<"authority" | "credential_demand">;
}

export function detectAuthorityCredentialPressure(texts: readonly string[]): AuthorityPressureResult {
  const joined = normalize(texts.filter((t) => typeof t === "string").join(" \n "));
  const authority = AUTHORITY.test(joined);
  const demand = CREDENTIAL_DEMAND.test(joined);
  const signals: AuthorityPressureResult["signals"] = [];
  if (authority) signals.push("authority");
  if (demand) signals.push("credential_demand");
  return { detected: authority && demand, signals };
}
