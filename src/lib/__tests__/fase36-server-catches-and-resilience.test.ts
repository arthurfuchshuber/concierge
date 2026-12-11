import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Fase 36: catches do servidor (Channex, atendimento, operação, integrações, guia, permissões, equipe) no formato
// canônico `/* silent — <reason> */`, e falhas de auditoria/persistência complementar com log de contexto.
// Verificação por código-fonte: os alvos são caminhos de erro de chamadas externas que não têm entrada testável
// sem simular Supabase/Channex/Clicksign inteiros.

const src = (p: string) => readFileSync(resolve(process.cwd(), p), "utf-8");
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const CATCHES: Array<[string, string, number?]> = [
  ["src/lib/channex-channel-cache.server.ts", "sender token vault capture is best effort"],
  ["src/lib/channex-channel-cache.server.ts", "channel cache read failure falls back to api"],
  ["src/lib/channex-messages.server.ts", "duplicate check read failure proceeds with send"],
  ["src/lib/channex-messages.server.ts", "read failure falls back to safe pause state"],
  ["src/lib/channex-schema-sentinel.server.ts", "schema table not present yet"],
  ["src/lib/atendimento.functions.ts", "instruction out of sender scope"],
  ["src/lib/handoff.functions.ts", "identity lookup failure keeps conversation data"],
  ["src/lib/handoff.functions.ts", "guest identity lookup failure keeps conversation data"],
  ["src/lib/handoff.functions.ts", "reservation names lookup failure keeps current set"],
  ["src/lib/handoff.functions.ts", "related conversations lookup failure shows current conversation only"],
  ["src/lib/handoff.functions.ts", "formatting failure preserves original message text"],
  ["src/lib/handoff.functions.ts", "learning cleanup never blocks message deletion"],
  ["src/lib/handoff.functions.ts", "audit failure never blocks message deletion"],
  ["src/lib/handoff.functions.ts", "guest session lookup failure keeps matched sessions"],
  ["src/lib/handoff-send.server.ts", "formatting failure preserves original message text"],
  ["src/lib/chat/pause.ts", "pause expiration failure ignored"],
  ["src/lib/chat/reservation-wait.ts", "reservation link retry"],
  ["src/lib/chat-audio.server.ts", "audio enrichment failure preserves upload"],
  ["src/routes/api/public/guide-chat.ts", "stream writer already closed by client"],
  ["src/lib/arrival-board.server.ts", "chat query failure preserves arrival board load"],
  ["src/lib/dashboard.functions.ts", "lifecycle module unavailable, notifications delivered inline"],
  ["src/lib/background.server.ts", "waitUntil rejected, task queued for request execution"],
  ["src/lib/audit-fn-middleware.ts", "audit failure must not break main server action"],
  ["src/lib/clicksign.functions.ts", "signer detail failure keeps document summary"],
  ["src/lib/clicksign.functions.ts", "unreadable contract file does not block remaining documents"],
  ["src/lib/clicksign.functions.ts", "contract start sync failure does not block remaining documents"],
  ["src/lib/clicksign.functions.ts", "clicksign fallback url preserved"],
  ["src/lib/clicksign.functions.ts", "clicksign saved url preserved", 2],
  ["src/lib/clicksign.functions.ts", "malformed url rejected by host allowlist below"],
  ["src/lib/clicksign.functions.ts", "contract start sync failure does not block remaining sync"],
  ["src/lib/contract-fill.server.ts", "contract preview url fallback"],
  ["src/lib/google-calendar.functions.ts", "calendar unlink local cleanup"],
  ["src/lib/google-calendar.server.ts", "individual calendar failure does not abort full sync"],
  ["src/lib/billing/stripe-webhook.server.ts", "payment method retry rejected"],
  ["src/lib/fiscal/send-sequence.ts", "fiscal response receipt unpersisted, query will resolve"],
  ["src/lib/fiscal/service.server.ts", "file capture repaired by repairMissingFiles sweep"],
  ["src/lib/guide-access.functions.ts", "forecast write failure must not block guest access"],
  ["src/lib/guide-access.functions.ts", "access log failure must not block guest access"],
  ["src/lib/guide-analytics.functions.ts", "analytics failure never surfaces to user"],
  ["src/lib/guide-live.ts", "realtime socket disconnected, polling active"],
  ["src/lib/guest-pass-client.ts", "browser storage restricted"],
  ["src/lib/guest-push-client.ts", "browser storage restricted", 2],
  ["src/lib/permissions/permission.center.server.ts", "permission check fallback preserved"],
  ["src/lib/permissions/permission.migration.server.ts", "permission check fallback preserved"],
  ["src/lib/permissions/permission.resolve.server.ts", "permission check fallback preserved"],
  ["src/lib/member-permissions.functions.ts", "audit failure never blocks permission change"],
  ["src/lib/properties.functions.ts", "audit failure never undoes owner transfer"],
  ["src/lib/team-invite-email.server.ts", "magic link generation failure keeps panel invite link"],
  ["src/lib/landing-leads.functions.ts", "lead notification failure does not break contact save"],
  ["src/lib/city-news.functions.ts", "unconfirmed item dropped by filter below"],
  ["src/lib/city-news.functions.ts", "photo lookup failure keeps fallback image"],
  ["src/lib/city-news.functions.ts", "cache refresh failure keeps original cache"],
  ["src/lib/sigma-recommendations.functions.ts", "individual propagation failure does not block remaining properties"],
  ["src/lib/sigma-recommendations.functions.ts", "propagation is best effort and never blocks the edit"],
  ["src/lib/maps.functions.ts", "route lookup failure leaves leg null"],
  ["src/lib/meta-pixel.ts", "browser storage restricted, module flag fires once per tab"],
  ["src/lib/trail.ts", "trail ingestion never interrupts app usage"],
  ["src/lib/realtime-auth.ts", "no session to authenticate realtime"],
  ["src/lib/airbnb-photos.server.ts", "photo download failure skips that photo"],
  ["src/lib/guide-access.functions.ts", "operational lock still applies; guest sees a blocked notice and the team resolves it"],
  ["src/lib/team.functions.ts", "email dispatch failure preserves recorded invite; owner can resend from pending list"],
];

