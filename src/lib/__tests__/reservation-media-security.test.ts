import { beforeEach, describe, expect, it, vi } from "vitest";
import { reservationMediaUrl, serveReservationMedia } from "../reservation-media.server";

const recordId = "11111111-1111-4111-8111-111111111111";
const userId = "22222222-2222-4222-8222-222222222222";
const propertyId = "33333333-3333-4333-8333-333333333333";
function client(allowed = true, path = `${propertyId}/photo.jpg`) {
  const row = { property_id: propertyId, storage_path: path };
  const chain: any = { select: () => chain, eq: () => chain, maybeSingle: async () => ({ data: row }) };
  const sign = vi.fn(async () => ({ data: { signedUrl: "https://storage.example/private" } }));
  return { from: () => chain, rpc: vi.fn(async () => ({ data: allowed })), storage: { from: () => ({ createSignedUrl: sign }) }, sign };
}
describe("revocable reservation media", () => {
  beforeEach(() => vi.stubEnv("GUEST_PASS_SECRET", "test-only-media-signing-secret"));
  it("refuses a forged token before accessing private records", async () => {
    const db = client();
    const result = await serveReservationMedia(new Request(`https://app.example/api/public/reservation-media?id=${recordId}&token=forged`), db);
    expect(result.status).toBe(403);
    expect(db.rpc).not.toHaveBeenCalled();
    expect(db.sign).not.toHaveBeenCalled();
  });
  it("an already-issued link stops working immediately after property access is revoked", async () => {
    const url = reservationMediaUrl(recordId, userId, "https://app.example");
    const db = client(false);
    const result = await serveReservationMedia(new Request(url), db);
    expect(result.status).toBe(403);
    expect(db.rpc).toHaveBeenCalledWith("user_can_access_property", { _user_id: userId, _property_id: propertyId });
    expect(db.sign).not.toHaveBeenCalled();
  });
  it("streams authorized media without disclosing the internal storage link and preserves seeking", async () => {
    const db = client();
    const fetcher = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => new Response("photo", { status: 206, headers: { "content-type": "image/jpeg", "content-range": "bytes 0-4/5" } }));
    const result = await serveReservationMedia(new Request(reservationMediaUrl(recordId, userId, "https://app.example"), { headers: { Range: "bytes=0-4" } }), db, fetcher as typeof fetch);
    expect(result.status).toBe(206);
    expect(result.headers.get("location")).toBeNull();
    expect(result.headers.get("cache-control")).toContain("no-store");
    expect(result.headers.get("content-range")).toBe("bytes 0-4/5");
    expect(await result.text()).toBe("photo");
    expect(fetcher.mock.calls[0]?.[1]).toMatchObject({ headers: { Range: "bytes=0-4" } });
  });
  it("refuses a record whose file sits in another property's folder, before signing anything", async () => {
    const db = client(true, "44444444-4444-4444-8444-444444444444/photo.jpg");
    const result = await serveReservationMedia(new Request(reservationMediaUrl(recordId, userId, "https://app.example")), db);
    expect(result.status).toBe(403);
    expect(db.rpc).not.toHaveBeenCalled();
    expect(db.sign).not.toHaveBeenCalled();
  });
  it("a token for one record cannot be used for another", async () => {
    const url = new URL(reservationMediaUrl(recordId, userId, "https://app.example"));
    url.searchParams.set("id", userId);
    expect((await serveReservationMedia(new Request(url), client())).status).toBe(403);
  });
});