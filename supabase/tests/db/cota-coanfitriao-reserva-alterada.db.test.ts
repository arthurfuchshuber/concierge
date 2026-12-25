import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ID, P } from "@/lib/__tests__/support/h1-profiles";
import { psql, startDb, stopDb } from "./harness";

/**
 * Cota do coanfitrião em reserva alterada (25/12/2026), contra Postgres real e efêmero: aplica a migration de 17/12 e,
 * por cima, a nova. Grava como o webhook (upsert com `on conflict`), com os números de produção.
 */
const mig = (f: string) => readFileSync(join(process.cwd(), "supabase/migrations", f), "utf8");
const BASE = mig("20261217180000_blindagem_divisao_coanfitriao.sql");
const NOVA = mig("20261225190000_cota_coanfitriao_reserva_alterada.sql");

const PA = ID.PROP_A1;
const PB = ID.PROP_B;
const HM = "8542cc50-507a-44af-99a7-c0b5b35a0176";
const SEXTA = "53453cdd-93c0-4b85-bc41-440a9e02ed64";

const SEED = `
INSERT INTO auth.users (id) VALUES ('${P.OWNER_A}'),('${P.OWNER_B}');
INSERT INTO public.properties (id, owner_id) VALUES ('${PA}', '${P.OWNER_A}'), ('${PB}', '${P.OWNER_B}');
CREATE TABLE public.property_reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), property_id uuid NOT NULL, source text NOT NULL, external_uid text NOT NULL,
  status text NOT NULL DEFAULT 'confirmed', net_total numeric, cleaning_fee numeric, cohost_payout numeric, host_net_payout numeric,
  financial_breakdown jsonb, raw_payload jsonb, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE (property_id, source, external_uid));
`;

type V = {
  net: number;
  limpeza?: number | null;
  cota: number | null;
  status?: string;
  pago?: number;
};
/** Mesmo caminho do webhook: upsert por (property_id, source, external_uid). */
const aviso = (prop: string, uid: string, v: V, id?: string) =>
  psql(`INSERT INTO public.property_reservations (${id ? "id," : ""} property_id, source, external_uid, status, net_total, cleaning_fee, cohost_payout, host_net_payout, raw_payload)
    VALUES (${id ? `'${id}',` : ""} '${prop}','channex','${uid}','${v.status ?? "confirmed"}',${v.net},${v.limpeza ?? "null"},${v.cota ?? "null"},${v.net - (v.cota ?? 0)},
      '${JSON.stringify({ meta: v.pago == null ? {} : { paid_out_amount: String(v.pago) } })}')
    ON CONFLICT (property_id, source, external_uid) DO UPDATE SET status=excluded.status, net_total=excluded.net_total, cleaning_fee=excluded.cleaning_fee,
      cohost_payout=excluded.cohost_payout, host_net_payout=excluded.host_net_payout, raw_payload=excluded.raw_payload;`);
const ler = (uid: string) =>
  psql(
    `SELECT concat_ws('|', coalesce(round(cohost_payout,2)::text,'-'), coalesce(round(cohost_payout_estimate,2)::text,'-'), round(host_net_payout,2)::text) FROM public.property_reservations WHERE external_uid='${uid}'`,
  );
const eventos = (uid: string, kind: string) =>
  psql(
    `SELECT count(*) FROM public.reservation_payout_events e JOIN public.property_reservations r ON r.id=e.reservation_id WHERE r.external_uid='${uid}' AND e.kind='${kind}'`,
  );

