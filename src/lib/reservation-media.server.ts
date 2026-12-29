import { signGuestPass, verifyGuestPass } from "./guest-pass.server";
import { getRequestUrl } from "@tanstack/react-start/server";

// The token names a record and the verified operator, never a storage path.
export function reservationMediaUrl(recordId: string, userId: string, origin: string): string {
  const token = signGuestPass(`reservation-media:${recordId}`, userId, 15 / 1440);
  return `${origin}/api/public/reservation-media?id=${encodeURIComponent(recordId)}&token=${encodeURIComponent(token)}`;
}

/** A stored path belongs to a record only when it sits under that record's property folder. */
export function isOwnPropertyPath(propertyId: unknown, path: unknown): boolean {
  return typeof propertyId === "string" && typeof path === "string"
    && /^[0-9a-f-]{36}$/i.test(propertyId) && path.startsWith(`${propertyId}/`) && !path.includes("..");
}

/** Storage paths per database read: each is ~120 characters and travels in the request address. */
export const MEDIA_PATHS_PER_READ = 40;

type MediaClient = { from: (table: string) => any };
export async function reservationMediaLinks(db: MediaClient, paths: string[], userId: string) {
  const out = new Map<string, string>();
  if (!paths.length) return out;
  // Mint only from records the caller can currently read through RLS.
  // The paths travel in the request address, which the database API refuses past a few kilobytes (measured
  // 29/12/2026: 150 paths answered, 200 came back "400 Bad Request" and the whole Registros list failed).
  // Read them in small lots, all at once; one refused lot still fails the read (never a partial gallery).
  const unique = Array.from(new Set(paths));
  const lots: string[][] = [];
  for (let i = 0; i < unique.length; i += MEDIA_PATHS_PER_READ) lots.push(unique.slice(i, i + MEDIA_PATHS_PER_READ));
  const reads = await Promise.all(
    lots.map((lot) => db.from("reservation_records").select("id, property_id, storage_path").in("storage_path", lot)),
  );
  if (reads.some((r: { error?: unknown }) => r.error)) throw new Error("Não foi possível consultar os arquivos da reserva.");
  const origin = getRequestUrl().origin;
  for (const { data } of reads as Array<{ data: Array<{ id: string; property_id: string; storage_path: string | null }> | null }>) {
    for (const row of data ?? []) {
      if (row.storage_path && isOwnPropertyPath(row.property_id, row.storage_path)) out.set(row.storage_path, reservationMediaUrl(row.id, userId, origin));
    }
  }
  return out;
}

type ServingClient = MediaClient & { rpc: any; storage: any };
export async function serveReservationMedia(request: Request, db: ServingClient, fetcher: typeof fetch = fetch): Promise<Response> {
  const url = new URL(request.url);
  const id = url.searchParams.get("id") ?? "";
  const denied = () => new Response("Acesso negado.", { status: 403 });
  if (!/^[0-9a-f-]{36}$/i.test(id)) return denied();
  const userId = verifyGuestPass(url.searchParams.get("token"), `reservation-media:${id}`);
  if (!userId || !/^[0-9a-f-]{36}$/i.test(userId)) return denied();
  const { data: record, error } = await db.from("reservation_records")
    .select("property_id, storage_path").eq("id", id).maybeSingle();
  if (error || !record?.storage_path) return denied();
  // The file must live in the folder of the record's own property (every stored path starts with it).
  if (!isOwnPropertyPath(record.property_id, record.storage_path)) return denied();
  // Re-evaluate access on EVERY request. Never redirect to a signed storage URL.
  const { data: allowed, error: accessError } = await db.rpc("user_can_access_property", {
    _user_id: userId, _property_id: record.property_id,
  });
  if (accessError || allowed !== true) return denied();
  // Keep large videos streaming and preserve seeking. The internal link is never returned.
  const { data: signed, error: signError } = await db.storage
    .from("reservation-records").createSignedUrl(record.storage_path, 30);
  if (signError || !signed?.signedUrl) return new Response("Arquivo indisponível.", { status: 404 });
  const range = request.headers.get("range");
  const upstream = await fetcher(signed.signedUrl, {
    headers: range ? { Range: range } : {}, signal: AbortSignal.timeout(15_000), redirect: "error",
  });
  if (!upstream.ok) return new Response("Arquivo indisponível.", { status: 404 });
  const mime = upstream.headers.get("content-type") ?? "application/octet-stream";
  const safeMedia = /^(image\/(jpeg|png|webp|gif|avif)|video\/(mp4|webm|quicktime)|audio\/(mpeg|mp4|ogg|webm|wav))(;|$)/i.test(mime);
  const headers = new Headers({
    "Content-Type": safeMedia ? mime : "application/octet-stream",
    "Content-Disposition": safeMedia ? "inline" : "attachment",
    "Cache-Control": "private, no-store",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
  });
  for (const name of ["content-range", "accept-ranges", "content-length"]) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(upstream.body, { status: upstream.status, headers });
}