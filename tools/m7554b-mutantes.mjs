// M7.5.54, etapa 2: cada trava da pergunta à equipe tem um mutante que o teste precisa matar.
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const PURE = "src/lib/team-decision.ts";
const OPEN = "src/lib/guest-ai-decision.server.ts";
const AUTH = "src/lib/guest-ai/policy/stay-authorizations.ts";
const SLOT = "src/lib/guest-ai/slot.server.ts";
const FOLLOW = "src/lib/guest-ai-decision-followup.server.ts";
const FACT = "src/lib/guest-ai-decision.ts";
const TOPIC = "src/lib/guest-ai/policy/team-topic.ts";
const TEXT = "src/lib/guest-ai/validation/commitment-text.ts";
const REPLY = "src/lib/guest-ai-decision-reply.server.ts";
const TEST = "src/lib/__tests__/m7554-decisao-da-equipe.test.ts";
const M = [
  [PURE, "concede contra regra fixa", 'if (subject === "reservation" && grants(effect)) return null;', ""],
  [PURE, "valor passa na opção", " || MONEY.test(text)", ""],
  [PURE, "número na exceção comercial", ' || subject === "commercial"', ""],
  [PURE, "horário e minutos juntos", "if ((time === null) === (inMinutes === null)) return null;", ""],
  [PURE, "não arredonda minutos", "Math.ceil((decided + o.inMinutes * 60_000) / FIVE_MIN) * FIVE_MIN", "decided + o.inMinutes * 60_000"],
  [PURE, "libera depois do oficial", "if (!extends_) return null;", ""],
  [PURE, "libera em outro dia", "!at || localDate(at.toISOString(), m.timezone) !== m.day", "!at"],
  [PURE, "equipe sem opção de negar", "if (list.some((o) => grants(o.effect)) && !list.some", "if (false && !list.some"],
  [PURE, "destaque ignora o conflito", 'ctx.conflict ? "deny"', 'false ? "deny"'],
  [PURE, "reserva trocada reaproveita", 'if (a.reservation_id !== b.reservation_id) return "changed";', ""],
  [PURE, "situação nova reaproveita", " || (b.situation !== null && a.situation !== b.situation)", ""],
  [PURE, "outro assunto vira mudança", 'if (pending.kind !== next.kind) return "other";', 'if (pending.kind !== next.kind) return "changed";'],
  [PURE, "retorno de madrugada", "awake(i.openedAtMs + RETURN.withoutTimeMs, i.timezone)", "i.openedAtMs + RETURN.withoutTimeMs"],
  [PURE, "pedido próximo volta depois da hora", "limit - RETURN.lastCallMs);", "Infinity);"],
  [OPEN, "sair antes abre cartão", "fact.withinOfficial || leavesEarly", "fact.withinOfficial"],
  [OPEN, "segredo vai ao cartão", '.status !== "safe")) asked = null;', '.status !== "safe")) void 0;'],
  [OPEN, "preço vira pergunta", "proposal && !fixedRule ?", "proposal ?"],
  [OPEN, "toque com reserva trocada", "if (meta.reservation_id !== i.conversationReservationId) return { valid: false };", ""],
  [OPEN, "toque com reserva cancelada", 'if (meta.reservation_id && normalizeReservationStatus(stay?.status) !== "valid") return { valid: false };', ""],
  [OPEN, "toque depois do oficial", "!v.valid || nowMs >= v.timing.validUntilMs", "!v.valid"],
  [OPEN, "minutos vencidos valem", 'return { code: "time_no_longer_valid" };\n  return { moment }', "void 0;\n  return { moment }"],
  [OPEN, "pergunta da equipe vai à resposta", "ask: option.meta?.ask ?? null", "ask: null"],
  [AUTH, "vale a primeira decisão", "(b.at! >= a.at! ? b : a)", "(b.at! >= a.at! ? a : b)"],
  [AUTH, "cobrança autoriza", 'last.option.effect !== "grant"', 'last.option.effect === "deny"'],
  [AUTH, "outra reserva autoriza", 'if (last.meta.reservation_id !== r.id) return deny("other_reservation");', ""],
  [AUTH, "'Eu assumo' conta", ' || option.ai_intent === "assume") return []', ") return []"],
  [AUTH, "leitura que falhou autoriza", 'if (i.entryDecisions.lookup !== "ok") return deny("history_unavailable");', ""],
  [AUTH, "promete antes do liberado", 'if (reqAt.getTime() < authAt.getTime()) return no("below_authorized");', ""],
  [SLOT, "outro pedido fica só com a IA", "formal.some((k) => !covered(k)) || ", ""],
  [SLOT, "problema fica só com a IA", "res.problemReported === true || ", ""],
  [SLOT, "urgência alta fica só com a IA", '(res.handoffUrgency === "high" && card?.kind !== "operational_concession")', "false"],
  [SLOT, "avisa de novo sem cartão novo", "if (open.opened) notify = decisionReason;", "notify = decisionReason;"],
  [PURE, "retorno só no dia", "Math.min(at, soon)", "at"],
  [PURE, "lembrete de madrugada", "if (notUrgent && i.timezone && isQuiet(i.nowMs, i.timezone)) return null;", ""],
  [PURE, "horário perto espera a manhã", "limit - i.openedAtMs > RETURN.urgentMs", "true"],
  [PURE, "lembrete diário some", '!== morning ? "remind_daily" : null', "!== morning ? null : null"],
  [PURE, "lembrete diário no dia do pedido", "morning && localDate(new Date(since).toISOString(), i.timezone) !== morning", "morning"],
  [PURE, "cartão sem fim sem horário no cadastro", "if (!Number.isFinite(day)) return null;", "if (day) return Infinity;"],
  [PURE, "fim da estadia ignora o fuso", '(exit.timezone ? wallClockToInstant(next, "00:00", exit.timezone, "earlier")?.getTime() : null) ?? ', ""],
  [FOLLOW, "lembrete diário com id fixo", '`:${morning}`', '""'],
  [OPEN, "reserva trocada antes da trava libera", "if (!(await stillSameStay(db, d, conv.reservation_id ?? null))) {", "if (false) {"],
  [OPEN, "reserva cancelada antes da trava libera", 'return normalizeReservationStatus(stay?.status) === "valid";', "return true;"],
  [OPEN, "equipe não sabe que a reserva mudou", "await (deps.alert ?? alertDecisionTeam(db))({", "await (async (_: unknown) => undefined)({"],
  [FOLLOW, "retorno sem reservar a vez", 'if (!(await claimSystemEvent(db as never, event("return", "pending")))) return;', 'void claimSystemEvent(db as never, event("return", "pending"));'],
  [FOLLOW, "lembrete sem reservar a vez", 'if (!(await claimSystemEvent(db as never, event(next, "pending")))) return;', 'void claimSystemEvent(db as never, event(next, "pending"));'],
  [FOLLOW, "fala por cima do toque", '!== "pending" || !withAi(await readConv())', '=== "nunca" || !withAi(await readConv())'],
  [FOLLOW, "fala com pessoa na conversa", 'c?.status === "ai" && ', ""],
  [FOLLOW, "fala na pausa", "!isPausedNow(c, nowMs) && ", ""],
  [FOLLOW, "fala com a IA desligada", "autonomousEnabled(deps.env) && ", ""],
  [FOLLOW, "fala por cima da equipe", '.verdict !== "not_answered"', '.verdict === "nunca" as never'],
  [FOLLOW, "falha de entrega some", '  await finish("failure", "entrega_falhou");\n  await toTeam();', '  await finish("failure", "entrega_falhou");'],
  [FOLLOW, "retorno morto some", ">= STUCK_MS) return await toTeam();", ">= STUCK_MS) return;"],
  [FOLLOW, "cartão antigo gera retorno", ".filter((r) => metaOf(r.options))", ""],
  [TOPIC, "pergunta nova sobre assunto da pessoa", "    onlyPending &&\n", ""],
  [FOLLOW, "entrada antecipada recebe espera", 'const noReturn = registers || d.kind === "early_checkin";', "const noReturn = registers;"],
  [FACT, "citar o oficial barra a pergunta", "if (asked && t === off) return none;", ""],
  [FACT, "horário depois do oficial abre pergunta", "if (asked && t === off) return none;", "if (asked) return none;"],
  [OPEN, "sem pergunta da IA, o oficial não barra", "!planB && !!proposal && SUBJECT_KIND[proposal.subject] === kind", "true"],
  [OPEN, "saída tardia com hóspede entrando", 'kind === "late_checkout" && !both && sameDayArrival === true', "false"],
  [TEXT, "aviso condicional a um nome", "GUEST_NOTICE.test(c) &&", "/avisamos/.test(c) &&"],
  [TEXT, "aviso condicional a outra pessoa", " && !ALSO_NOTIFIED.test(c)", ""],
  [TEXT, "aviso condicional já feito", "GUEST_NOTICE.test(c) && !/\\bja\\b/.test(c)", "GUEST_NOTICE.test(c)"],
  [TEXT, "aviso condicional com outra ação", ' && !has(c.replace(GUEST_NOTICE, " "), FIRST_PERSON_DONE)', ""],
  [REPLY, "retorno cita outro horário", "if (timesIn(text).some((t) => t !== i.officialTime?.slice(0, 5))) return fallback;", ""],
];
const only = process.argv[2];
const list = only ? M.filter((m) => m[1].includes(only)) : M;
let killed = 0;
for (const [file, name, from, to] of list) {
  const orig = readFileSync(file, "utf8");
  if (!orig.includes(from)) {
    console.log(`INVÁLIDO ${name}`);
    continue;
  }
  writeFileSync(file, orig.replace(from, () => to));
  let r;
  try {
    r = spawnSync("npx", ["vitest", "run", TEST], { encoding: "utf8" });
  } finally {
    writeFileSync(file, orig);
  }
  const dead = r.status !== 0;
  if (dead) killed++;
  console.log(`${dead ? "morto" : "SOBREVIVEU"} ${name}`);
}
console.log(`${killed}/${list.length} mortos`);
process.exit(killed === list.length ? 0 : 1);
