/**
 * PIPELINE ÚNICO DE DADOS DO IMÓVEL (regra permanente do titular, 03/12/2026): enriquecimento e coerência são
 * ATIVOS — rodam na entrada do dado (ingestão do anúncio, criação de imóvel vinculado, editor do imóvel, Dossiê e
 * copiloto), nunca dependem de alguém abrir uma tela.
 *
 * Etapas:
 *  1. Geografia (`enrichPropertyGeo`): coordenadas de volta em `properties` quando faltam; bairro, CEP e `f:_geo`
 *     no Dossiê. Blindagem do PR #269 intocada.
 *
 * O que o pipeline deliberadamente NÃO faz (e por quê):
 *  - Não copia colunas de `properties` para `property_playbook_entries`. Os campos de `COLUMN_FIELDS` (Wi-Fi, mapa,
 *    porta/portão, instruções e avisos de check-in/out, regras) JÁ SÃO a própria coluna de `properties`: o Dossiê
 *    lê e grava nela (`savePlaybookRow`). Uma cópia criaria a segunda fonte que a regra quer eliminar e poria
 *    `wifi_password`/`lock_code`/`gate_code` numa tabela fora da política D9.
 *  - Não cria `f:manual_casa`: o manual do anúncio já é sincronizado ativamente em `custom:airbnb-manual-da-casa`
 *    por `applyListingToProperty` (texto soberano do anúncio).
 *  - Não envia nada à Channex: o envio de volta ao Airbnb continua só em `pushOrRestore`, chamado por quem edita.
 *
 * Falha de rede nunca derruba quem chamou: cada etapa registra no log e o pipeline segue.
 */
import { enrichPropertyGeo, type EnrichResult, type GeoDeps } from "@/lib/property-geo.server";

export type PipelineSource = "ingestao" | "vinculo" | "editor-imovel" | "dossie" | "copiloto" | "leitura-dossie";

export type PipelineResult = { geo: EnrichResult };

export async function runPropertyDataPipeline(
  propertyId: string,
  opts: { source?: PipelineSource; forceGeo?: boolean; actorId?: string | null } = {},
  deps?: { geo?: GeoDeps },
): Promise<PipelineResult> {
  let geo: EnrichResult = { ok: false };
  try {
    geo = await enrichPropertyGeo(propertyId, { force: opts.forceGeo, actorId: opts.actorId ?? null }, deps?.geo);
  } catch (e) {
    console.warn(`[property-pipeline] geografia (${opts.source ?? "?"})`, e);
  }
  return { geo };
}