describe("cota do coanfitrião em reserva alterada", () => {
  beforeAll(() => {
    startDb(SEED);
    psql(BASE);
    // fotografia de antes: a 6ª reserva com a cota antiga e uma das 5 já corrigida
    aviso(PB, "SEXTA", { net: 905.99, limpeza: 260, cota: 302.2 }, SEXTA);
    aviso(PB, "HMHR", { net: 1537.6, limpeza: 260, cota: 532.87 }, HM);
    psql(
      `UPDATE public.property_reservations SET cohost_payout=643.28, host_net_payout=894.32 WHERE id='${HM}'`,
    );
    psql(NOVA);
    psql(NOVA); // idempotente
    aviso(PA, "BASE", { net: 1000, limpeza: 200, cota: 440 }); // limpeza + 30%
  });
  afterAll(() => stopDb());

  it("a migration corrige a 6ª reserva e registra cada cota defasada uma única vez", () => {
    expect(ler("SEXTA")).toBe("452.19|-|453.80");
    expect(eventos("SEXTA", "real_defasado")).toBe("1");
    expect(eventos("HMHR", "real_defasado")).toBe("1");
  });

  it("aviso antigo repetido não traz de volta a cota errada de uma reserva corrigida", () => {
    aviso(PB, "HMHR", { net: 1537.6, limpeza: 260, cota: 532.87 });
    expect(ler("HMHR")).toBe("643.28|-|894.32");
  });

  it("total novo com a cota antiga: volta para a estimativa, e repetir o aviso não muda nada", () => {
    aviso(PA, "ALT", { net: 1169.57, limpeza: 260, cota: 532.87 });
    expect(ler("ALT")).toBe("532.87|-|636.70");
    for (let i = 0; i < 2; i++) {
      aviso(PA, "ALT", { net: 1537.6, limpeza: 260, cota: 532.87 });
      expect(ler("ALT")).toBe("-|643.28|1537.60");
    }
    expect(eventos("ALT", "real_defasado")).toBe("1");
  });

  it("o valor real correto substitui a estimativa e resiste ao aviso antigo", () => {
    aviso(PA, "ALT", { net: 1537.6, limpeza: 260, cota: 643.28, pago: 894.32 });
    expect(ler("ALT")).toBe("643.28|-|894.32");
    aviso(PA, "ALT", { net: 1537.6, limpeza: 260, cota: 532.87 });
    expect(ler("ALT")).toBe("643.28|-|894.32");
  });

  it("alteração desfeita: a cota da versão original volta a valer", () => {
    aviso(PA, "VOLTA", { net: 1000, limpeza: 200, cota: 440 });
    aviso(PA, "VOLTA", { net: 1500, limpeza: 200, cota: 440 });
    expect(ler("VOLTA")).toBe("-|590.00|1500.00");
    aviso(PA, "VOLTA", { net: 1000, limpeza: 200, cota: 440 });
    expect(ler("VOLTA")).toBe("440.00|-|560.00");
  });

  it("alteração com a cota já atualizada é aceita como real", () => {
    aviso(PA, "OK", { net: 1000, limpeza: 200, cota: 440 });
    aviso(PA, "OK", { net: 1500, limpeza: 200, cota: 590 });
    expect(ler("OK")).toBe("590.00|-|910.00");
  });

  it("alteração sem cota nenhuma também não mantém a cota do total antigo", () => {
    aviso(PA, "SEM", { net: 1000, limpeza: 200, cota: 440 });
    aviso(PA, "SEM", { net: 1500, limpeza: 200, cota: null });
    expect(ler("SEM")).toBe("-|590.00|1500.00");
  });

  it("sem mudança de total, a blindagem de 17/12 segue preservando o real", () => {
    aviso(PA, "BLIND", { net: 1000, limpeza: 200, cota: 440 });
    aviso(PA, "BLIND", { net: 1000, limpeza: 200, cota: null });
    expect(ler("BLIND")).toBe("440.00|-|560.00");
  });

  it("valor fixo ou só limpeza: a mesma cota no total novo continua valendo", () => {
    aviso(PA, "FIXO", { net: 1000.37, limpeza: 200, cota: 153.21 });
    aviso(PA, "FIXO", { net: 1500, limpeza: 200, cota: 153.21 });
    expect(ler("FIXO").split("|")[0]).toBe("153.21");
    aviso(PA, "LIMP", { net: 1000, limpeza: 200, cota: 200 });
    aviso(PA, "LIMP", { net: 1500, limpeza: 200, cota: 200 });
    expect(ler("LIMP").split("|")[0]).toBe("200.00");
  });

  it("repasse já avisado e cancelamento não passam pela checagem de cota defasada", () => {
    aviso(PA, "PAGO", { net: 1000, limpeza: 200, cota: 440 });
    aviso(PA, "PAGO", { net: 560, limpeza: 200, cota: 440, pago: 560 });
    expect(ler("PAGO").split("|")[0]).toBe("440.00");
    aviso(PA, "CANC", { net: 1000, limpeza: 200, cota: 440 });
    aviso(PA, "CANC", { net: 500, limpeza: 200, cota: 440, status: "cancelled" });
    expect(ler("CANC").split("|")[0]).toBe("440.00");
    expect(eventos("PAGO", "real_defasado")).toBe("0");
    expect(eventos("CANC", "real_defasado")).toBe("0");
  });

  it("anúncio sem outra divisão real: usa a da própria reserva, inclusive quando a linha é regravada", () => {
    const PC = "c0c0c0c0-0000-4000-8000-000000000001";
    aviso(PC, "UNICA", { net: 1000, limpeza: 200, cota: 120 }); // 15% sem limpeza
    aviso(PC, "UNICA", { net: 1500, limpeza: 200, cota: 120 });
    expect(ler("UNICA")).toBe("-|195.00|1500.00");
    psql(
      `UPDATE public.property_reservations SET updated_at=updated_at WHERE external_uid='UNICA'`,
    );
    expect(ler("UNICA")).toBe("-|195.00|1500.00");
  });
});
