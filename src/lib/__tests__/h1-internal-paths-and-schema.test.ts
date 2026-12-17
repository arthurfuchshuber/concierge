import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * H1 — CARACTERIZAÇÃO (07/12/2026) de duas fronteiras que a H2/H3 não podem quebrar:
 *
 * 1. CAMINHOS INTERNOS LEGÍTIMOS do funil (hóspede pelo guia, IA de atendimento, marco do anfitrião, cron de
 *    checkout automático). Eles usam o núcleo `runAdvanceArrival` com service role e travas de negócio próprias,
 *    SEM identidade humana: a autorização de pessoa que a H3 colocar no endpoint humano não pode vazar para cá
 *    (invariante 4: autonomia legítima da Guest AI e dos crons).
 * 2. DESVIO REPOSITÓRIO × PRODUÇÃO das regras de banco: o que produção tem e nenhuma migration versiona.
 *
 * O comportamento desses caminhos já é coberto por auto-checkout.test.ts, guest-ai-ops-apply.test.ts,
 * guide-no-provisioning.test.ts e cleaning-advance.test.ts; aqui fica só o contrato de fronteira.
 */

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const code = (p: string) =>
  read(p)
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");

function filesUnder(dir: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(join(process.cwd(), dir), { withFileTypes: true })) {
    const p = `${dir}/${e.name}`;
    if (e.isDirectory()) {
      if (e.name !== "__tests__" && e.name !== "generated") out.push(...filesUnder(p));
    } else if (/\.(ts|tsx)$/.test(e.name)) out.push(p);
  }
  return out;
}

