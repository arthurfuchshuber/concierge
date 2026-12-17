import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

/**
 * O que toda rotina de tela recebe: o banco e quem está agindo. Nas telas é a sessão da pessoa; na API do
 * ConciergeIA é o cliente de serviço com o titular da chave como autor (por isso a API prova antes que cada
 * registro citado é da conta). Só tipo: seguro para o navegador.
 */
export type ScreenContext = { supabase: SupabaseClient<Database>; userId: string };
