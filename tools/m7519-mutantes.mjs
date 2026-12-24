// M7.5.19 (P0a) — executor de mutantes dos guardas de decisão (oráculo: o teste precisa FALHAR em cada mutante).
// Uso: node tools/m7519-mutantes.mjs
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync, unlinkSync } from "node:fs";

const S = "src/lib/guest-ai-decision.server.ts";
const D = "src/lib/guest-ai-decision.ts";
const L = "src/lib/guest-ai/slot.server.ts";
const TEST = "src/lib/__tests__/m7519-p0a-guards.test.ts";
const MUTANTS = [
  ["M-A remove a guarda de consulta", S, "kind === \"early_checkin\") && !conv.reservation_id) {", "kind === \"early_checkin\") && false) {"],
  ["M-B limite < no lugar de <=", D, "return out !== null && t <= out;", "return out !== null && t < out;"],
  ["M-C guarda temporal ignora pedido de flexibilidade", D, "if (t === null || flex) return false;", "if (t === null) return false;"],
  ["M-D guarda de consulta vale para qualquer tipo", S, "if ((kind === \"late_checkout\" || kind === \"early_checkin\") && !conv.reservation_id) {", "if (!conv.reservation_id) {"],
  ["M-E plano B ignora opts.inquiry", L, "const requests = opts.inquiry ? [] : requestsFromBurst(burst);", "const requests = requestsFromBurst(burst);"],
  ["M-F plano B abre sem confirmação da leitura oficial", S, "if (input.origin === \"fallback_lexical\") {", "if (false) {"],
  ["M-G plano B não declara a origem (guarda só no turno principal)", L, "      origin: \"fallback_lexical\" as const,\n", ""],
  ["M-H horário ausente passa a contar como dentro do oficial", D, "if (t === null || flex) return false;", "if (flex) return false;\n  if (t === null) return true;"],
  ["M-I usa horário oficial de outro imóvel", S, "officialCheckout: prop.checkout_time ?? null,\n    }, burstTexts.length", "officialCheckout: \"09:00\",\n    }, burstTexts.length"],
  ["M-J horário oficial ausente vira valor padrão", D, "return out !== null && t <= out;", "return t <= (out ?? 24 * 60);"],
  ["M-P flexibilidade de qualquer mensagem neutraliza a guarda", D, "flex = FLEX_CUE.test(clause.replace(/\\d/g, \"\"));", "flex = texts.some((x) => FLEX_CUE.test(fold(x ?? \"\").replace(/\\d/g, \"\")));"],
  ["M-Q horário lido só da última mensagem da rajada", D, "for (let k = texts.length - 1; k >= 0 && !found; k--) {", "for (let k = texts.length - 1; k >= texts.length - 1 && !found; k--) {"],
  ["M-K outro escritor chama a RPC sem passar pelos guardas", { create: "src/lib/zz-m7519-escritor.ts", content: "export const x = 'guest_ai_decision_open';\n" }],
  ["M-L remove a guarda temporal (rótulo do modelo prevalece)", S, "if ((kind === \"late_checkout\" || kind === \"early_checkin\") && requestWithinOfficialHours(", "if (false && requestWithinOfficialHours("],
  ["M-M idempotência: pending_exists vira aberto", S, "if (r.result === \"pending_exists\" || r.result === \"exists\") return { opened: false, code: r.result, reason };\n    return { opened: false, code: \"invalid\" };\n  } catch {\n    return { opened: false, code: \"error\" };\n  }\n}\n\n/**\n * CONFIRMAÇÃO", "if (r.result === \"pending_exists\" || r.result === \"exists\") return { opened: true, id: \"x\", kind, reason };\n    return { opened: false, code: \"invalid\" };\n  } catch {\n    return { opened: false, code: \"error\" };\n  }\n}\n\n/**\n * CONFIRMAÇÃO"],
  ["M-N guarda de consulta atinge a concessão operacional", S, "if ((kind === \"late_checkout\" || kind === \"early_checkin\") && !conv.reservation_id) {", "if ((kind === \"late_checkout\" || kind === \"early_checkin\" || kind === \"operational_concession\") && !conv.reservation_id) {"],
  ["M-O plano B com leitura oficial: concessão sempre confirmada", S, ": modelKind === \"operational_concession\" ? !!(burst.lateArrival || burst.late || burst.early)", ": modelKind === \"operational_concession\" ? true"],
];
let survived = 0;
for (const m of MUTANTS) {
  const name = m[0];
  let restore;
  if (typeof m[1] === "object") {
    writeFileSync(m[1].create, m[1].content);
    restore = () => unlinkSync(m[1].create);
  } else {
    const [, file, from, to] = m;
    const orig = readFileSync(file, "utf8");
    if (!orig.includes(from)) { console.log(`${name}: TRECHO NÃO ENCONTRADO`); survived++; continue; }
    writeFileSync(file, orig.replace(from, to));
    restore = () => writeFileSync(file, orig);
  }
  try {
    const r = spawnSync("npx", ["vitest", "run", TEST], { encoding: "utf8", timeout: 120000 });
    const killed = r.status !== 0;
    if (!killed) survived++;
    console.log(`${name}: ${killed ? "MORTO" : "SOBREVIVEU"}`);
  } finally { restore(); }
}
console.log(`\n${MUTANTS.length - survived}/${MUTANTS.length} mortos`);
process.exit(survived ? 1 : 0);
