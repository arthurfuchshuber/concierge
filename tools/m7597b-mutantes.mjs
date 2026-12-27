// M7.5.97 parte B (retomada de consulta parada): cada trava tem um mutante que os testes precisam matar.
// Uso: node tools/m7597b-mutantes.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const F = "src/lib/inquiry-followup.server.ts";
const P = "src/lib/guest-ai/data/property-calendar.server.ts";
const C = "src/lib/channex-messages.server.ts";
const G = "src/lib/guest-ai/turn/generate.server.ts";
const V = "src/lib/guest-ai/validation/output-validator.ts";
const OWN = ["src/lib/__tests__/inquiry-followup.test.ts"];
const REAL = ["src/lib/guest-ai/__tests__/m7543-montagem-real.test.ts", "-t", "M7.5.97"];
const run = (tests) => spawnSync("npx", ["vitest", "run", ...tests], { encoding: "utf8" }).status;
const M = [
  [F, "antes de 3 horas", "age >= FOLLOWUP_AFTER_MS && ", ""],
  [F, "consulta velha", " && age <= FOLLOWUP_MAX_AGE_MS", ""],
  [F, "fala que não chegou", "if (!reached(last)) return null;", ""],
  [F, "fala sem estado conhecido", 'm.delivery_status === "sent" || m.delivery_status === "delivered"', 'm.delivery_status !== "failed" && m.delivery_status !== "queued"'],
  [F, "programada conta como fala", ' && m.sender_type !== "system"', ""],
  [F, "nota interna conta como fala", "m.is_internal_note !== true && m.sender_type", "m.sender_type"],
  [F, "de madrugada", "hour < FOLLOWUP_HOURS.from || ", ""],
  [F, "depois das 22h", " || hour >= FOLLOWUP_HOURS.until", ""],
  [F, "com reserva", 'if (conv.data.reservation_id) return no("booked");', ""],
  [F, "IA desligada", "(l) => l.airbnb_ai_enabled === true", "() => true"],
  [F, "com cartão pendente", "cards.data.length > 0 || ", ""],
  [F, "com ocorrência", " || cases.data.length > 0", ""],
  [F, "pedido de reserva", ' || inquiry.kind !== "inquiry"', ""],
  [F, "datas trocadas", "if (expected && (", "if (false && ("],
  [F, "reservou outro imóvel", 'if (elsewhere !== false) return no(', "if (false) return no("],
  [F, "nome de outra pessoa cala", "other === name || ", "true || "],
  [F, "reserva antiga cala", '    .gte("created_at", since)\n', ""],
  [F, "teste sem fim", "if (nowMs - Date.parse(turns[0]!.created_at) >= FOLLOWUP_TRIAL.days * 24 * HOUR_MS) return null;", ""],
  [F, "vez aberta de graça", "(turns.length - closed.length) * FOLLOWUP_TRIAL.turnMaxUsd", "0"],
  [F, "chamada sem valor de graça", ' ?? r["reserved_cost_usd"] ?? 0', " ?? 0"],
  [F, "conversa comum entra na conta", " && at <= TURN_WINDOW_MS", ""],
  [F, "não confere o teto antes", "if (!fits(await trialSpentUsd(db, nowMs), FOLLOWUP_TRIAL.turnMaxUsd)) return res;", ""],
  [F, "não confere o teto depois de reservar", "if (!fits(await trialSpentUsd(db, nowMs), 0)) {", "if (false) {"],
  [F, "duas vezes", 'if (claimed !== "inserted") return false;', ""],
  [F, "pausada", "if (await resolvePause(db, c.id, c as never)) return false;", ""],
  [F, "turno que encaminhou", ' || t["handoff_needed"] === true', ""],
  [F, "pergunta interna em aberto", "if (hasOpenQuestion(rows, msgs.data as FollowUpMessage[])) return false;", ""],
  [F, "pergunta só do último turno", 't["internal_question"]).map', 't["internal_question"] && t["trigger_message_id"] === messages.find((m) => m.sender_type === "guest")?.id).map'],
  [F, "pergunta respondida cala para sempre", "return !messages.some((m) =>", "return !messages.some((m) => false &&"],
  [F, "fala anterior responde", ' && Date.parse(m.created_at ?? "") > last', ""],
  [F, "nota interna responde", "m.is_internal_note !== true && isHumanSender(m)", "isHumanSender(m)"],
  [F, "fala perdida responde", "isHumanSender(m) && reached(m)", "isHumanSender(m)"],
  [F, "sem os ajustes do livro", 'if (r["event"] === "adjustment") spent +=', "if (false) spent +="],
  [F, "aviso à equipe sai", "    !x.internalQuestion &&\n", ""],
  [F, "sem desligar a varredura", "if (!inquiryFollowUpEnabled(deps.env ?? process.env)) return res;", ""],
  [F, "sem desligar o turno", 'if (!inquiryFollowUpEnabled(env)) return "switched_off";', ""],
  [F, "sem liberar o turno respondido", 'await db.rpc("guest_ai_release_unsent_turn"', 'await (async (..._a: unknown[]) => ({ error: null }))("x"'],
  [F, "reserva vencida", " || !(nowMs - Date.parse(data.created_at) <= RESERVE_VALID_MS)", ""],
  [F, "reserva de outra mensagem", '    .eq("entity_id", p.guestMessageId)\n', ""],
  [F, "reserva de outra conversa", '    .eq("conversation_id", p.convId)\n    .eq("entity_id"', '    .eq("entity_id"'],
  [F, "vez já encerrada", "if (endedError || ended) return;", ""],
  [F, "não confere antes do modelo", 'if (early) return recordDone(db, p, "held", early);', ""],
  [F, "não confere antes do envio", 'if (late) return recordDone(db, p, "held", late);', ""],
  [F, "reenvio sem conferir", "(changed = await stop(own)) === null", "true"],
  [F, "a própria linha barra", "m.id !== ownRowId", "true"],
  [F, "a fala conhecida da IA barra", "        ownRepliesUntil: reserve.ourLastAt,\n", ""],
  [F, "encaminha e envia", "    !x.handoffNeeded &&\n", ""],
  [F, "promete retorno", "    x.promisesReturn === false &&\n", ""],
  [F, "pedido formal", "    x.formalChangeRequests?.length === 0 &&\n", ""],
  [F, "pergunta à equipe", "    !x.teamDecision &&\n", ""],
  [F, "problema", " &&\n    !x.problemTransfer", ""],
  [F, "credencial no texto", "    !hasAnyTag(text) &&\n", ""],
  [F, "modelo maior", ', GUEST_AI_ELASTIC: "off"', ""],
  [F, "sem teto por turno", "      maxTurnCostUsd: FOLLOWUP_TRIAL.turnMaxUsd,\n", ""],
  [F, "com efeito operacional", "      ops: async () => undefined,\n", ""],
  [P, "calendário velho", "if (!rules?.dynamic?.fresh || rules.dynamic.readFailed) return false;", "if (!rules) return false;"],
  [P, "noite ocupada", 'if (assessPeriod(occ, period, rules, { platformAccepted: true }).bookable !== "sim") return false;', ""],
  [P, "venda fechada", "own.blocks.length === 0 && ", ""],
  [C, "caminho comum", "if (p.inquiryFollowUp) return void", "if (false) return void"],
  [C, "reserva some na fila", "    ...(inquiryFollowUp ? { inquiryFollowUp } : {}),\n", ""],
  [G, "sem o fato", "...(req.inquiryFollowUp ? { inquiryFollowUp: req.inquiryFollowUp } : {})", ""],
  [G, "grava a pergunta interna", "req.inquiryFollowUp ? null : projected.internalQuestion", "projected.internalQuestion"],
  [V, "não pode calar", "!input.alreadyAnswered && ", ""],
];

// sem os testes verdes, todo mutante pareceria morto
if (run(OWN) !== 0 || run(REAL) !== 0) throw new Error("os testes precisam passar antes dos mutantes");
let alive = 0;
for (const [file, name, from, to] of M) {
  const src = readFileSync(file, "utf8");
  if (src.split(from).length !== 2) {
    console.log(`NÃO APLICA  ${name} (${src.split(from).length - 1})`);
    alive++;
    continue;
  }
  writeFileSync(file, src.replace(from, () => to));
  const status = run(file === G || file === V ? REAL : OWN);
  writeFileSync(file, src);
  if (status === 0) {
    alive++;
    console.log(`VIVO        ${name}`);
  }
}
console.log(`${M.length - alive} de ${M.length} mortos`);
process.exit(alive ? 1 : 0);
