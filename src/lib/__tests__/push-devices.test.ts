// Caso Carolina (02/12/2026): o mesmo iPhone com duas inscrições ativas recebia o alerta duas vezes.
import { describe, expect, it } from "vitest";
import {
  groupSubscriptionsByDevice,
  sendToDeviceGroups,
  type DeviceSubscriptionRow,
} from "@/lib/push-devices.server";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36";

function sub(id: string, over: Partial<DeviceSubscriptionRow> = {}): DeviceSubscriptionRow {
  return {
    id,
    user_id: "u1",
    endpoint: `https://web.push.apple.com/${id}`,
    p256dh: "k",
    auth: "a",
    user_agent: IPHONE,
    last_used_at: null,
    updated_at: null,
    created_at: "2026-11-01T00:00:00Z",
    ...over,
  };
}

describe("push · 1 notificação por aparelho físico", () => {
  it("mesmo iPhone com duas inscrições (dado real de produção) ⇒ 1 aparelho, a mais recente primeiro", () => {
    const groups = groupSubscriptionsByDevice([
      sub("old", { created_at: "2026-11-04T17:46:39Z", updated_at: "2026-11-04T17:46:39Z" }),
      sub("new", { created_at: "2026-11-16T13:43:17Z", updated_at: "2026-11-16T13:43:17Z" }),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0]!.map((s) => s.id)).toEqual(["new", "old"]);
  });
  it("iPhone + Mac da mesma pessoa ⇒ 2 aparelhos", () => {
    expect(
      groupSubscriptionsByDevice([
        sub("a"),
        sub("b", { user_agent: MAC, endpoint: "https://fcm.googleapis.com/b" }),
      ]),
    ).toHaveLength(2);
  });
  it("duas pessoas no mesmo celular (mesmo endpoint) ⇒ 1 aparelho", () => {
    const groups = groupSubscriptionsByDevice([
      sub("a", { user_id: "u1", endpoint: "E" }),
      sub("b", { user_id: "u2", endpoint: "E", updated_at: "2026-12-01T00:00:00Z" }),
    ]);
    expect(groups.flat().map((s) => s.id)).toEqual(["b"]);
  });
  it("pessoas diferentes com o mesmo modelo de iPhone ⇒ aparelhos diferentes", () => {
    expect(
      groupSubscriptionsByDevice([sub("a", { user_id: "u1" }), sub("b", { user_id: "u2" })]),
    ).toHaveLength(2);
  });
  it("sem user_agent não agrupa (não há prova de ser o mesmo aparelho)", () => {
    expect(
      groupSubscriptionsByDevice([sub("a", { user_agent: null }), sub("b", { user_agent: null })]),
    ).toHaveLength(2);
  });

  it("envia só para a mais recente; o mesmo evento nunca chega duas vezes", async () => {
    const calls: string[] = [];
    const res = await sendToDeviceGroups(
      groupSubscriptionsByDevice([sub("old"), sub("new", { updated_at: "2026-12-01T00:00:00Z" })]),
      { title: "t", body: "b" },
      async (subs) => {
        calls.push(...subs.map((s) => s.id));
        return { sent: 1, failed: 0, stale: [] };
      },
    );
    expect(calls).toEqual(["new"]);
    expect(res).toEqual({ sent: 1, failed: 0, stale: [] });
  });
  it("a mais recente morta (410) ⇒ apagada e a próxima do mesmo aparelho assume", async () => {
    const calls: string[] = [];
    const res = await sendToDeviceGroups(
      groupSubscriptionsByDevice([sub("old"), sub("new", { updated_at: "2026-12-01T00:00:00Z" })]),
      { title: "t", body: "b" },
      async (subs) => {
        const id = subs[0]!.id;
        calls.push(id);
        return id === "new"
          ? { sent: 0, failed: 1, stale: ["new"] }
          : { sent: 1, failed: 0, stale: [] };
      },
    );
    expect(calls).toEqual(["new", "old"]);
    expect(res).toEqual({ sent: 1, failed: 1 - 1, stale: ["new"] });
  });
});
