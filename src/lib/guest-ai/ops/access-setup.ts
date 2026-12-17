/**
 * M7.5.2 ACCESS-METHOD, ajuste 4 do parecer do GPT (17/12/2026). Política PURA.
 *
 * Imóvel com entrada AUTÔNOMA no anúncio oficial (fechadura eletrônica, teclado, cofre, portaria) e SEM código
 * cadastrado (`autonomous_unconfigured`) a até 24 h do check-in: a equipe precisa cadastrar o código antes da chegada.
 * Os bastidores abrem UMA pendência para a equipe (idempotente por reserva), sem handoff do hóspede e sem tirar a IA
 * da conversa (invariante de autonomia: a IA segue respondendo; o que falta é ação física da equipe).
 *
 * Nada aqui libera credencial nem muda a D9/D13: só decide se a pendência deve existir. Vetos: reserva ausente,
 * cancelada ou no-show, fase fora da pré-estadia (o hóspede já entrou ou já saiu) e o corte temporal (mais de 24 h
 * antes do check-in oficial, ou check-in sem horário comprovado).
 */
import type { AccessMethodResolution } from "@/lib/guest-ai/data/credentials.server";
import type { StayPhase } from "@/lib/guest-ai/types";

/** Título fixo: identifica a pendência da IA (dedupe por reserva) sem coluna nova. */
export const ACCESS_SETUP_TITLE = "Cadastrar o código de acesso antes da chegada";
/** Antecedência: a pendência só nasce a partir de 24 h antes do check-in oficial. */
export const ACCESS_SETUP_WINDOW_MS = 24 * 3600_000;

export const ACCESS_SETUP_REFUSALS = [
  "not_unconfigured",
  "no_reservation",
  "reservation_not_active",
  "not_pre_stay",
  "no_checkin_time",
  "too_early",
] as const;
export type AccessSetupRefusal = (typeof ACCESS_SETUP_REFUSALS)[number];

export interface AccessSetupTask {
  reservationId: string;
  /** Data local do check-in (prazo da pendência). */
  dueDate: string;
  title: string;
  description: string;
}

export type AccessSetupEvaluation = { ok: true; task: AccessSetupTask } | { ok: false; code: AccessSetupRefusal };

export interface AccessSetupInput {
  access: AccessMethodResolution | null | undefined;
  phase: StayPhase | null;
  stay: {
    reservationId: string;
    status: string | null;
    /** Instante absoluto do check-in oficial (ISO). */
    checkInAt: string | null;
    timezone: string | null;
  } | null;
  nowMs: number;
}

function localDate(iso: string, timezone: string | null): string {
  const d = new Date(iso);
  if (!timezone) return iso.slice(0, 10);
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  } catch {
    return iso.slice(0, 10);
  }
}

export function evaluateAccessSetupPending(input: AccessSetupInput): AccessSetupEvaluation {
  const fail = (code: AccessSetupRefusal): AccessSetupEvaluation => ({ ok: false, code });
  if (input.access?.method !== "autonomous_unconfigured") return fail("not_unconfigured");
  const s = input.stay;
  if (!s) return fail("no_reservation");
  const st = (s.status ?? "").toLowerCase();
  if (!st || st.includes("cancel") || st.includes("no_show") || st.includes("noshow")) return fail("reservation_not_active");
  if (input.phase !== "pre_stay") return fail("not_pre_stay");
  const at = s.checkInAt ? Date.parse(s.checkInAt) : NaN;
  if (!Number.isFinite(at)) return fail("no_checkin_time");
  if (input.nowMs < at - ACCESS_SETUP_WINDOW_MS) return fail("too_early");
  return {
    ok: true,
    task: {
      reservationId: s.reservationId,
      dueDate: localDate(s.checkInAt!, s.timezone),
      title: ACCESS_SETUP_TITLE,
      description:
        "O anúncio oficial diz que a entrada é autônoma (fechadura eletrônica, teclado, cofre ou portaria), mas o " +
        "código de acesso deste imóvel ainda não está cadastrado no sistema. Cadastre antes da chegada do hóspede " +
        "para a IA de atendimento poder enviar as instruções na hora certa. Pendência aberta pela IA, sem alterar a " +
        "conversa com o hóspede.",
    },
  };
}
