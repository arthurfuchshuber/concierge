import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

it("mantém a chave pública do cartão quando a publicação não injeta a variável", async () => {
  vi.stubEnv("VITE_STRIPE_PUBLISHABLE_KEY", "");
  const { STRIPE_PUBLISHABLE_KEY } = await import("@/components/billing/CardSetupDialog");
  expect(STRIPE_PUBLISHABLE_KEY).toMatch(/^pk_live_/);
});

it("usa a chave do ambiente quando ela existe", async () => {
  vi.stubEnv("VITE_STRIPE_PUBLISHABLE_KEY", "pk_test_ambiente");
  const { STRIPE_PUBLISHABLE_KEY } = await import("@/components/billing/CardSetupDialog");
  expect(STRIPE_PUBLISHABLE_KEY).toBe("pk_test_ambiente");
});
