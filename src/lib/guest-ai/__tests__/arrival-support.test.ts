/**
 * Apoio prático ao acesso no check-in (diretiva de 11/11/2026, anti-engessamento): chegada tranquila sem
 * interrogatório; dificuldade relatada ⇒ instrução imediata do dossiê em 2–3 frases + checagem breve; sucesso ⇒
 * encerramento sóbrio. Comportamento do modelo é guiado por roteiro; aqui se conferem o roteiro, o exemplo de ouro
 * e a trava que impede prometer entrada antecipada.
 */
import { describe, expect, it } from "vitest";
import { analyzeReplyCommitments } from "@/lib/guest-ai/validation/commitment-text";

describe("dificuldade de acesso relatada", () => {
  it("entrada antecipada prometida no texto continua sendo compromisso detectado (sem autorização ⇒ bloqueado)", () => {
    const kinds = analyzeReplyCommitments("Pode deixar, vou liberar a sua entrada antecipada às 11h.", { officialCheckin: "15:00", officialCheckout: "11:00" }).claims.map((c) => c.kind);
    expect(kinds).toContain("early_checkin");
    const ok = analyzeReplyCommitments("Nosso check-in é às 15h. Faremos o possível para liberar antes se a casa ficar pronta.", { officialCheckin: "15:00", officialCheckout: "11:00" }).claims.map((c) => c.kind);
    expect(ok).not.toContain("early_checkin");
  });
});
