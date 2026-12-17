import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start", () => {
  const make = () => {
    const b: Record<string, unknown> = {};
    b.middleware = () => b;
    b.inputValidator = () => b;
    b.handler = () => async () => null;
    return b;
  };
  return { createServerFn: () => make(), createServerOnlyFn: <T,>(fn: T) => fn };
});
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));
vi.mock("@/lib/maps.functions", () => ({ searchAddressCandidatesGoogle: vi.fn() }));

import { geoCandidateMatches, geoQuery, GEO_MAX_DELTA } from "@/lib/playbook.functions";
import { analyzeReplyCommitments, stripTravelDurations } from "@/lib/guest-ai/validation/commitment-text";
import {
  CRITICAL_ACTION_KINDS,
  requiresExplicitConfirmation,
  type PendingAction,
} from "@/lib/assistant-types";
import { PRINCIPLES } from "@/lib/assistant/principles";

/** Caso "Apartamento em Foz do Iguaçu!" (03/12/2026). */
const ATALAIA = {
  address: "Rua Ataláia, 312, Studio, CEP 85855-715",
  city: "Foz do Iguaçu",
  state: "PR",
  country: "Brasil",
  lat: -25.4952,
  lng: -54.5601,
};

describe("geocoding do Dossiê", () => {
  it("consulta só logradouro e número (sem complemento, sem CEP)", () => {
    expect(geoQuery(ATALAIA)).toBe("Rua Ataláia, 312, Foz do Iguaçu, PR, Brasil");
  });
  it("travessão no cadastro não esconde o número", () => {
    expect(geoQuery({ address: "Rua das Hortênsias, 120 — Centro", city: "Foz do Iguaçu" })).toBe(
      "Rua das Hortênsias, 120, Foz do Iguaçu",
    );
  });
  it("sem rua com número ⇒ não consulta", () => {
    expect(geoQuery({ address: "Studio no centro", city: "Foz do Iguaçu" })).toBe("");
  });
  it("delta de ~800 m", () => {
    expect(GEO_MAX_DELTA).toBe(0.008);
  });
  const ok = geoCandidateMatches(ATALAIA);
  const good = { city: "Foz do Iguaçu", address: "Rua Atalaia, 312", label: "", cep: "85855-715", lat: -25.496, lng: -54.561 };
  it("candidato na mesma rua, CEP e perto ⇒ vale", () => {
    expect(ok(good)).toBe(true);
  });
  it("candidato na Rua Jorge Sanwais (Maracanã) ⇒ recusado", () => {
    expect(ok({ ...good, address: "Rua Jorge Sanwais, 312", cep: "85852-150" })).toBe(false);
    expect(ok({ ...good, address: "Rua Jorge Sanwais, 312" })).toBe(false);
  });
  it("CEP diferente ⇒ recusado", () => {
    expect(ok({ ...good, cep: "85852-150" })).toBe(false);
  });
  it("mesma rua, mas a mais de ~800 m ⇒ recusado", () => {
    expect(ok({ ...good, lat: -25.4952 + 0.0095 })).toBe(false);
  });
  it("outra cidade ⇒ recusado", () => {
    expect(ok({ ...good, city: "Cascavel" })).toBe(false);
  });
});

describe("tempo de trajeto não é compromisso de horário", () => {
  const T = { officialCheckin: "15:00", officialCheckout: "11:00" };
  it.each([
    "Do apartamento até o aeroporto leva cerca de 20 minutos de carro, em trânsito normal.",
    "As Cataratas ficam a 21,8 km, cerca de 1h 20 min de carro.",
    "Você pode chegar ao centro em 1h de ônibus.",
    "A padaria fica a 640 m, uns 8 min a pé.",
  ])("%s", (t) => {
    const a = analyzeReplyCommitments(t, T);
    expect(a.claims).toEqual([]);
    expect(a.unclassifiable).toBe(0);
    expect(a.grantsWithoutOfficialTime).toBe(0);
  });
  it("horário de entrada antecipada continua detectado", () => {
    const a = analyzeReplyCommitments("Pode deixar, você pode entrar às 10h.", T);
    expect(a.claims.map((c) => c.kind)).toContain("early_checkin");
  });
  it("sem contexto de trajeto, a duração não é removida", () => {
    expect(stripTravelDurations("pode entrar às 1h")).toBe("pode entrar às 1h");
    expect(stripTravelDurations("leva 20 minutos de carro")).not.toMatch(/20/);
  });
});

describe("copiloto: ações críticas nunca são automáticas", () => {
  const pa = (kind: string): PendingAction =>
    ({ action: { kind, payload: {} }, confirmLabel: "Ok", preview: [] }) as unknown as PendingAction;
  it("bloqueio Channex, Dossiê, no-show, despesa e lote exigem o clique", () => {
    for (const k of ["manual_block_remove", "dossier_update", "no_show", "ledger_expense", "create_task_bulk", "task_bulk"]) {
      expect(CRITICAL_ACTION_KINDS.has(k as never), k).toBe(true);
      expect(requiresExplicitConfirmation(pa(k)), k).toBe(true);
    }
  });
  it("ação simples segue a preferência da pessoa", () => {
    expect(requiresExplicitConfirmation(pa("create_task"))).toBe(false);
    expect(requiresExplicitConfirmation(null)).toBe(false);
  });
  it("princípios: tempo estimado nas rotas e ações críticas com cartão", () => {
    const all = PRINCIPLES;
    expect(all).not.toMatch(/nunca prometa tempo de deslocamento/);
    expect(all).toMatch(/tempo de deslocamento estimado/);
    expect(all).toMatch(/AÇÕES CRÍTICAS NUNCA SÃO AUTOMÁTICAS/);
    expect(all).toMatch(/remoção de bloqueio no calendário do Airbnb/);
  });
});
