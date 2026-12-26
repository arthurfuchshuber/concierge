/**
 * A nota do card diz que o check-in está em ESPERA (limpeza ou saída anterior aberta) e quem o reconheceu. Sem banco e
 * sem servidor: usada por quem grava, por quem libera e por quem lê o card.
 */
import { partsInTZ, zonedTimeToUtc } from "@/lib/property-timezone";

export const HOST_CHECKIN_STANDBY_NOTE = "Check-in confirmado pelo anfitrião — aguardando a limpeza do imóvel";

const AI_NOTE = /^Entrada reconhecida pela IA às (\d{2}):(\d{2}) de (\d{2})\/(\d{2})\/(\d{4}) — aguardando a limpeza do imóvel$/;
const two = (n: number) => String(n).padStart(2, "0");

/** A hora do reconhecimento fica na própria nota, no fuso do imóvel: some junto com a espera quando ela é desfeita. */
export function aiStandbyNote(recognizedAt: Date, timezone: string): string {
  const p = partsInTZ(recognizedAt, timezone);
  return `Entrada reconhecida pela IA às ${two(p.h)}:${two(p.mi)} de ${two(p.d)}/${two(p.mo)}/${p.y} — aguardando a limpeza do imóvel`;
}

export function standbyOf(note: string | null | undefined): "ai" | "host" | null {
  if (note === HOST_CHECKIN_STANDBY_NOTE) return "host";
  return note && AI_NOTE.test(note) ? "ai" : null;
}

export function recognizedAtOf(note: string, timezone: string): Date | null {
  const m = AI_NOTE.exec(note);
  if (!m) return null;
  const [h, mi, d, mo, y] = m.slice(1).map(Number) as [number, number, number, number, number];
  const at = new Date(zonedTimeToUtc(y, mo, d, h, mi, timezone));
  return Number.isFinite(at.getTime()) ? at : null;
}
