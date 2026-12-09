// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearPendingOnboarding, hasPendingOnboarding } from "@/components/GuideAccessGate";
import { setImpersonation } from "@/hooks/useImpersonation";
import { statusChip, statusDot, statusStyle, statusText } from "@/lib/stakeholder-status";

/** Navegador em modo privado / WebView: todo acesso ao armazenamento lança. */
function blockStorage() {
  const boom = () => {
    throw new DOMException("blocked", "SecurityError");
  };
  for (const proto of [Storage.prototype]) {
    vi.spyOn(proto, "getItem").mockImplementation(boom);
    vi.spyOn(proto, "setItem").mockImplementation(boom);
    vi.spyOn(proto, "removeItem").mockImplementation(boom);
  }
}

describe("fase 11: armazenamento bloqueado não quebra o guia nem o painel", () => {
  beforeEach(blockStorage);
  afterEach(() => vi.restoreAllMocks());

  it("onboarding pendente vira false e limpar não lança", () => {
    expect(hasPendingOnboarding("casa")).toBe(false);
    expect(() => clearPendingOnboarding("casa")).not.toThrow();
  });

  it("setImpersonation não lança com sessionStorage bloqueado", () => {
    expect(() => setImpersonation({ userId: "u1", name: "X", email: null })).not.toThrow();
    expect(() => setImpersonation(null)).not.toThrow();
  });
});

describe("fase 11: alertas de stakeholder usam o token warning", () => {
  const alert = ["documentation", "contract", "signature", "paused", "canceling"];
  it.each(alert)("%s", (s) => {
    expect(statusStyle(s)).toBe("border-warning/30 bg-warning/10 text-warning");
    expect(statusChip(s)).toBe("bg-warning/15 text-warning");
    expect(statusDot(s)).toBe("bg-warning");
    expect(statusText(s)).toBe("text-warning");
  });
});
