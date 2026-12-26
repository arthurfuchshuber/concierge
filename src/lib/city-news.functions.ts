import { AI_GATEWAY_BASE_URL, meteredFetch } from "@/lib/ai-cost/metered-fetch.server";
import { parseJsonObject } from "@/lib/safe-json";
import { placePhotoUrl } from "@/lib/place-photo-sign";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { AI_MODELS } from "@/lib/llm/models";
import { ISO_DATE, NEWS_WINDOW_DAYS, addDaysIso, filterUpcoming } from "@/lib/city-news-window";
import { OFFICIAL_SOURCE_KINDS, OTHER_SOURCE_KINDS, evaluateEventEvidence, needsEventVerification } from "@/lib/city-news-official";

const Input = z.object({
  slug: z.string().regex(/^[a-z0-9-]{1,64}$/),
  previewToken: z.string().max(300).optional().nullable(),
  cityKey: z.string().min(1).max(80),
  cityLabel: z.string().min(1).max(80),
  country: z.string().max(8).optional(),
  lang: z.enum(["pt", "en", "es", "fr"]).default("pt"),
});

export type NewsItem = {
  title: string;
  category: string;
  summary?: string | null;
  emoji?: string | null;
  imageUrl?: string | null;
  sourceUrl?: string | null;
  sourceName?: string | null;
  /** Data de início confirmada (YYYY-MM-DD) — obrigatória para category="evento". */
  startDate?: string | null;
  /** Última data em que o evento ainda acontece (YYYY-MM-DD). */
  endDate?: string | null;
  /** Local confirmado do evento, quando a fonte informa. */
  venue?: string | null;
  /** Marcado pela curadoria: o item tem data ou programação específica (qualquer categoria). Só serve à verificação. */
  hasSchedule?: boolean | null;
};

const addDays = addDaysIso;

export type CityNews = { items: NewsItem[] };

