/**
 * A nota do card diz que o check-in está em ESPERA (limpeza ou saída anterior aberta) e quem o reconheceu. Sem banco e
 * sem servidor: usada por quem grava, por quem libera e por quem lê o card.
 */
import { partsInTZ, zonedTimeToUtc } from "@/lib/property-timezone";

export const HOST_CHECKIN_STANDBY_NOTE = "Check-in confirmado pelo anfitrião — aguardando a limpeza do imóvel";

const AI_HEAD = "Entrada reconhecida pela IA às ";
const AI_TAIL = " — aguardando a limpeza do imóvel";
/** Filtro de consulta das notas da IA (o formato exato é conferido na liberação). */
export const AI_STANDBY_LIKE = `${AI_HEAD}%`;
const AI_WHEN = /^(\d{2}):(\d{2}) de (\d{2})\/(\d{2})\/(\d{4})$/;
/** Lê a nota que o próprio código escreveu: começo e fim exatos, com a hora no meio. */
const aiWhen = (note: string) =>
  note.startsWith(AI_HEAD) && note.endsWith(AI_TAIL) ? AI_WHEN.exec(note.slice(AI_HEAD.length, -AI_TAIL.length)) : null;
const two = (n: number) => String(n).padStart(2, "0");

/** A hora do reconhecimento fica na própria nota, no fuso do imóvel: some junto com a espera quando ela é desfeita. */
export function aiStandbyNote(recognizedAt: Date, timezone: string): string {
  const p = partsInTZ(recognizedAt, timezone);
  return `${AI_HEAD}${two(p.h)}:${two(p.mi)} de ${two(p.d)}/${two(p.mo)}/${p.y}${AI_TAIL}`;
}

export function standbyOf(note: string | null | undefined): "ai" | "host" | null {
  if (note === HOST_CHECKIN_STANDBY_NOTE) return "host";
  return note && aiWhen(note) ? "ai" : null;
}

export function recognizedAtOf(note: string, timezone: string): Date | null {
  const m = aiWhen(note);
  if (!m) return null;
  const [h, mi, d, mo, y] = m.slice(1).map(Number) as [number, number, number, number, number];
  const at = new Date(zonedTimeToUtc(y, mo, d, h, mi, timezone));
  return Number.isFinite(at.getTime()) ? at : null;
}
