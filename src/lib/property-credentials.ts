/**
 * Regras puras do cofre de credenciais (Fase 45, 12/12/2026), usadas pela janela "Credenciais rápidas"
 * e pela função de servidor `savePropertyAccess`.
 *
 * O método de entrada não tem coluna própria: o nome vai para `lock_label` (linha "Ponto da porta" do
 * Dossiê) só quando ela está vazia ou já guarda um destes métodos, para nunca apagar um nome escrito
 * pela equipe. `access_mode` (enum public | pin) só SOBE para "pin" quando o método usa código; nunca
 * é rebaixado para "public" aqui, para não expor um código já cadastrado fora da janela de check-in (D9).
 */
export const ACCESS_METHODS = [
  { id: "fechadura_digital", label: "Fechadura Digital / Teclado Numérico", usesCode: true },
  { id: "lockbox", label: "Cofre de Chaves (Lockbox)", usesCode: true },
  { id: "portaria", label: "Portaria 24 Horas", usesCode: false },
  { id: "presencial", label: "Entrega Presencial / Pessoal", usesCode: false },
] as const;

export type AccessMethodId = (typeof ACCESS_METHODS)[number]["id"];

const norm = (s: string) => s.trim().toLowerCase();

/** Método salvo antes por esta janela (pelo nome em `lock_label`); outro texto = nenhum. */
export function methodFromLockLabel(label: string | null | undefined): AccessMethodId | null {
  if (!label) return null;
  return ACCESS_METHODS.find((m) => norm(m.label) === norm(label))?.id ?? null;
}

/** Só grava o método em `lock_label` quando ele está vazio ou já é um dos métodos. */
export function shouldWriteLockLabel(current: string | null | undefined): boolean {
  return !current || !current.trim() || methodFromLockLabel(current) !== null;
}

/** Método com código ⇒ "pin"; sem código mantém o modo atual (nunca rebaixa). */
export function accessModeForMethod(method: AccessMethodId, current: string | null | undefined): string {
  const m = ACCESS_METHODS.find((x) => x.id === method);
  if (m?.usesCode) return "pin";
  return current === "pin" || current === "public" ? current : "pin";
}

/** Imóvel sem nenhum dos três dados de chegada (código da porta, do portão e senha do Wi-Fi). */
export function lacksArrivalCredentials(p: {
  lock_code?: string | null;
  gate_code?: string | null;
  wifi_password?: string | null;
}): boolean {
  const empty = (v: string | null | undefined) => !v || !v.trim();
  return empty(p.lock_code) && empty(p.gate_code) && empty(p.wifi_password);
}

/** Texto do aviso no painel (plural/singular). */
export function missingCredentialsMessage(n: number): string {
  return n === 1
    ? "1 imóvel conectado ainda não possui código de acesso ou Wi-Fi cadastrados. O Guia Digital e a IA não poderão orientar o hóspede sem essas informações."
    : `${n} imóveis conectados ainda não possuem código de acesso ou Wi-Fi cadastrados. O Guia Digital e a IA não poderão orientar o hóspede sem essas informações.`;
}