type FirecrawlSearchResult = {
  url?: string;
  title?: string;
  description?: string;
  metadata?: { ogImage?: string; ogSiteName?: string };
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function firecrawlSearch(query: string, tbs: string = "qdr:w"): Promise<FirecrawlSearchResult[]> {
  const key = process.env.FIRECRAWL_API_KEY;
  if (!key) {
    console.error("[city-news] FIRECRAWL_API_KEY ausente — busca de fontes desativada.");
    return [];
  }
  // Firecrawl limita requisições por minuto: em 429 esperamos e tentamos de novo.
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await fetch("https://connector-gateway.lovable.dev/firecrawl/v2/search", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.LOVABLE_API_KEY ?? ""}`, "X-Connection-Api-Key": key, "Content-Type": "application/json" },
      body: JSON.stringify({ query, limit: 20, tbs, lang: "pt", country: "br" }),
      signal: AbortSignal.timeout(20000),
    });
    if (r.status === 429) {
      await sleep(4000 * (attempt + 1));
      continue;
    }
    if (!r.ok) {
      console.error(`[city-news] Firecrawl respondeu ${r.status} para "${query}": ${(await r.text().catch(() => "")).slice(0, 300)}`);
      return [];
    }
    const j = (await r.json()) as { data?: FirecrawlSearchResult[] | { web?: FirecrawlSearchResult[] } };
    const list = Array.isArray(j.data)
      ? j.data
      : Array.isArray((j.data as { web?: FirecrawlSearchResult[] })?.web)
        ? (j.data as { web?: FirecrawlSearchResult[] }).web!
        : [];
    return list.slice(0, 20);
  }
  console.error(`[city-news] Firecrawl seguiu em 429 para "${query}" após 3 tentativas.`);
  return [];
}

/**
 * Busca profunda: várias frentes (agenda cultural, eventos temporários,
 * comércios locais com atrativos, gastronomia e experiências), deduplicadas por
 * URL. Roda em lotes pequenos para respeitar o rate limit do Firecrawl.
 */
async function deepCitySearch(cityLabel: string, country: string | null): Promise<FirecrawlSearchResult[]> {
  const city = `"${cityLabel}"${country ? ` ${country}` : ""}`;
  const queries: Array<{ q: string; tbs: string }> = [
    { q: `${city} agenda cultural eventos desta semana programação`, tbs: "qdr:w" },
    { q: `${city} festival show feira exposição temporária ingressos data`, tbs: "qdr:m" },
    { q: `${city} evento gratuito open air música ao vivo fim de semana`, tbs: "qdr:w" },
    { q: `${city} restaurantes bares novidades menu especial noite gastronomia`, tbs: "qdr:m" },
    { q: `${city} feira gastronômica food truck mercado produtores local`, tbs: "qdr:m" },
    { q: `${city} passeios trilhas atrações turismo o que fazer roteiro`, tbs: "qdr:m" },
    { q: `${city} workshop degustação experiência promoção comércio local turistas`, tbs: "qdr:m" },
  ];

  const results: FirecrawlSearchResult[][] = [];
  const BATCH = 3;
  for (let i = 0; i < queries.length; i += BATCH) {
    const batch = queries.slice(i, i + BATCH);
    const part = await Promise.all(
      batch.map(({ q, tbs }) =>
        firecrawlSearch(q, tbs).catch((e) => {
          console.error(`[city-news] Falha na busca "${q}":`, e instanceof Error ? e.message : e);
          return [] as FirecrawlSearchResult[];
        }),
      ),
    );
    results.push(...part);
    if (i + BATCH < queries.length) await sleep(1200);
  }


  const seen = new Set<string>();
  const merged: FirecrawlSearchResult[] = [];
  for (const list of results) {
    for (const it of list) {
      const url = (it.url ?? "").split("#")[0];
      const dedupeKey = url || (it.title ?? "");
      if (!dedupeKey || seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      merged.push(it);
    }
  }
  return merged.slice(0, 90);
}



async function curateWithAi(params: {
  cityLabel: string;
  country: string | null;
  lang: string;
  today: string;
  candidates: FirecrawlSearchResult[];
}): Promise<NewsItem[]> {
  const key = process.env.LOVABLE_API_KEY;
  if (!key) {
    console.error("[city-news] LOVABLE_API_KEY ausente — curadoria por IA desativada.");
    return [];
  }
  if (params.candidates.length === 0) return [];
  const langNames = { pt: "português brasileiro", en: "English", es: "español", fr: "français" } as const;
  const langName = langNames[params.lang as keyof typeof langNames] ?? "português brasileiro";

  const feed = params.candidates
    .map((c, i) => `[${i}] ${c.title ?? ""}\n${c.description ?? ""}\nURL: ${c.url ?? ""}`)
    .join("\n\n");

  const sys = `Você é o curador editorial de um concierge de luxo. Sua missão: selecionar APENAS conteúdo POSITIVO e inspirador da cidade específica para turistas em estadia. Idioma: ${langName}.

REGRAS ABSOLUTAS — DESCARTE IMEDIATAMENTE:
- Qualquer notícia negativa: crimes, acidentes, tragédias, mortes, violência, desastres, protestos, greves.
- Política (municipal, estadual ou nacional), economia geral, escândalos.
- Esportes profissionais, futebol, resultados de jogos.
- Trânsito, obras, problemas urbanos, reclamações.
- Propaganda genérica, promoções de e-commerce, conteúdo nacional não local.
- Qualquer coisa que não seja EXCLUSIVAMENTE sobre a cidade mencionada.

PRIORIZE — turismo, hospitalidade e experiência:
- Eventos culturais/gastronômicos com data (festivais, shows, feiras, exposições).
- Restaurantes, bares, cafés e novidades gastronômicas locais.
- Passeios, trilhas, atrações naturais, parques, mirantes.
- Cultura, arte, música, teatro local.
- Vida noturna, roteiros, experiências únicas da cidade.
- Atrativos temporários promovidos por comércios locais: menus especiais, degustações, música ao vivo em bares/restaurantes, workshops, feiras de produtores, pop-ups e temporadas sazonais.

Se o resultado não for claramente local e positivo, descarte-o. NÃO há limite máximo de itens — inclua TODOS os itens realmente bons e distintos que encontrar. Prefira qualidade a quantidade, mas não deixe de fora um item excelente por medo de repetir categoria: pode haver vários itens da mesma categoria (ex: vários restaurantes, vários eventos), desde que cada um seja genuinamente interessante e distinto dos outros. Descarte apenas duplicatas óbvias e itens medianos.`;
  const user = `Cidade-alvo: ${params.cityLabel}${params.country ? `, ${params.country}` : ""}.
HOJE é ${params.today}. A janela válida vai de ${params.today} até ${addDays(params.today, NEWS_WINDOW_DAYS)} (hoje + ${NEWS_WINDOW_DAYS} dias). Nunca selecione algo que já aconteceu nem algo que só ocorre depois dessa janela.
Selecione TODOS os itens EXCLUSIVAMENTE sobre esta cidade que sejam realmente bons e distintos para animar um hóspede nos próximos ${NEWS_WINDOW_DAYS} dias. Sem teto — pode retornar 5, 15 ou 25 itens, o que importa é a qualidade e diversidade real de opções. Aceite múltiplos itens da mesma categoria quando forem experiências distintas (ex: 4 restaurantes diferentes, 3 eventos distintos).

Retorne JSON estrito: {"items":[{"title":"...","category":"...","summary":"...","emoji":"...","imageQuery":"...","sourceIndex":0,"startDate":null,"endDate":null,"venue":null,"hasSchedule":false}]}
- title: até 9 palavras, tom convidativo e positivo (ex: "Festival de jazz ilumina o centro histórico"). Nunca copie o título original.
- category: uma palavra entre: natureza, gastronomia, evento, passeio, cultura, noite, mercado.
- summary: 1 frase (14-22 palavras) explicando por que vale a experiência HOJE, sempre com tom acolhedor.
- emoji: 1 emoji temático (🌿 🍽️ 🎉 🧭 🎭 🌙 🛍️ etc.).
- imageQuery: 2-3 palavras em inglês para buscar foto.
- sourceIndex: índice do resultado original.
- startDate/endDate: "YYYY-MM-DD" APENAS quando a data aparecer explicitamente no texto da fonte. Se o texto não trouxer data, use null — NUNCA deduza, estime ou invente.
- venue: local exato, se o texto informar; senão null.
- hasSchedule: true quando o item é sobre algo com data ou programação específica (show, festival, feira, noite temática, degustação em dia marcado), em QUALQUER categoria; false para experiência permanente.

REGRA DE CALENDÁRIO (obrigatória):
- Use category "evento" apenas para algo com data marcada (festival, show, feira, exposição temporária).
- Se o texto indicar que o evento já terminou antes de ${params.today}, descarte o item.
- Experiências permanentes (restaurante, parque, atração, trilha) NÃO são "evento": classifique na categoria própria e deixe as datas null.

Resultados brutos (filtre agressivamente):
${feed}`;

  const { res: r } = await meteredFetch(
    `${AI_GATEWAY_BASE_URL}/chat/completions`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "Lovable-API-Key": key },
      body: JSON.stringify({
        model: AI_MODELS.cityPulse,
        messages: [
          { role: "system", content: sys },
          { role: "user", content: user },
        ],
        response_format: { type: "json_object" },
      }),
      signal: AbortSignal.timeout(45000),
    },
    // notícias por CIDADE: conteúdo compartilhado por todos os guias da cidade
    { cost: { origin: "guide.city_news_curation", unattributedReason: "platform_shared_city_content" }, model: AI_MODELS.cityPulse, wire: "chat" },
  );
  if (!r.ok) {
    console.error(`[city-news] AI Gateway respondeu ${r.status} (modelo ${AI_MODELS.cityPulse}): ${(await r.text().catch(() => "")).slice(0, 400)}`);
    return [];
  }
  const j = (await r.json()) as { choices?: Array<{ message?: { content?: string } }> };
  const raw = j.choices?.[0]?.message?.content ?? "{}";
  let parsed: {
    items?: Array<{
      title?: string;
      category?: string;
      summary?: string;
      emoji?: string;
      imageQuery?: string;
      sourceIndex?: number;
      startDate?: string | null;
      endDate?: string | null;
      venue?: string | null;
      hasSchedule?: boolean | null;
    }>;
  } = {};
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    console.error("[city-news] Resposta da IA não é JSON válido:", raw.slice(0, 300), e instanceof Error ? e.message : e);
    return [];
  }
  const items: NewsItem[] = (parsed.items ?? []).map((it) => {
    const src = typeof it.sourceIndex === "number" ? params.candidates[it.sourceIndex] : undefined;
    const siteName = src?.metadata?.ogSiteName ?? (src?.url ? new URL(src.url).hostname.replace(/^www\./, "") : null);
    return {
      title: (it.title ?? "").slice(0, 90),
      category: (it.category ?? "passeio").slice(0, 20).toLowerCase(),
      summary: it.summary ? String(it.summary).slice(0, 220) : null,
      emoji: it.emoji ? String(it.emoji).slice(0, 4) : null,
      // imageUrl é resolvido depois via Google Places (foto real do lugar).
      // OG image das notícias costuma não bater com o tema — evitamos.
      imageUrl: null,
      sourceUrl: src?.url ?? null,
      sourceName: siteName ?? null,
      startDate: it.startDate && ISO_DATE.test(it.startDate) ? it.startDate : null,
      endDate: it.endDate && ISO_DATE.test(it.endDate) ? it.endDate : null,
      venue: it.venue ? String(it.venue).slice(0, 120) : null,
      hasSchedule: it.hasSchedule === true,
    };
  });
  return items.filter((i) => i.title.length > 3);
}

/** Baixa o conteúdo real da página da fonte (para conferir datas). */
async function firecrawlScrape(url: string): Promise<string | null> {
  const key = process.env.FIRECRAWL_API_KEY;
  if (!key) return null;
  try {
    const r = await fetch("https://connector-gateway.lovable.dev/firecrawl/v2/scrape", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.LOVABLE_API_KEY ?? ""}`, "X-Connection-Api-Key": key, "Content-Type": "application/json" },
      body: JSON.stringify({ url, formats: ["markdown"], onlyMainContent: true, timeout: 12000 }),
      signal: AbortSignal.timeout(14000),
    });
    if (!r.ok) return null;
    const j = (await r.json()) as { data?: { markdown?: string } };
    const md = j.data?.markdown;
    return md ? md.slice(0, 6000) : null;
  } catch {
    return null;
  }
}

