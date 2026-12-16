import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import { mustChangePasswordFromMetadata, PASSWORD_RULES } from "@/lib/password-change-gate";

const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

/**
 * Temporary password → definitive password. NOT under `/api/public`: it requires the person's own
 * session token. It is a route (not a server function) because every server function is refused
 * while the session is still on a temporary password. The "must change" mark lives in `app_metadata`,
 * which only the server writes, and is cleared here together with the new password, never alone.
 */
export const Route = createFileRoute("/api/complete-password-change")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const url = process.env["SUPABASE_URL"] ?? process.env["VITE_SUPABASE_URL"];
        const key = process.env["SUPABASE_PUBLISHABLE_KEY"] ?? process.env["VITE_SUPABASE_PUBLISHABLE_KEY"];
        const header = request.headers.get("authorization") ?? "";
        const token = header.startsWith("Bearer ") ? header.slice(7) : "";
        if (!url || !key || !token) return json(401, { error: "Sessão expirada. Entre de novo." });

        const anon = () => createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
        let userId: string | null = null;
        try {
          const { data: claims, error: claimsError } = await anon().auth.getClaims(token);
          userId = claimsError ? null : (claims?.claims?.sub ?? null);
        } catch {
          /* silent — a malformed token is answered as an expired session below */
        }
        if (!userId) return json(401, { error: "Sessão expirada. Entre de novo." });

        let password = "";
        try {
          const body = (await request.json()) as { password?: unknown };
          password = typeof body.password === "string" ? body.password : "";
        } catch {
          /* silent — malformed body is answered as an invalid password below */
        }
        if (!PASSWORD_RULES.every((rule) => rule(password))) {
          return json(400, { error: "A senha ainda não cumpre todos os requisitos." });
        }

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: found, error: findError } = await supabaseAdmin.auth.admin.getUserById(userId);
        const user = findError ? null : found?.user;
        if (!user) return json(401, { error: "Sessão expirada. Entre de novo." });
        if (!mustChangePasswordFromMetadata(user)) return json(409, { error: "Esta conta já tem senha definitiva." });

        // The new password must differ from the temporary one: if it signs in, it is the same.
        if (user.email) {
          const { data: same } = await anon().auth.signInWithPassword({ email: user.email, password });
          if (same?.session) return json(400, { error: "A nova senha precisa ser diferente da senha provisória." });
        }

        const { error } = await supabaseAdmin.auth.admin.updateUserById(userId, {
          password,
          app_metadata: { ...(user.app_metadata ?? {}), must_change_password: false },
          user_metadata: { ...(user.user_metadata ?? {}), must_change_password: false },
        });
        if (error) {
          console.warn("[password-change] update failed", userId, error.message);
          return json(400, { error: "Não foi possível salvar a senha. Tente de novo em instantes." });
        }
        return json(200, { ok: true });
      },
    },
  },
});
