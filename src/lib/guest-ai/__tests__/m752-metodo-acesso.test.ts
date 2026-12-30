/**
 * M7.5.2 GUEST-ACCESS-METHOD-01, oráculo.
 *
 * Modalidade (categoria oficial `check_in_option.category`) × configuração (credencial cadastrada, só existência) ×
 * autorização (D9/D13). Ausência de dado nunca vira "presencial"; fechadura inteligente sem código é autônoma não
 * configurada; `host_checkin` vence a credencial (conflito registrado, nunca liberação); as duas leituras falham de
 * forma independente.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { composeTurnPrompt } from "@/lib/guest-ai/composer";
import {
  AUTONOMOUS_CHECKIN_CATEGORIES,
  resolveAccessMethod,
  type AccessMethodResolution,
  type CredentialPresence,
  type OfficialCategoryRead,
} from "@/lib/guest-ai/data/credentials.server";
import { normalizeHistory } from "@/lib/guest-ai/history";
import { buildSystemPrompt } from "@/lib/guest-ai/system-prompt";
import { CONV, MSG, TEST_GUARD, conversationContext, row } from "./helpers/b21-fixtures";

const ok = (category: string | null): OfficialCategoryRead => ({ read: "ok", category });
const FAILED: OfficialCategoryRead = { read: "failed" };
const r = (official: OfficialCategoryRead, credential: CredentialPresence) => resolveAccessMethod({ official, credential });

describe("tabela de decisão (leituras independentes)", () => {
  const cases: Array<[string, OfficialCategoryRead, CredentialPresence, Partial<AccessMethodResolution>]> = [
    ["host_checkin + credencial ⇒ presencial com conflito", ok("host_checkin"), "present", { method: "in_person", conflict: true, source: "official" }],
    ["host_checkin sem credencial ⇒ presencial", ok("host_checkin"), "absent", { method: "in_person", conflict: false }],
    ["host_checkin + falha do cadastro ⇒ presencial, conflito indeterminado", ok("host_checkin"), "unknown", { method: "in_person", conflict: null, configuration: "unknown" }],
    ["smartlock + credencial ⇒ autônomo", ok("smartlock"), "present", { method: "autonomous", configuration: "configured", source: "official" }],
    ["smartlock SEM PIN ⇒ autônomo não configurado (nunca presencial)", ok("smartlock"), "absent", { method: "autonomous_unconfigured", configuration: "unconfigured" }],
    ["lockbox sem credencial ⇒ autônomo não configurado", ok("lockbox"), "absent", { method: "autonomous_unconfigured" }],
    ["categoria autônoma + falha do cadastro ⇒ modalidade mantida, configuração desconhecida", ok("keypad"), "unknown", { method: "autonomous", configuration: "unknown", source: "official" }],
    ["other_checkin + credencial ⇒ autônomo pelo cadastro", ok("other_checkin"), "present", { method: "autonomous", source: "credential" }],
    ["other_checkin SEM credencial ⇒ não comprovado (nunca presencial)", ok("other_checkin"), "absent", { method: "unknown", source: "none" }],
    ["sem categoria + credencial ⇒ autônomo pelo cadastro", ok(null), "present", { method: "autonomous", source: "credential" }],
    ["sem categoria e sem credencial ⇒ não comprovado", ok(null), "absent", { method: "unknown" }],
    ["categoria desconhecida sem credencial ⇒ não comprovado", ok("teleport"), "absent", { method: "unknown", officialCategory: "teleport" }],
    ["falha da categoria + credencial ⇒ não comprovado", FAILED, "present", { method: "unknown", source: "none" }],
    ["falha das duas leituras ⇒ não comprovado", FAILED, "unknown", { method: "unknown", configuration: "unknown" }],
  ];
  it.each(cases)("%s", (_n, official, credential, expected) => {
    expect(r(official, credential)).toMatchObject(expected);
  });

  it("toda categoria autônoma oficial sem credencial vira autonomous_unconfigured", () => {
    for (const c of AUTONOMOUS_CHECKIN_CATEGORIES) expect(r(ok(c), "absent").method).toBe("autonomous_unconfigured");
  });

  it("ausência de dado NUNCA produz in_person: só host_checkin oficial produz", () => {
    const officials = [ok(null), ok("other_checkin"), ok("teleport"), FAILED, ...[...AUTONOMOUS_CHECKIN_CATEGORIES].map(ok)];
    for (const o of officials)
      for (const c of ["present", "absent", "unknown"] as const) expect(r(o, c).method).not.toBe("in_person");
  });
});

describe("autorização continua só na D9/D13", () => {
  it("a política de liberação não recebe nem lê o método de acesso", () => {
    const policy = readFileSync(path.join(__dirname, "..", "policy", "credential-policy.ts"), "utf8");
    expect(policy).not.toMatch(/accessMethod|AccessMethod|check_in_option|autonomous/);
  });
  it("o método nunca vira credencial no contexto: liberação negada ⇒ nenhum segredo, qualquer que seja o método", () => {
    for (const method of ["autonomous", "autonomous_unconfigured", "in_person", "unknown"] as const) {
      const u = compose(method, r(ok("smartlock"), "present"));
      expect(u).toContain('"id":"ctx:liberacao_credenciais"');
      expect(u).toContain('"decisao":"deny"');
      expect(u).not.toMatch(/lock_code|pin_code|wifi_password/);
    }
  });
});

function compose(method: AccessMethodResolution["method"], detail?: AccessMethodResolution): string {
  const context = conversationContext({ phase: "pre_stay" as never });
  context.guest = {
    ...context.guest,
    access: { ...context.guest.access, accessMethod: method, ...(detail ? { accessDetail: { ...detail, method } } : {}) },
  } as never;
  const history = normalizeHistory(
    [row({ id: MSG, created_at: "2026-11-03T10:00:00.000000+00:00", content: "Como eu entro?" })],
    { conversationId: CONV, currentMessageId: MSG },
  );
  const out = composeTurnPrompt({ context, history }, { guard: TEST_GUARD });
  if (out.kind !== "prompt") throw new Error(out.kind);
  return out.prompt.messages[0]!.content as string;
}

describe("fato ctx:metodo_de_acesso", () => {
  it("smart lock sem código ⇒ autonomo_nao_configurado, configuração não cadastrada, origem oficial", () => {
    const u = compose("autonomous_unconfigured", r(ok("smartlock"), "absent"));
    expect(u).toContain('"metodo":"autonomo_nao_configurado"');
    expect(u).toContain('"configuracao_credencial":"nao_cadastrada"');
    expect(u).toContain('"origem":"anuncio_oficial"');
    expect(u).not.toContain('"metodo":"presencial"');
  });
  it("host_checkin com credencial ⇒ presencial e conflito explícito (vale o anúncio)", () => {
    const u = compose("in_person", r(ok("host_checkin"), "present"));
    expect(u).toContain('"metodo":"presencial"');
    expect(u).toContain("anuncio_diz_presencial_e_ha_credencial_cadastrada_vale_o_anuncio");
  });
  it("não comprovado orienta a não presumir entrega presencial", () => {
    const u = compose("unknown", r(ok("other_checkin"), "absent"));
    expect(u).toContain('"metodo":"nao_comprovado"');
    expect(u).toContain("nem_entrega_presencial");
  });
  it("sem detalhe (chamador antigo) continua funcionando", () => {
    expect(compose("autonomous")).toContain('"metodo":"autonomo"');
  });
  it("origem em correspondência explícita (parecer do GPT): oficial, cadastro, ou não comprovada", () => {
    const origem = (u: string) => {
      const i = u.indexOf('"id":"ctx:metodo_de_acesso"');
      const j = u.indexOf('"id":"ctx:', i + 5);
      return /"origem":"([a-z_]+)"/.exec(u.slice(i, j < 0 ? undefined : j))?.[1];
    };
    expect(origem(compose("autonomous", r(ok("smartlock"), "present")))).toBe("anuncio_oficial");
    expect(origem(compose("autonomous", r(ok("other_checkin"), "present")))).toBe("cadastro_do_imovel");
    expect(origem(compose("unknown", r(ok("other_checkin"), "absent")))).toBe("nao_comprovada");
    expect(origem(compose("unknown", r({ read: "failed" }, "unknown")))).toBe("nao_comprovada");
    expect(origem(compose("autonomous"))).toBe("nao_comprovada"); // sem detalhe: nunca inventa procedência
  });
});

describe("roteiro", () => {
  for (const surface of ["airbnb", "whatsapp", "guide_chat"] as const)
    it(`${surface}: autonomo_nao_configurado nunca é presencial nem inventa código`, () => {
      const p = buildSystemPrompt(surface);
      expect(p).toMatch(/autonomo_nao_configurado ⇒ a entrada é autônoma, nunca diga que é presencial/);
      expect(p).toMatch(/nada de marcador nem código inventado/);
    });
  // 25/12 (M7.5.32): condução de ponta a ponta, princípio e contexto, sem lista de palavras.
  for (const surface of ["airbnb", "whatsapp", "guide_chat"] as const)
    it(`${surface}: cruza o que o hóspede disse com os fatos do imóvel e, faltando dado de acesso, conduz e encaminha em silêncio`, () => {
      const p = buildSystemPrompt(surface);
      expect(p).toMatch(/Cruze o que a pessoa disse .* com os fatos do imóvel que tocam o assunto e tire a conclusão óbvia/);
      expect(p).toMatch(/Cruze o que a pessoa disse sobre si, o grupo e os planos com os fatos do imóvel/);
      expect(p).toMatch(/encaminhe em silêncio no mesmo turno com a pergunta objetiva à equipe/);
      expect(p).toMatch(/não conte ao hóspede que acionou a equipe e, se ele perguntar, não negue/);
      expect(p).toMatch(/senha só retida pela janela de 24 h não é falta e não chama a equipe/);
      expect(p).toMatch(/urgência normal se a chegada está longe e alta só quando é iminente ou o hóspede está no local/);
      expect(p).toMatch(/pergunta já aberta com a equipe não se repete/);
    });
  // 25/12 (regra do titular): com as informações em mãos a IA conduz a primeira queixa de acesso, sem alerta.
  for (const surface of ["airbnb", "whatsapp", "guide_chat"] as const)
    it(`${surface}: a primeira queixa de acesso se conduz; a equipe só quando a condução não resolve ou há risco`, () => {
      const p = buildSystemPrompt(surface);
      expect(p).toMatch(/conduza de ponta a ponta, sem avisar a equipe/);
      expect(p).toMatch(/Uma queixa só não prova falha, porque muita gente digita errado/);
      expect(p).toMatch(/acione a equipe então, sem insistir/);
      expect(p).toMatch(/quando o que falta não depende da pessoa/);
      expect(p).toMatch(/Se alguém estiver exposto a risco, acione a equipe na hora, sem sequência de diagnóstico/);
      expect(p).not.toMatch(/falta de água ou energia, fechadura travada/);
    });
  // 25/12: a IA prometeu "instruções de acesso serão enviadas antes da chegada" sem ninguém ter dito isso na conversa.
  for (const surface of ["airbnb", "whatsapp", "guide_chat"] as const)
    it(`${surface}: envio futuro só com quem envia e quando no contexto; sem ordem de prometer instruções`, () => {
      const p = buildSystemPrompt(surface);
      expect(p).not.toMatch(/instruções de acesso chegam antes da chegada/);
      expect(p).toMatch(/Só afirme envio ou entrega futura quando o contexto mostrar quem envia e quando, ou quando você acionar a equipe neste mesmo turno \(e então sem prazo\)/);
      expect(p).toMatch(/encaminhe NO MESMO turno com urgência alta/); // chegada em andamento: aviso à equipe real, no turno
      expect(p).toMatch(/com o hóspede já no local sem código, urgência alta/);
    });
});
