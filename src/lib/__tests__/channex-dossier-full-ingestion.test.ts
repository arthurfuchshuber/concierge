import { describe, expect, it } from "vitest";
import { buildListingFacts, checkoutTasksNode, feeLine, normalizeListing, weekdayRestrictionLines } from "@/lib/channex-listing.server";
import { buildPlaybook, type PlaybookSource } from "@/lib/playbook-build";
import { PLAYBOOK_LISTING_FIELDS, dossierListingSettings } from "@/lib/playbook-listing-fields";
import { checkoutTaskLines, discoverChannexFacts } from "@/lib/airbnb-host-api";
import { groupOfRow } from "@/lib/playbook-catalog";

const settings = {
  booking_setting: {
    check_in_time_start: "15",
    check_out_time: 11,
    guest_controls: { allows_pets_as_host: true, pet_capacity: 2, allows_smoking_as_host: false },
  },
  pricing_setting: {
    default_daily_price: 250,
    guests_included: 2,
    price_per_extra_person: 40,
    weekly_price_factor: 0.9,
    monthly_price_factor: 0.75,
    security_deposit: 500,
    standard_fees: [
      { fee_type: "PASS_THROUGH_CLEANING_FEE", amount: 120, charge_period: "PER_BOOKING", charge_type: "PER_GROUP" },
      { fee_type: "PASS_THROUGH_SHORT_TERM_CLEANING_FEE", amount: 60, charge_period: "PER_BOOKING", charge_type: "PER_GROUP" },
      { fee_type: "PASS_THROUGH_PET_FEE", amount: 50, charge_period: "PER_BOOKING", charge_type: "PER_PET" },
      { fee_type: "PASS_THROUGH_MANAGEMENT_FEE", amount: 35.5, charge_period: "PER_NIGHT", charge_type: "PER_PERSON" },
      { fee_type: "PASS_THROUGH_COMMUNITY_FEE", amount: 20, charge_period: "PER_BOOKING", charge_type: "PER_GROUP" },
      { fee_type: "PASS_THROUGH_LINEN_FEE", amount: 15, charge_period: "PER_BOOKING", charge_type: "PER_GROUP" },
    ],
  },
  availability_rule: {
    default_min_nights: 2,
    default_max_nights: 30,
    day_of_week_check_in: [{ day_of_week: 5 }, { day_of_week: 6 }],
    day_of_week_check_out: [0, 1],
    day_of_week_min_nights: [{ day_of_week: 5, min_nights: 3 }],
    turnover_days: { days: 1 },
    min_price_mode: "smart",
  },
  checkout_tasks: { THROW_TRASH_AWAY: { is_present: true }, TURN_THINGS_OFF: { is_present: true }, LOCK_UP: { is_present: false }, ADDITIONAL_REQUESTS: { is_present: true, task_detail: "Deixe as chaves no cofre" } },
};
const facts = normalizeListing({ title: "Studio 101", city: "Foz" }, settings);
const fact = (k: string) => facts.find((f) => f.key === k)?.content ?? "";

