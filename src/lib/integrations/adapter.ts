import type { ScreenContext } from "@/lib/screen-routine";

/**
 * CONTRATO UNIVERSAL DAS INTEGRAÇÕES (Fase 59, 22/12/2026, regra do titular).
 *
 * Toda integração externa, de hoje ou futura, é um `IntegrationAdapter` registrado em `registry.server.ts`:
 *  1. credencial cifrada em `host_integration_credentials` (exceções existentes em `credentials`, com o motivo);
 *  2. toda resposta e todo aviso vai inteiro para o cofre bruto (`saveIntegrationRawRecord`);
 *  3. avisos por conta entram em `/api/public/webhooks/<id>?o=<conta>` (`webhook-router.server.ts`);
 *  4. as ações são as MESMAS rotinas da tela e da API: o adaptador só as nomeia, nunca repete regra.
 * Um teste quebra quando um fornecedor usado no código não tem adaptador.
 */
export type IntegrationId = "clicksign" | "asaas" | "focus_nfe" | "gcal" | "channex" | "btg";

export type IntegrationAction = { parse: (input: unknown) => unknown; run: (data: never, context: ScreenContext) => Promise<unknown> };

export type WebhookMode =
  /** Entra pelo roteador genérico; `verify` compara em tempo constante. */
  | { kind: "account"; verify: (request: Request, rawBody: string, secret: string) => boolean }
  /** Já tem porta própria, com validação própria. */
  | { kind: "dedicated"; path: string }
  | { kind: "none"; reason: string };

export interface IntegrationAdapter {
  readonly id: IntegrationId;
  /** Nome para a tela. */
  readonly name: string;
  /** Onde a credencial fica. */
  readonly credentials: string;
  readonly webhook: WebhookMode;
  readonly actions: Readonly<Record<string, () => Promise<IntegrationAction>>>;
  testConnection(context: ScreenContext): Promise<{ ok: boolean; message: string }>;
  /** Traz do fornecedor o que mudou. */
  sync(context: ScreenContext): Promise<{ updated: number; message: string }>;
  /** Aplica um aviso já validado. Repetir o mesmo aviso não pode mudar nada. */
  handleWebhook(ownerId: string, payload: Record<string, unknown>): Promise<void>;
  executeAction(context: ScreenContext, action: string, input: unknown): Promise<unknown>;
}

/** Porta única das ações: nome desconhecido é recusado e a entrada sempre passa pelo validador da tela. */
export async function executeAdapterAction(adapter: Pick<IntegrationAdapter, "name" | "actions">, context: ScreenContext, action: string, input: unknown): Promise<unknown> {
  const load = Object.hasOwn(adapter.actions, action) ? adapter.actions[action] : undefined;
  if (!load) throw new Error(`Esta ação não existe em ${adapter.name}.`);
  const { parse, run } = await load();
  return run(parse(input) as never, context);
}
