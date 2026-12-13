/** Regra do titular (11/12): erro do login/cadastro em português simples, nunca a mensagem crua do provedor. */
export function friendlyAuthError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? "");
  const m = raw.toLowerCase();
  if (m.includes("already registered") || m.includes("already been registered") || m.includes("user already exists"))
    return "Este e-mail já tem uma conta. Entre com ele ou use outro e-mail.";
  if (m.includes("invalid login credentials")) return "E-mail ou senha incorretos. Confira e tente de novo.";
  if (m.includes("email not confirmed"))
    return "Seu e-mail ainda não foi confirmado. Abra o link que enviamos para entrar.";
  if (m.includes("password") && (m.includes("6 characters") || m.includes("weak") || m.includes("short")))
    return "A senha precisa ter pelo menos 6 caracteres.";
  if (m.includes("rate limit") || m.includes("too many") || m.includes("security purposes"))
    return "Muitas tentativas seguidas. Espere um minuto e tente de novo.";
  if (m.includes("invalid email") || m.includes("unable to validate email"))
    return "Este e-mail não parece válido. Confira e tente de novo.";
  if (m.includes("fetch") || m.includes("network")) return "Sem conexão agora. Confira sua internet e tente de novo.";
  return "Não foi possível entrar agora. Tente de novo em instantes.";
}
