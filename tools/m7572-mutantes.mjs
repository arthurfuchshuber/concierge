// M7.5.72 — mutantes da entrada em espera pela limpeza anterior (o teste precisa FALHAR em cada um).
// Uso: node tools/m7572-mutantes.mjs [M-02]
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const W = "src/lib/host-milestone/standby.server.ts";
const A = "src/lib/guest-ai-ops-apply.server.ts";
const D = "src/lib/dashboard.functions.ts";
const E = "src/lib/guest-ai/ops/executor.server.ts";
const F = "src/lib/guest-silent-facts.ts";
const S = "src/lib/guest-silent-facts.server.ts";
const G = "src/lib/guest-ai/turn/generate.server.ts";
const O = "src/lib/guest-ai/data/ops-state.server.ts";
const TESTS = ["src/lib/__tests__/m7572-entrada-em-espera.test.ts", "src/lib/guest-ai/__tests__/turn-generate.test.ts"];
const MUTANTS = [
  ["M-01 qualquer recusa vira espera", A, 'hold && e instanceof (await import("@/lib/dashboard.functions")).PreviousStayOpenError', "hold"],
  ["M-02 a saída também entra em espera", A, 'deps.holdEntry && req.action === "checkin_done"', "deps.holdEntry"],
  ["M-03 sem conferir de novo depois de gravar a espera", A, 'state === "waiting" ? await releaseHeld() : null', "null"],
  ["M-04 em espera e livre, baixa pela hora de agora", A, "if (held) return held;", ""],
  ["M-05 o executor deixa de pedir a espera", E, "{ holdEntry: true }", "{}"],
  ["M-06 grava a espera sem exigir card pendente", W, '.eq("id", card.id).eq("status", "pending").is("done_at", null)', '.eq("id", card.id)'],
  ["M-07 grava a espera sem conferir a nota lida", W, '(card.note === null ? upd.is("note", null) : upd.eq("note", card.note))', "upd"],
  ["M-08 troca a espera que já existe", W, 'if (current && keep.includes(current)) return "kept";', ""],
  ["M-09 desfaz a espera do anfitrião", W, 'standbyOf(card.note) !== "ai" || ', ""],
  ["M-10 libera reserva cancelada", W, 'normalizeReservationStatus(stay.status) === "valid" &&', "true &&"],
  ["M-11 libera reserva de outro imóvel", W, "stay.property_id === propertyId &&", "true &&"],
  ["M-12 libera antes da data de entrada", W, "stay.checkin_date <= today", "true"],
  ["M-13 libera estadia terminada", W, "stay.checkout_date >= today", "true"],
  ["M-14 sem ler a reserva, desfaz", W, "if (res.error) continue;", ""],
  ["M-15 mexe na espera do anfitrião ao liberar", W, 'if (standbyOf(note) === "ai") await undoAiEntryHold', 'if (standbyOf(note)) await swapNote(admin, { id: "c1", note }, null); if (false) await undoAiEntryHold'],
  ["M-16 a baixa ignora a espera desfeita", W, "onlyIfNote: note, ", ""],
  ["M-17 perde a hora do reconhecimento", D, "opts?.doneAt?.toISOString() ?? nowIso", "nowIso"],
  ["M-18 conta como baixa o que outro já baixou", W, "if (out.alreadyDone) continue;", ""],
  ["M-19 a espera do anfitrião reabre card concluído", W, 'if (card.status !== "pending" || card.done_at) return "not_pending";', ""],
  ["M-20 limpeza não realizada não libera", D, "concluded_at: nowIso });\n    await releaseWaitingCheckins();\n    return", "concluded_at: nowIso });\n    return"],
  ["M-21 qualquer motivo do leitor desfaz (silêncio)", S, 'reading.reason === "reader_abstain_access_unresolved" && ', ""],
  ["M-22 chama o desfazer sem espera da IA", S, ' && state.cards?.checkin?.standby === "ai"', ""],
  ["M-23 qualquer motivo do leitor desfaz (resposta)", G, 'if (reading.reason === "reader_abstain_access_unresolved") await undoEntryHold(turn);', "await undoEntryHold(turn);"],
  ["M-24 lê a entrada com a espera do anfitrião", F, ' && state.cards.checkin?.standby !== "host"', ""],
  ["M-26 a espera sai com o código genérico da recusa", A, 'if (state === "waiting") return { ok: false, code: "entry_waiting_previous_stay" };', ""],
  ["M-27 a varredura mexe na espera do anfitrião", W, "releaseStandbyCheckins(r.property_id, { reservationId: r.reservation_id, origin: \"ai\" })", "releaseStandbyCheckins(r.property_id)"],
  // O filtro `like` da varredura não tem mutante: só reduz a leitura; quem confere a origem é a liberação (M-29).
  ["M-29 a varredura não confere de quem é a espera na liberação", W, " && (!only?.origin || standbyOf(r.note) === only.origin)", ""],
  ["M-25 o estado não diz quem reconheceu", O, 'standby: standbyOf(str(row["note"])),', ""],
];

const only = process.argv[2];
let alive = 0;
for (const [name, file, from, to] of MUTANTS) {
  if (only && !name.startsWith(only)) continue;
  const src = readFileSync(file, "utf8");
  if (src.split(from).length !== 2) throw new Error(`${name}: trecho não é único em ${file}`);
  let dead;
  try {
    writeFileSync(file, src.replace(from, () => to));
    dead = spawnSync("npx", ["vitest", "run", "--bail=1", ...TESTS], { stdio: "ignore" }).status !== 0;
  } finally {
    writeFileSync(file, src);
  }
  if (!dead) alive++;
  console.log(dead ? "morto " : "VIVO  ", name);
}
process.exit(alive ? 1 : 0);
