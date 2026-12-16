import { describe, expect, it } from "vitest";
import { hasMaskedSensitive, isBlankOrMasked, mergeUnmaskedChannexPayload, overlayFromSource } from "@/lib/channex-unmask";

const NOTES = "Listing Base Price: 288.90\nCleaning Fee: 100.00\n";
const RM = JSON.stringify({ reservation: { status_type: "accept", guest_preferred_locale: "es", guest_details: { number_of_adults: 2 } } });
const first = { status: "new", amount: "318.07", notes: NOTES, raw_message: RM, rooms: [{ amount: "318.07" }] };
const second = { status: "modified", amount: "320.00", notes: "***", raw_message: "***", rooms: [{ amount: "320.00" }] };

describe("mergeUnmaskedChannexPayload", () => {
  it.each(["__proto__", "constructor", "prototype"])("drops unsafe %s keys from incoming and historical branches", (key) => {
    const unsafe = JSON.parse(`{"${key}":{"amount":999},"notes":"real","raw_message":{"reservation":{"${key}":{"amount":999},"status":"accept"}},"rooms":[{"${key}":{},"amount":250}]}`);
    for (const current of [null, unsafe]) {
      const out = mergeUnmaskedChannexPayload(current, unsafe);
      expect(Object.getPrototypeOf(out)).toBe(Object.prototype);
      expect(Object.hasOwn(out, key)).toBe(false);
      expect(Object.hasOwn(out.raw_message.reservation, key)).toBe(false);
      expect(Object.hasOwn(out.rooms[0], key)).toBe(false);
      expect(out.amount).toBeUndefined();
      expect(out.rooms[0].amount).toBe(250);
      expect(mergeUnmaskedChannexPayload(out, unsafe)).toEqual(out);
    }
    const retained = mergeUnmaskedChannexPayload(unsafe, { notes: "***", raw_message: "***" });
    expect(typeof retained.raw_message).toBe("object");
    const raw = retained.raw_message as unknown as { reservation: Record<string, unknown> };
    expect(Object.hasOwn(raw.reservation, key)).toBe(false);
  });
  it("sanitizes JSON-text raw messages and newly introduced branches", () => {
    const incoming = JSON.parse('{"fresh":{"__proto__":{"amount":999}},"raw_message":"{\\"reservation\\":{\\"constructor\\":{},\\"status\\":\\"accept\\"}}"}');
    const out = mergeUnmaskedChannexPayload({}, incoming);
    expect(out.fresh).toEqual({});
    expect(JSON.parse(out.raw_message)).toEqual({ reservation: { status: "accept" } });
  });
  it("revisão mascarada não destrói notes/raw_message reais já guardados", () => {
    const out = mergeUnmaskedChannexPayload(first, second);
    expect(out.notes).toBe(NOTES);
    expect(out.raw_message).toBe(RM);
    // fora do ramo protegido, a revisão nova vale
    expect(out.status).toBe("modified");
    expect(out.amount).toBe("320.00");
    expect(out.rooms).toEqual([{ amount: "320.00" }]);
  });
  it.each([null, "", "  ", "***", "• • •"])("valor %j também não apaga", (v) => {
    expect(mergeUnmaskedChannexPayload(first, { ...second, notes: v }).notes).toBe(NOTES);
  });
  it("dado real novo e diferente substitui", () => {
    expect(mergeUnmaskedChannexPayload(first, { ...second, notes: "Cleaning Fee: 120.00" }).notes).toBe("Cleaning Fee: 120.00");
  });
  it("dentro do raw_message: nó mascarado mantém o real; nó novo real entra; formato texto JSON preservado", () => {
    const inc = { ...second, raw_message: JSON.stringify({ reservation: { status_type: "accepted", guest_preferred_locale: "***", guest_details: null } }) };
    const out = mergeUnmaskedChannexPayload(first, inc);
    expect(typeof out.raw_message).toBe("string");
    expect(JSON.parse(out.raw_message as string)).toEqual({
      reservation: { status_type: "accepted", guest_preferred_locale: "es", guest_details: { number_of_adults: 2 } },
    });
  });
  it("chave derrubada pela máscara dentro do raw_message continua", () => {
    const out = mergeUnmaskedChannexPayload(first, { ...second, raw_message: JSON.stringify({ reservation: { status_type: "accept" } }) });
    expect(JSON.parse(out.raw_message as string).reservation.guest_preferred_locale).toBe("es");
  });
  it("envelope antigo { attributes }: protege em qualquer profundidade", () => {
    const out = mergeUnmaskedChannexPayload({ attributes: first }, { attributes: second });
    expect(out.attributes.notes).toBe(NOTES);
  });
  it("nada guardado: devolve como veio; idempotente", () => {
    expect(mergeUnmaskedChannexPayload(null, second)).toBe(second);
    const once = mergeUnmaskedChannexPayload(first, second);
    expect(mergeUnmaskedChannexPayload(once, second)).toEqual(once);
  });
  it("fora do ramo protegido, nulo é mudança legítima", () => {
    expect(mergeUnmaskedChannexPayload({ ...first, arrival_hour: "15:00" }, { ...second, arrival_hour: null }).arrival_hour).toBeNull();
  });
});

describe("detecção e fonte alternativa (pedido de reserva)", () => {
  it("hasMaskedSensitive só acusa notes/raw_message", () => {
    expect(hasMaskedSensitive(second)).toBe(true);
    expect(hasMaskedSensitive(first)).toBe(false);
    expect(hasMaskedSensitive({ attributes: { notes: "***" } })).toBe(true);
    expect(hasMaskedSensitive({ customer: { name: "***" } })).toBe(false);
    expect(isBlankOrMasked(0)).toBe(false);
  });
  it("overlayFromSource leva o bms do pedido (raw_message objeto) para a revisão (raw_message texto)", () => {
    const bms = { notes: NOTES, raw_message: JSON.parse(RM) };
    const out = overlayFromSource(second, bms);
    expect(out.notes).toBe(NOTES);
    expect(typeof out.raw_message).toBe("string");
    expect(JSON.parse(out.raw_message as string)).toEqual(JSON.parse(RM));
    expect(out.status).toBe("modified");
  });
  it("fonte também mascarada: nada muda", () => {
    expect(overlayFromSource(second, { notes: "***", raw_message: "***" })).toEqual(second);
  });
});