const FILES = [...new Set(CATCHES.map(([f]) => f))];

describe("Fase 36 — catches canônicos do servidor", () => {
  it.each(CATCHES)("%s: /* silent — %s */ abre o catch", (file, reason, count = 1) => {
    const re = new RegExp(`catch(?:\\s*\\([^)]*\\))?\\s*\\{\\s*/\\* silent — ${esc(reason)} \\*/`, "g");
    expect(src(file).match(re)?.length ?? 0).toBe(count);
  });
});

describe("Fase 36 — varredura dos arquivos tocados", () => {
  // Todo `catch {` / `catch (e) {` começa pelo comentário canônico ou por código real; nunca vazio e nunca com
  // comentário legado (`//`, `/* noop */`, `/* ignora */`, `/* melhor esforço */`, ...).
  it.each(FILES)("%s: nenhum catch vazio ou com comentário legado", (file) => {
    const s = src(file);
    const bad: string[] = [];
    for (const m of s.matchAll(/catch(?:\s*\([^)]*\))?\s*\{/g)) {
      if (s[m.index! - 1] === ".") continue;
      const rest = s.slice(m.index! + m[0].length).trimStart();
      if (rest.startsWith("/* silent —")) continue;
      if (rest.startsWith("}") || rest.startsWith("//") || rest.startsWith("/*")) {
        bad.push(`${s.slice(0, m.index).split("\n").length}: ${rest.split("\n")[0].slice(0, 60)}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it.each(FILES)("%s: nenhum .catch(() => {}) vazio", (file) => {
    expect(src(file)).not.toMatch(/\.catch\(\s*\(\)\s*=>\s*\{\s*\}\s*\)/);
  });

  it("os comentários legados citados na diretiva não voltaram", () => {
    const legacy: Array<[string, string]> = [
      ["src/lib/channex-channel-cache.server.ts", "/* melhor esforço */"],
      ["src/lib/handoff.functions.ts", "// silencioso"],
      ["src/lib/handoff.functions.ts", "/* nunca derruba a exclusão */"],
      ["src/lib/handoff.functions.ts", "/* falls through */"],
      ["src/lib/chat/reservation-wait.ts", "/* tenta de novo */"],
      ["src/routes/api/public/guide-chat.ts", "/* já fechado */"],
      ["src/lib/audit-fn-middleware.ts", "/* nunca propaga */"],
      ["src/lib/clicksign.functions.ts", "/* inválido */"],
      ["src/lib/city-news.functions.ts", "// ignora — mantém fallback"],
      ["src/lib/sigma-recommendations.functions.ts", "// ignora falha individual"],
    ];
    for (const [f, text] of legacy) expect(src(f), `${f}: ${text}`).not.toContain(text);
  });
});

describe("Fase 36 — auditoria e persistência complementar deixam rastro no log", () => {
  // O catch não derruba a ação principal, mas a falha precisa aparecer no log com um identificador.
  const cases: Array<[string, string, RegExp]> = [
    ["src/lib/audit-fn-middleware.ts", "audit failure must not break main server action", /console\.warn\("\[audit-fn\]/],
    ["src/lib/handoff.functions.ts", "audit failure never blocks message deletion", /console\.warn\("\[handoff\]/],
    ["src/lib/member-permissions.functions.ts", "audit failure never blocks permission change", /console\.warn\("\[permissions\]/],
    ["src/lib/properties.functions.ts", "audit failure never undoes owner transfer", /console\.warn\("\[properties\]/],
    ["src/lib/fiscal/service.server.ts", "file capture repaired by repairMissingFiles sweep", /warnFiscal\(/],
    ["src/lib/landing-leads.functions.ts", "lead notification failure does not break contact save", /console\.error\("\[landing-lead\]/],
    ["src/lib/chat-audio.server.ts", "audio enrichment failure preserves upload", /console\.error\("\[chat-audio\]/],
    ["src/lib/dashboard.functions.ts", "lifecycle module unavailable, notifications delivered inline", /console\.error\("\[advanceArrival\]/],
  ];
  it.each(cases)("%s: log logo após /* silent — %s */", (file, reason, log) => {
    const s = src(file);
    const at = s.indexOf(`/* silent — ${reason} */`);
    expect(at).toBeGreaterThan(-1);
    const block = s.slice(at, s.indexOf("}", at));
    expect(block).toMatch(log);
  });

  it("os logs de auditoria novos registram só a mensagem do erro, não o objeto inteiro", () => {
    expect(src("src/lib/audit-fn-middleware.ts")).toContain('e instanceof Error ? e.message : String(e)');
    expect(src("src/lib/handoff.functions.ts")).toContain('e instanceof Error ? e.message : String(e)');
  });
});