/**
 * Confere na página da fonte cada item com data ou programação específica (qualquer categoria). M7.5.42 (decisão do
 * titular 26/12): só fica o que tem data explícita, local, cidade igual à do cartão, fonte oficial (organizador, local,
 * bilheteria ou prefeitura) e um trecho que existe literalmente na página lida. Sem isso o item é descartado, nunca
 * vira "talvez". A mesma chamada de extração devolve tudo: nenhuma chamada a mais por item.
 */
export async function verifyEventDates(items: NewsItem[], today: string, cityLabel: string): Promise<NewsItem[]> {
  const key = process.env.LOVABLE_API_KEY;
  const eventIdx = items
    .map((it, i) => ({ it, i }))
    .filter(({ it }) => needsEventVerification(it))
    .slice(0, 16);
  const clean = (list: NewsItem[]): NewsItem[] => list.map(({ hasSchedule: _h, ...rest }) => rest);
  if (eventIdx.length === 0) return clean(items);
  // Sem IA disponível não há como confirmar calendário: itens com data não são exibidos.
  if (!key) return clean(items.filter((it) => !needsEventVerification(it)));

  const verified = new Set<number>();
  // contagem por motivo de queda (sem título nem URL), para a rotina deixar rastro do que derrubou
  const dropped: Record<string, number> = {};
  const drop = (reason: string) => {
    dropped[reason] = (dropped[reason] ?? 0) + 1;
  };
  const beyondLimit = items.filter((it) => needsEventVerification(it)).length - eventIdx.length;
  if (beyondLimit > 0) dropped.limite = beyondLimit;

  await Promise.all(
    eventIdx.map(async ({ it, i }) => {
      if (!it.sourceUrl) return drop("pagina");
      const page = await firecrawlScrape(it.sourceUrl);
      if (!page) return drop("pagina");
      try {
        const { res: r } = await meteredFetch(`${AI_GATEWAY_BASE_URL}/chat/completions`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "Lovable-API-Key": key },
          body: JSON.stringify({
            model: AI_MODELS.cityPulse,
            messages: [
              {
                role: "system",
                content:
                  `Você extrai dados de um evento de um texto. HOJE é ${today}. Responda SOMENTE com JSON: ` +
                  `{"startDate":"YYYY-MM-DD"|null,"endDate":"YYYY-MM-DD"|null,"venue":string|null,"city":string|null,` +
                  `"sourceKind":"${[...OFFICIAL_SOURCE_KINDS, ...OTHER_SOURCE_KINDS].join("|")}","snippet":string|null,"recurring":boolean}. ` +
                  `Use apenas o que está explícito no texto, sobre o evento do título (se a página lista vários, só o dele). ` +
                  `Se o texto não disser a data (ou disser só "em breve", "todo mês", sem dia), startDate e endDate são null: ` +
                  `jamais estime, deduza ou complete com o ano atual sem base. venue é o local do evento e city a cidade onde ele ocorre, ` +
                  `como escritos no texto; sem eles, null. sourceKind diz quem publica a página: organizador do evento, local ` +
                  `(o estabelecimento onde acontece), bilheteria (venda de ingressos), prefeitura (órgão público), imprensa, ` +
                  `rede_social, agregador (lista de eventos de terceiros) ou outro. snippet é a cópia EXATA, sem alterar nenhuma ` +
                  `palavra, do trecho do texto que traz a data e o local desse evento (até 240 caracteres); sem trecho, null. ` +
                  `Se o evento for semanal/recorrente e continuar acontecendo, marque recurring=true e informe a próxima ` +
                  `data apenas se estiver escrita no texto.`,
              },
              { role: "user", content: `Evento: ${it.title}\n\nConteúdo da fonte:\n${page}` },
            ],
            response_format: { type: "json_object" },
          }),
          signal: AbortSignal.timeout(12000),
        }, { cost: { origin: "guide.city_event_dates", unattributedReason: "platform_shared_city_content" }, model: AI_MODELS.cityPulse, wire: "chat" });
        if (!r.ok) return drop("extracao");
        const j = (await r.json()) as { choices?: Array<{ message?: { content?: string } }> };
        // JSON malformado: segue em silêncio para este evento, sem abortar os demais.
        const obj = parseJsonObject(j.choices?.[0]?.message?.content ?? "{}");
        if (!obj) return drop("extracao");
        const evidence = evaluateEventEvidence(obj as Record<string, unknown>, page, cityLabel, ISO_DATE);
        if (!evidence.ok) return drop(evidence.reason);
        items[i].startDate = evidence.startDate;
        items[i].endDate = evidence.endDate;
        items[i].venue = evidence.venue;
        verified.add(i);
      } catch {
        /* silent — unconfirmed item dropped by filter below */
        drop("extracao");
      }
    }),
  );
  if (Object.keys(dropped).length > 0) console.info("[city-news] itens com data descartados na verificação, por motivo:", JSON.stringify(dropped));

  // Itens com data sem confirmação na fonte são removidos; a marca de curadoria não segue para o cartão.
  return clean(items.filter((it, i) => !needsEventVerification(it) || verified.has(i)));
}