describe("Channex: taxas, descontos e regras de estadia no Dossiê", () => {
  it("formata todas as taxas com valor, período e tipo de cobrança", () => {
    const p = fact("precos");
    expect(p).toContain("Taxa de limpeza: R$ 120,00 por reserva, por grupo");
    expect(p).toContain("Taxa de limpeza para estadias curtas: R$ 60,00 por reserva, por grupo");
    expect(p).toContain("Taxa pet: R$ 50,00 por reserva, por pet");
    expect(p).toContain("Taxa de administração / gestão: R$ 35,50 por noite, por hóspede");
    expect(p).toContain("Taxa comunitária / condomínio: R$ 20,00 por reserva, por grupo");
    expect(p).toContain("Taxa de roupa de cama: R$ 15,00 por reserva, por grupo");
    expect(p).not.toMatch(/PASS_THROUGH/);
  });

  it("taxa desconhecida nunca aparece como código cru; valor ausente não vira linha", () => {
    expect(feeLine({ fee_type: "PASS_THROUGH_NEW_THING_FEE", amount: 10, charge_period: "PER_BOOKING" })).toBe("Taxa de new thing: R$ 10,00 por reserva");
    expect(feeLine({ fee_type: "PASS_THROUGH_PET_FEE" })).toBeNull();
  });

  it("descontos semanal/mensal e caução", () => {
    const p = fact("precos");
    expect(p).toContain("Desconto semanal: 10% de desconto (fator 0,9)");
    expect(p).toContain("Desconto mensal: 25% de desconto (fator 0,75)");
    expect(p).toContain("Caução: R$ 500,00");
  });

  it("restrições por dia da semana e dias de preparação entre reservas", () => {
    const e = fact("estadia");
    expect(e).toContain("Check-in só em: sexta-feira, sábado");
    expect(e).toContain("Check-out só em: domingo, segunda-feira");
    expect(e).toContain("Chegada em sexta-feira: mínimo 3 noite(s)");
    expect(e).toContain("Dias bloqueados entre reservas (preparação): 1");
    expect(weekdayRestrictionLines({ day_of_week_check_in: [0, 1, 2, 3, 4, 5, 6] })).toEqual([]);
  });

  it("tarefas de check-out da Channex viram o fato canônico `tarefas_checkout`, sem duplicar em extra_channex_*", () => {
    expect(fact("tarefas_checkout")).toBe(["• " + checkoutTaskLines(settings.checkout_tasks).join("\n• ")].join(""));
    expect(fact("tarefas_checkout")).toContain("Deixe as chaves no cofre");
    const extras = discoverChannexFacts({}, settings).map((f) => f.key);
    expect(extras.some((k) => /day_of_week|turnover|checkout_tasks/.test(k))).toBe(false);
    expect(extras).toContain("extra_channex_availability_rule_min_price_mode");
  });

  it("lê as tarefas em qualquer forma conhecida da resposta da ação", () => {
    expect(checkoutTaskLines(checkoutTasksNode({ data: { attributes: { check_out_tasks: ["THROW_TRASH_AWAY"] } } }))).toHaveLength(1);
    expect(checkoutTaskLines(checkoutTasksNode({ data: [{ type: "TURN_THINGS_OFF" }] }))).toHaveLength(1);
    expect(checkoutTasksNode(null)).toBeNull();
    expect(checkoutTasksNode({ data: { foo: 1 } })).toBeNull();
  });

  it("Channex vence a página pública na mesma chave; a API do anfitrião vence as duas", () => {
    const pub = { descriptions: [], amenities: [], unavailable: [], checkoutTasks: ["Tarefa da página"] };
    const merged = buildListingFacts({}, settings, pub, null);
    expect(merged.filter((f) => f.key === "tarefas_checkout")).toHaveLength(1);
    expect(merged.find((f) => f.key === "tarefas_checkout")!.content).toContain("Deixe as chaves no cofre");
  });
});

const src = (over: Partial<PlaybookSource> = {}): PlaybookSource => ({
  property: { name: "Studio 101", checkin_time: "15:00", checkout_time: "11:00" },
  faqs: [],
  checkout: [],
  emergency: [],
  manuals: [],
  providers: [],
  entries: [],
  listingFacts: facts,
  listingSettings: dossierListingSettings(settings),
  listingEditable: true,
  ...over,
});
const rows = (s: PlaybookSource) => buildPlaybook(s).flatMap((x) => x.rows.map((r) => ({ ...r, section: x.num })));
const row = (s: PlaybookSource, id: string) => rows(s).find((r) => r.id === id);