describe("H1 · núcleo do funil: quem chama runAdvanceArrival", () => {
  const callers = filesUnder("src")
    .filter((f) => /runAdvanceArrival/.test(code(f)))
    .sort();

  it("só o endpoint humano e os caminhos internos conhecidos usam o núcleo (caller novo exige revisão)", () => {
    expect(callers).toEqual([
      "src/lib/auto-checkout.server.ts",
      "src/lib/dashboard.functions.ts",
      "src/lib/guest-ai-ops-apply.server.ts",
      "src/lib/guide-access.functions.ts",
      "src/lib/host-milestone/standby.server.ts",
      // API do ConciergeIA (17/12/2026): chave com permissão de escrita; conta e imóvel conferidos antes.
      "src/lib/public-api/write.server.ts",
    ]);
  });

  it('API v1 (revisado 17/12): o único caminho com origin "api" só age sob chave com escopo, dentro dos imóveis da chave, e audita', () => {
    const w = code("src/lib/public-api/write.server.ts");
    // identidade: sem usuário e origem própria (aparece no histórico da reserva)
    expect(w).toMatch(/runAdvanceArrival\(db as never, input as never, \{ byUserId: null, origin: "api" \}\)/);
    // a reserva vem sempre do corte de imóveis da chave (nunca de id solto)
    expect(w).toMatch(/\.in\("property_id", visible\)/);
    // cada avanço gravado deixa rastro com a chave
    expect(w).toMatch(/audit\(caller, step === "checkin" \? "stay_checkin_confirm" : "stay_checkout_confirm"/);
    // as rotas que levam a ele exigem escopo de escrita
    for (const r of [
      "src/routes/api/public/v1.reservations.$id.checkin.ts",
      "src/routes/api/public/v1.reservations.$id.checkout.ts",
    ])
      expect(code(r), r).toMatch(/scope: "reservations:write"/);
    expect(callers.filter((f) => /origin: "api"/.test(code(f)))).toEqual([
      "src/lib/public-api/write.server.ts",
    ]);
  });

  it("cada caminho interno se identifica pela origem e roda com service role", () => {
    expect(code("src/lib/guide-access.functions.ts")).toMatch(
      /runAdvanceArrival\(supabaseAdmin as never,[\s\S]{0,200}origin: "guest"/,
    );
    expect(code("src/lib/auto-checkout.server.ts")).toMatch(
      /runAdvanceArrival\(admin, [^)]*\{ origin: "system" \}\)/,
    );
    expect(code("src/lib/guest-ai-ops-apply.server.ts")).toMatch(/\{ origin: "ai" \}/);
    expect(code("src/lib/host-milestone/standby.server.ts")).toMatch(
      /runAdvanceArrival\(admin as never,[^;]*origin: "ai"/,
    );
  });

  it("caminhos internos não exigem permissão de pessoa (a trava humana fica no endpoint humano)", () => {
    for (const f of [
      "src/lib/guide-access.functions.ts",
      "src/lib/auto-checkout.server.ts",
      "src/lib/guest-ai-ops-apply.server.ts",
      "src/lib/host-milestone/standby.server.ts",
      "src/lib/host-milestone/host-milestone.server.ts",
    ])
      expect(code(f), f).not.toMatch(/requireOperationEditForProperty/);
  });

  it('o endpoint humano é o ÚNICO que passa origin "staff" com a identidade da sessão', () => {
    const staff = callers.filter((f) => /origin: "staff"/.test(code(f)));
    expect(staff).toEqual(["src/lib/dashboard.functions.ts"]);
    // H3-a: a chamada passou a ocupar várias linhas (trava de "Limpeza não será realizada" antes dela).
    expect(code("src/lib/dashboard.functions.ts")).toMatch(
      /runAdvanceArrival\(context\.supabase, data, \{\s*byUserId: context\.userId,\s*origin: "staff",?\s*\}\)/,
    );
  });

  it("o guia do hóspede mantém as travas próprias antes do avanço (no-show e cedo demais)", () => {
    const g = code("src/lib/guide-access.functions.ts");
    const at = g.indexOf('origin: "guest"');
    const before = g.slice(Math.max(0, at - 6000), at);
    expect(before).toMatch(/noShowBlocksCheckin|no_show/);
  });
});

describe("H1 · desvio repositório × produção nas regras de banco", () => {
  const migrations = readdirSync(join(process.cwd(), "supabase/migrations"))
    .filter((f) => f.endsWith(".sql"))
    .map((f) => read(`supabase/migrations/${f}`))
    .join("\n");

  // Q2/Q3 (07/12/2026): o gatilho existe em produção e protege cleaning_price_cents (src/lib/AGENTS.md, 05/12).
  it("DRIFT-02 · guard_cleaning_price_change está versionado numa migration (H4.1)", () => {
    expect(migrations).toMatch(
      /create\s+(or\s+replace\s+)?function\s+public\.guard_cleaning_price_change/i,
    );
  });
  // Produção (memória C0, 07/12/2026): has_member_permission só inspeciona outro usuário via _may_inspect_user.
  it.fails(
    "DRIFT-01 · _may_inspect_user (restrição de sondagem de terceiros) está versionado numa migration",
    () => {
      expect(migrations).toMatch(
        /create\s+(or\s+replace\s+)?function\s+public\._may_inspect_user/i,
      );
    },
  );
  // src/lib/AGENTS.md (05/12/2026): "has_role answers only for the caller (admins/server for anyone)".
  it.fails(
    "DRIFT-03 · a versão de has_role que responde só pelo próprio usuário está versionada",
    () => {
      const defs = [
        ...migrations.matchAll(
          /create\s+(?:or\s+replace\s+)?function\s+public\.has_role\([\s\S]*?\n\$\$/gi,
        ),
      ];
      expect(defs.at(-1)?.[0] ?? "").toMatch(/auth\.uid\(\)/);
    },
  );
  it("as quatro políticas de guest_arrival_status conferidas em Q1 estão versionadas", () => {
    for (const p of [
      "arrival_status_select_property_access",
      "arrival_status_insert_property_access",
      "arrival_status_update_property_access",
      "arrival_status_delete_property_access",
    ])
      expect(migrations, p).toContain(`"${p}"`);
  });
  it("as guardas de credenciais/late checkout e de aprovação de limpeza seguem versionadas", () => {
    expect(migrations).toMatch(/create trigger guest_arrival_status_guard_stay_authorizations/i);
    expect(migrations).toMatch(/CREATE TRIGGER guest_arrival_status_guard_cleaning_approval/);
  });
});