// Busca uma foto real do Google Places para cada item, usando o título + cidade
// como query. Se não encontrar, deixa imageUrl null (o cliente mostra fallback).
async function attachPlacePhotos(items: NewsItem[], cityLabel: string, country: string | null): Promise<NewsItem[]> {
  const apiKey = process.env.LOVABLE_API_KEY;
  const mapsKey = process.env.GOOGLE_MAPS_API_KEY_1 ?? process.env.GOOGLE_MAPS_API_KEY_2 ?? process.env.GOOGLE_MAPS_API_KEY;
  if (!apiKey || !mapsKey) return items;

  const regionCode = (country ?? "BR").toUpperCase().slice(0, 2);

  const { throttledFetch } = await import("@/lib/places-throttle.server");

  await Promise.all(
    items.map(async (it, idx) => {
      // Query robusta: título curto + cidade. Para categorias mais genéricas
      // (gastronomia, evento), incluímos a categoria pra guiar o Places.
      const q = `${it.title} ${cityLabel}`.slice(0, 120);
      try {
        const body = JSON.stringify({
          textQuery: q,
          maxResultCount: 1,
          languageCode: "pt-BR",
          regionCode,
        });
        const fieldMask = "places.photos.name";
        const url = "https://connector-gateway.lovable.dev/google_maps/places/v1/places:searchText";
        const res = await throttledFetch(
          url,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${apiKey}`,
              "X-Connection-Api-Key": mapsKey,
              "Content-Type": "application/json",
              "X-Goog-FieldMask": fieldMask,
            },
            body,
            signal: AbortSignal.timeout(6000),
          },
          `city-news::${regionCode}::${fieldMask}::${body}`,
        );
        if (!res.ok) return;
        const j = (await res.json()) as { places?: Array<{ photos?: Array<{ name?: string }> }> };
        const photoName = j.places?.[0]?.photos?.[0]?.name;
        if (photoName && /^places\/[A-Za-z0-9_-]+\/photos\/[A-Za-z0-9_-]+$/.test(photoName)) {
          items[idx].imageUrl = placePhotoUrl(photoName, 800);
        }
      } catch {
        /* silent — photo lookup failure keeps fallback image */
      }
    }),
  );
  return items;
}

// Evita que vários hóspedes disparem a mesma geração ao mesmo tempo
// (isso estourava o rate limit do Firecrawl e devolvia lista vazia a todos).
const inflight = new Map<string, Promise<{ items: NewsItem[] | null; cached: boolean; generated: boolean }>>();

// Núcleo compartilhado — usado pelo server fn e pelo cron diário.
// Retorna { items, cached, generated } para o cron logar o que fez.
export async function generateAndCacheCityNews(input: {
  cityKey: string;
  cityLabel: string;
  country?: string | null;
  lang?: "pt" | "en" | "es" | "fr";
  force?: boolean; // ignora o cache do dia (usado pelo cron das 10h)
}): Promise<{ items: NewsItem[] | null; cached: boolean; generated: boolean }> {
  const lang = input.lang ?? "pt";
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { propertyTimeZone, todayInTZ } = await import("@/lib/property-timezone");
  // A data tem que ser a da CIDADE, não UTC — senão o cache "vira o dia"
  // às 21h locais e todo hóspede dispara uma geração nova do zero.
  const today = todayInTZ(propertyTimeZone(input.cityLabel, input.country ?? null));

  if (!input.force) {
    // Aceita o cache de hoje ou, na falta dele, o mais recente dos últimos dias —
    // filtrado pela janela de calendário, nunca mostra nada vencido.
    const { data: rows } = await supabaseAdmin
      .from("city_daily_news")
      .select("items, date")
      .eq("city_key", input.cityKey)
      .gte("date", addDays(today, -8))
      .lte("date", today)
      .order("date", { ascending: false })
      .limit(8);
    for (const row of (rows ?? []) as Array<{ items: unknown; date: string }>) {
      if (!Array.isArray(row.items) || row.items.length === 0) continue;
      let cachedItems = row.items as NewsItem[];
      const isToday = row.date === today;
      // Migração one-shot: se o cache do dia ainda usa OG image antigo (URL http externa),
      // troca por fotos reais do Google Places e re-salva.
      const needsPhotoMigration =
        isToday &&
        (cachedItems.some((it) => it.imageUrl && !it.imageUrl.startsWith("/api/public/place-photo")) ||
          cachedItems.every((it) => !it.imageUrl));
      if (needsPhotoMigration) {
        try {
          cachedItems = await attachPlacePhotos(
            cachedItems.map((it) => ({ ...it, imageUrl: null })),
            input.cityLabel,
            input.country ?? null,
          );
          await supabaseAdmin
            .from("city_daily_news")
            .upsert({ city_key: input.cityKey, date: today, items: cachedItems }, { onConflict: "city_key,date" });
        } catch {
          /* silent — cache refresh failure keeps original cache */
        }
      }
      cachedItems = filterUpcoming(cachedItems, today);
      // Se sobrou algo válido, entregamos o cache; senão tentamos o dia anterior.
      if (cachedItems.length > 0) return { items: cachedItems, cached: true, generated: false };
    }

    // Sem cache aproveitável: gera, mas apenas uma vez por cidade/dia.
    const lockKey = `${input.cityKey}:${today}`;
    const running = inflight.get(lockKey);
    if (running) return running;
    const p = generateAndCacheCityNews({ ...input, force: true }).finally(() => inflight.delete(lockKey));
    inflight.set(lockKey, p);
    return p;
  }


  let candidates: FirecrawlSearchResult[] = [];
  try {
    candidates = await deepCitySearch(input.cityLabel, input.country ?? null);
  } catch (e) {
    console.error(`[city-news] deepCitySearch falhou para "${input.cityLabel}":`, e instanceof Error ? e.message : e);
    candidates = [];
  }

  if (candidates.length === 0) {
    console.warn(`[city-news] Nenhum candidato encontrado para "${input.cityLabel}" — nada a curar.`);
    return { items: null, cached: false, generated: false };
  }

  let items: NewsItem[] = [];
  try {
    items = await curateWithAi({
      cityLabel: input.cityLabel,
      country: input.country ?? null,
      lang,
      today,
      candidates,
    });
  } catch (e) {
    console.error(`[city-news] curateWithAi falhou para "${input.cityLabel}":`, e instanceof Error ? e.message : e);
    items = [];
  }
  if (items.length === 0) {
    console.warn(`[city-news] IA não retornou itens válidos para "${input.cityLabel}" (${candidates.length} candidatos brutos).`);
    return { items: null, cached: false, generated: false };
  }

  // Verificação de calendário: lê a página da fonte de cada evento e só mantém
  // o que tem data confirmada de hoje em diante.
  try {
    items = await verifyEventDates(items, today, input.cityLabel);
  } catch (e) {
    console.error(`[city-news] verifyEventDates falhou para "${input.cityLabel}" — descartando eventos:`, e instanceof Error ? e.message : e);
    // Sem verificação não há garantia de calendário — descartamos os eventos.
    items = items.filter((it) => !needsEventVerification(it));
  }
  items = filterUpcoming(items, today);
  if (items.length === 0) {
    console.warn(`[city-news] Todos os itens de "${input.cityLabel}" foram descartados no filtro de calendário.`);
    return { items: null, cached: false, generated: false };
  }

  // Enriquece com fotos reais do Google Places (foto do lugar/atração/restaurante).
  try {
    items = await attachPlacePhotos(items, input.cityLabel, input.country ?? null);
  } catch (e) {
    console.error(`[city-news] attachPlacePhotos falhou para "${input.cityLabel}" — segue sem fotos:`, e instanceof Error ? e.message : e);
  }

  await supabaseAdmin
    .from("city_daily_news")
    .upsert({ city_key: input.cityKey, date: today, items }, { onConflict: "city_key,date" });

  return { items, cached: false, generated: true };
}

export const getCityNews = createServerFn({ method: "POST" })
  .inputValidator((i: unknown) => Input.parse(i))
  .handler(async ({ data }): Promise<CityNews | null> => {
    /* SOMENTE LEITURA DO CACHE (22/09/2026).
     *
     * Esta função é pública (o hóspede anônimo lê as manchetes da cidade no
     * guia). Antes, um cache vazio fazia a própria chamada do visitante
     * disparar busca paga (Firecrawl) + curadoria de IA — ou seja, qualquer
     * pessoa na internet conseguia gastar crédito nosso à vontade.
     *
     * Agora a geração acontece APENAS no cron diário
     * (`/api/public/cron/refresh-city-news`, protegido por segredo). A rota
     * pública só devolve o que já está gravado para o dia. */
    const { allowPublicRate, clientIpFrom } = await import("@/lib/public-rate-limit.server");
    const { getRequest } = await import("@tanstack/react-start/server");
    if (!allowPublicRate(`city-news:${clientIpFrom(getRequest())}`, 30, 60_000)) return null;

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: guide } = await supabaseAdmin
      .from("properties").select("id").eq("slug", data.slug).eq("published", true).maybeSingle();
    if (!guide) return null;
    const { canUseGuide } = await import("@/lib/guide-identification.server");
    if (!(await canUseGuide(supabaseAdmin, guide.id, data.slug, data.previewToken))) return null;
    // Última edição gravada nos últimos 3 dias. Não usamos igualdade com a
    // data UTC de hoje: o cron grava pela data local da cidade (à noite, num
    // fuso UTC-3, a data UTC já virou) e uma execução falha deixaria o guia
    // sem manchete nenhuma.
    // A busca agora é semanal (quarta, 8h): vale a edição dos últimos 8 dias,
    // sempre filtrada para nunca mostrar evento que já passou.
    const limite = new Date(Date.now() - 8 * 86400_000).toISOString().slice(0, 10);
    const { data: cached } = await supabaseAdmin
      .from("city_daily_news")
      .select("items")
      .eq("city_key", data.cityKey)
      .gte("date", limite)
      .order("date", { ascending: false })
      .limit(1)
      .maybeSingle();
    const raw = (cached?.items ?? null) as NewsItem[] | null;
    const today = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
    const items = raw ? filterUpcoming(raw, today) : null;
    return items && items.length > 0 ? { items } : null;
  });

