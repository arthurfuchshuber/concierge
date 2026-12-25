// Decisão de um aprendizado pela função oficial do banco, na tela e na API v1.
// Na tela quem decide é a sessão (`guest_ai_learning_review`, que lê `auth.uid()`). A chave da API não tem sessão: o
// banco responde `no_reviewer` e só então a decisão vai pela função interna, exclusiva do service role, com o
// titular da chave como autor. As duas conferem a mesma autorização (titular, administrador ou `ai_train`).
import type { ScreenContext } from "@/lib/screen-routine";

type RpcResult = { data: unknown; error: { message?: string } | null };
type RpcClient = { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<RpcResult> };

export async function reviewLearningEntry(
  context: ScreenContext,
  input: { id: string; action: "approve" | "reject"; note: string },
  getAdmin: () => Promise<RpcClient> = async () => (await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as RpcClient,
): Promise<string> {
  const args = { p_id: input.id, p_action: input.action, p_note: input.note };
  let res = await (context.supabase as unknown as RpcClient).rpc("guest_ai_learning_review", args);
  if (res.error && String(res.error.message ?? "").includes("no_reviewer")) {
    res = await (await getAdmin()).rpc("internal_guest_ai_learning_review", { p_actor: context.userId, ...args });
  }
  if (res.error) throw new Error(String(res.error.message ?? ""));
  return String(res.data);
}