describe("Dossiê: projeção das taxas e tarefas do anúncio", () => {
  // 15/12/2026: taxas, hóspedes incluídos e preparação passaram a ser editáveis (o Airbnb aceita a alteração).
  const EDITABLE = ["taxa_de_limpeza", "taxa_de_limpeza_curta", "taxa_pet", "taxa_pet_periodo", "taxa_pet_base", "taxa_de_gestao", "taxa_de_condominio", "taxa_de_roupa_de_cama", "hospedes_incluidos", "valor_por_hospede_extra", "preparacao_entre_reservas"];
  const READ_ONLY = ["caucao", "descontos_do_anuncio"];

  it("taxas do anúncio: editáveis com o anúncio conectado, nunca excluíveis, públicas", () => {
    for (const k of EDITABLE) {
      const r = row(src(), `f:${k}`)!;
      expect(r, k).toBeDefined();
      expect(r.empty, k).toBe(false);
      expect(r.edit, k).not.toBeNull();
      expect(r.deletable, k).toBe(false);
      expect(r.au, k).toBe("P");
      expect(row(src({ listingEditable: false }), `f:${k}`)!.edit, k).toBeNull();
      expect(rows(src()).filter((x) => x.id === `f:${k}`), k).toHaveLength(1);
    }
    expect(row(src(), "f:taxa_de_limpeza")).toMatchObject({ raw: "120", value: "R$ 120,00 por reserva", edit: "int", section: 5 });
    expect(row(src(), "f:taxa_pet")).toMatchObject({ raw: "50", value: "R$ 50,00 por reserva, por animal" });
    expect(row(src(), "f:taxa_pet_base")).toMatchObject({ raw: "PER_PET", value: "Por animal", edit: "choice" });
    expect(row(src(), "f:preparacao_entre_reservas")).toMatchObject({ raw: "1", value: "1 dia antes e depois" });
    expect(row(src(), "f:valor_por_hospede_extra")).toMatchObject({ raw: "40", value: "R$ 40,00" });
    // A linha combinada antiga deu lugar às duas editáveis; nada aparece duas vezes.
    expect(row(src(), "f:taxa_hospede_adicional")).toBeUndefined();
    expect(row(src(), "f:outras_taxas_do_anuncio")!.empty).toBe(true);
  });

  it("o que o Airbnb não aceita receber continua somente leitura", () => {
    for (const k of READ_ONLY) {
      const r = row(src(), `f:${k}`)!;
      expect(r.empty, k).toBe(false);
      expect(r.edit, k).toBeNull();
      expect(r.deletable, k).toBe(false);
    }
    expect(row(src(), "f:caucao")!.section).toBe(4);
  });

  it("sem os dados estruturados (tela antiga ou IA), as linhas de texto continuam como eram", () => {
    const s0 = src({ listingSettings: undefined as never });
    expect(row(s0, "f:taxa_de_gestao")!.raw).toBe("Taxa de administração / gestão: R$ 35,50 por noite, por hóspede");
    expect(row(s0, "f:taxa_de_gestao")!.edit).toBeNull();
    expect(row(s0, "f:taxa_hospede_adicional")!.edit).toBeNull();
    expect(row(s0, "f:outras_taxas_do_anuncio")!.raw).toBe("Taxa comunitária / condomínio: R$ 20,00 por reserva, por grupo\nTaxa de roupa de cama: R$ 15,00 por reserva, por grupo");
  });

  it("tarefas de check-out do anúncio: linha própria, editável com anúncio conectado (Fase 46), nunca excluível", () => {
    const r = row(src(), "f:checklist_de_saida_anuncio")!;
    expect(r.edit).toBe("textarea");
    expect(r.deletable).toBe(false);
    expect(r.obs).toBe("Tarefas de check-out cadastradas no anúncio do Airbnb. Editar aqui atualiza o anúncio. A IA usa com o hóspede que tem reserva.");
    expect(r.obs).not.toMatch(/channex/i);
    expect(r.raw).toContain("Deixe as chaves no cofre");
    // O checklist manual da equipe continua editável.
    expect(row(src(), "f:checklist_de_saida")!.edit).toBe("textarea");
  });

  it("sem dado do anúncio, as linhas ficam vazias (ocultas na tela)", () => {
    const r = row(src({ listingFacts: [], listingSettings: {}, listingEditable: false }), "f:taxa_de_gestao")!;
    expect(r.empty).toBe(true);
    expect(r.edit).toBeNull();
  });

  it("campos com envio ao anúncio continuam editáveis quando o anúncio é editável", () => {
    for (const f of PLAYBOOK_LISTING_FIELDS) {
      const r = row(src(), `f:${f.key}`)!;
      expect(r.edit, f.key).toBe(f.kind === "boolean" ? "bool" : "int");
    }
    for (const f of PLAYBOOK_LISTING_FIELDS) expect(row(src({ listingEditable: false }), `f:${f.key}`)!.edit, f.key).toBeNull();
  });

  it("horários de check-in/out mantêm a edição ativa (envio ao anúncio pelas partes)", () => {
    expect(row(src(), "f:horario_de_check_in")!.edit).toBe("parts");
    expect(row(src(), "f:horario_de_check_out")!.edit).toBe("parts");
  });

  it("dados descobertos do canal (extra_channex_*) entram somente leitura (calendário/preço na seção 4); vazio fica de fora", () => {
    const extra = [
      { key: "extra_channex_availability_rule_min_price_mode", title: "Availability rule min price mode (Channex)", content: "smart" },
      { key: "extra_channex_pricing_availability_model_fee_mode", title: "Pricing availability model fee mode (Channex)", content: "linked" },
      { key: "extra_channex_meta_picture_count", title: "Meta picture count (Channex)", content: "12" },
      { key: "extra_channex_pricing_setting_vazio", title: "Vazio (Channex)", content: "  " },
    ];
    const all = rows(src({ listingFacts: [...facts, ...extra] }));
    // Campo simples do bloco de disponibilidade virou linha EDITÁVEL própria (16/12/2026) e não se repete como leitura.
    expect(all.some((x) => x.id === "f:extra_channex_availability_rule_min_price_mode")).toBe(false);
    expect(all.find((x) => x.id === "f:anuncio_campo__availability__min_price_mode")).toMatchObject({ raw: "smart", edit: "text" });
    const r = all.find((x) => x.id === "f:extra_channex_pricing_availability_model_fee_mode")!;
    expect(r.section).toBe(4);
    expect(r.edit).toBeNull();
    expect(r.deletable).toBe(false);
    expect(r.label).not.toMatch(/Channex/);
    expect(groupOfRow(r.id)).toBe("Outros dados do anúncio");
    // Fase 55 (materialização universal): todo fato do anúncio vira linha, inclusive o que não é de calendário/preço.
    expect(all.find((x) => x.id === "f:extra_channex_meta_picture_count")).toMatchObject({ value: "12", edit: null, section: 1 });
    expect(all.some((x) => x.id === "f:extra_channex_pricing_setting_vazio")).toBe(false);
  });
});
