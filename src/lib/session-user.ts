import type { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

/**
 * Quem está logado, lido da sessão guardada no aparelho — SEM ir ao servidor.
 *
 * `supabase.auth.getUser()` faz uma chamada de rede a cada uso. Telas que só precisam do id, do nome ou do
 * e-mail para se desenhar (menu, presença, permissões) chamavam isso cada uma por conta própria: 8 a 12
 * chamadas simultâneas na abertura do painel (medido em 29/12/2026). Aqui a leitura é local e instantânea.
 *
 * Isto NÃO autoriza nada: toda permissão continua decidida no servidor, que valida o token a cada chamada.
 */
export async function currentSessionUser(): Promise<User | null> {
  try {
    const { data } = await supabase.auth.getSession();
    return data.session?.user ?? null;
  } catch {
    /* silent — browser storage may be restricted; callers treat it as "not known yet" */
    return null;
  }
}
