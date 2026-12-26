import { AI_GATEWAY_BASE_URL, meteredFetch } from "@/lib/ai-cost/metered-fetch.server";
import { parseJsonObject } from "@/lib/safe-json";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { AI_MODELS } from "@/lib/llm/models";

const Input = z.object({
  propertyId: z.string().uuid(),
  lang: z.enum(["pt", "en", "es", "fr"]).default("pt"),
  /** Passe de identificação do hóspede (assinado pelo servidor). */
  pass: z.string().max(1000).optional().nullable(),
});

export type DailyTip = {
  greeting: string;
  title: string;
  body: string;
  weather?: { tempC: number; label: string; icon: string } | null;
};

/**
 * Dica pronta, sem IA (25/12/2026): responde sempre que a geração não acontece (titular sem assinatura ativa, teto do dia
 * ou falha do modelo). Os motivos dão a MESMA resposta, para o visitante não descobrir a situação do plano do anfitrião.
 * Não vai para o cache do dia.
 */
function curatedTip(lang: z.infer<typeof Input>["lang"], city: string | null): DailyTip {
  const place = city?.trim();
  const tips = {
    pt: { greeting: "Olá!", title: "Um bom dia para explorar", body: `Aproveite o dia para explorar os pontos turísticos e a gastronomia local${place ? ` de ${place}` : ""}!` },
    en: { greeting: "Hello!", title: "A good day to explore", body: `Take the day to explore the sights and local food${place ? ` in ${place}` : ""}!` },
    es: { greeting: "¡Hola!", title: "Un buen día para explorar", body: `¡Aprovecha el día para explorar los puntos turísticos y la gastronomía local${place ? ` de ${place}` : ""}!` },
    fr: { greeting: "Bonjour !", title: "Une belle journée pour explorer", body: `Profitez de la journée pour découvrir les sites et la gastronomie locale${place ? ` à ${place}` : ""} !` },
  };
  return { ...tips[lang], weather: null };
}

async function fetchWeather(lat: number, lng: number): Promise<DailyTip["weather"]> {
  /* Google Weather pelo conector do Maps; Open-Meteo só de reserva (`weather-provider.server.ts`). */
  let now: Awaited<ReturnType<typeof import("@/lib/weather-provider.server").getWeatherNow>>;
  try {
    const { getWeatherNow } = await import("@/lib/weather-provider.server");
    now = await getWeatherNow(lat, lng, 3500);
  } catch {
    /* silent — weather API fetch failure returns null */
    return null;
  }
  if (!now || now.tempC === null) return null;
  const map: Record<number, { label: string; icon: string }> = {
    0: { label: "Céu limpo", icon: "☀️" },
    1: { label: "Predominantemente sol", icon: "🌤️" },
    2: { label: "Parcialmente nublado", icon: "⛅" },
    3: { label: "Nublado", icon: "☁️" },
    45: { label: "Neblina", icon: "🌫️" },
    48: { label: "Neblina", icon: "🌫️" },
    51: { label: "Garoa leve", icon: "🌦️" },
    61: { label: "Chuva", icon: "🌧️" },
    63: { label: "Chuva forte", icon: "🌧️" },
    65: { label: "Chuva intensa", icon: "⛈️" },
    71: { label: "Neve", icon: "🌨️" },
    73: { label: "Neve", icon: "🌨️" },
    80: { label: "Pancadas de chuva", icon: "🌦️" },
    82: { label: "Pancadas de chuva", icon: "🌦️" },
    95: { label: "Tempestade", icon: "⛈️" },
  };
  const m = map[now.code ?? 0] ?? { label: "Tempo estável", icon: "🌤️" };
  return { tempC: Math.round(now.tempC), label: m.label, icon: m.icon };
}

async function generateWithAi(params: {
  propertyId: string;
  propertyName: string;
  city: string | null;
  country: string | null;
  weather: DailyTip["weather"];
  lang: string;
  date: string;
}): Promise<Omit<DailyTip, "weather">> {
  const key = process.env.LOVABLE_API_KEY;
  if (!key) throw new Error("LOVABLE_API_KEY não configurada");
  const langNames = { pt: "português brasileiro", en: "English", es: "español", fr: "français" } as const;
  const langName = langNames[params.lang as keyof typeof langNames] ?? "português brasileiro";
  const dayOfWeek = new Date(params.date + "T12:00:00").toLocaleDateString("pt-BR", { weekday: "long" });
  const hourNow = new Date().getHours();
  const period = hourNow < 12 ? "manhã" : hourNow < 18 ? "tarde" : "noite";

  const weatherLine = params.weather
    ? `Clima agora: ${params.weather.tempC}°C, ${params.weather.label}.`
    : "Sem dados de clima.";

  const sys = `Você é o Concierge IA que escreve UMA dica curta e envolvente para o hóspede abrir o dia. Nunca ultrapasse 2 frases no corpo. Idioma: ${langName}. Tom acolhedor, direto, sem clichê turístico.`;
  const user = `Hospedagem "${params.propertyName}"${params.city ? ` em ${params.city}` : ""}${params.country ? `, ${params.country}` : ""}.
Hoje é ${dayOfWeek}, período: ${period}. ${weatherLine}
Retorne JSON estrito no formato: {"greeting":"...","title":"...","body":"..."}. 
- greeting: 2-4 palavras (ex: "Bom dia!", "Boa tarde por aí?").
- title: manchete curta com no máximo 8 palavras, sugerindo o clima do dia (não repita a temperatura).
- body: 1-2 frases sugerindo o que fazer HOJE dado o clima/período. Se chove: dica indoor/aconchego. Se sol: dica outdoor. Nada genérico como "aproveite sua estadia".`;

  const { res: r } = await meteredFetch(
    `${AI_GATEWAY_BASE_URL}/chat/completions`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "Lovable-API-Key": key },
      body: JSON.stringify({
        model: AI_MODELS.content,
        messages: [
          { role: "system", content: sys },
          { role: "user", content: user },
        ],
        response_format: { type: "json_object" },
      }),
    },
    { cost: { origin: "guide.daily_tip", propertyId: params.propertyId }, model: AI_MODELS.content, wire: "chat" },
  );
  if (!r.ok) throw new Error(`AI ${r.status}`);
  const j = (await r.json()) as { choices?: Array<{ message?: { content?: string } }> };
  const raw = j.choices?.[0]?.message?.content ?? "{}";
  // Payload malformado do modelo não derruba a dica: cai nos textos padrão.
  const parsed = parseJsonObject(raw);
  if (!parsed) console.warn("[daily-tip] resposta do modelo sem JSON válido; usando textos padrão");
  const str = (v: unknown) => (typeof v === "string" ? v : undefined);
  return {
    greeting: (str(parsed?.greeting) ?? "Olá!").slice(0, 60),
    title: (str(parsed?.title) ?? "Um bom dia por aí").slice(0, 90),
    body: (str(parsed?.body) ?? "").slice(0, 260),
  };
}

export const getDailyTip = createServerFn({ method: "POST" })
  .inputValidator((i: unknown) => Input.parse(i))
  .handler(async ({ data }): Promise<DailyTip | null> => {
    /* Rota pública e paga (22/09/2026): só imóvel PUBLICADO gera dica, com
     * freio por IP e teto diário por imóvel — o cache já limita a uma geração
     * por imóvel/dia, e estes limites impedem varredura de ids. */
    const { allowPublicRate, clientIpFrom, allowPaidGuestUse } =
      await import("@/lib/public-rate-limit.server");
    const { getRequest } = await import("@tanstack/react-start/server");
    // Fase 49 (lov_finding_600c3aaf6b3b194f_115edb53): freio por IP de 20 para 10 por minuto. A dica do dia já vem
    // do cache (property_daily_tips) antes de qualquer chamada à IA; login NÃO é exigido do hóspede.
    if (!allowPublicRate(`daily-tip:${clientIpFrom(getRequest())}`, 10, 60_000)) return null;
    // Só hóspede identificado no guia aciona a IA paga (25/09/2026).
    const { verifyGuestPassInfo } = await import("@/lib/guest-pass.server");
    const passInfo = verifyGuestPassInfo(data.pass, `guide:${data.propertyId}`);
    if (!passInfo) return null;

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: prop } = await supabaseAdmin
      .from("properties")
      .select("id, slug, name, city, country, lat, lng, owner_id")
      .eq("id", data.propertyId)
      .eq("published", true)
      .maybeSingle();
    if (!prop) return null;
    const { canUseGuide } = await import("@/lib/guide-identification.server");
    if (!(await canUseGuide(supabaseAdmin, prop.id, prop.slug))) return null;
    if (!prop.city && (prop.lat == null || prop.lng == null)) return null;


    const { propertyTimeZone, todayInTZ } = await import("@/lib/property-timezone");
    const today = todayInTZ(propertyTimeZone(prop.city, prop.country));
    const { data: cached } = await supabaseAdmin
      .from("property_daily_tips")
      .select("content")
      .eq("property_id", data.propertyId)
      .eq("date", today)
      .maybeSingle();
    if (cached?.content) return cached.content as DailyTip;

    // Cache vazio = geração paga: só hóspede com reserva conferida por código
    // aciona a IA. Os demais veem a dica já gerada no dia (quando houver).
    if (!passInfo.verified) return null;
    // O custo só existe para imóveis cujo titular tem assinatura ativa: a
    // geração é um recurso pago do plano do anfitrião, não do visitante.
    const { data: sub } = await supabaseAdmin
      .from("subscriptions")
      .select("id")
      .eq("user_id", prop.owner_id)
      .in("status", ["active", "trialing"])
      .eq("billing_paused", false)
      .limit(1)
      .maybeSingle();
    const fallback = curatedTip(data.lang, prop.city);
    if (!sub) return fallback;
    // Teto diário: UMA geração paga por imóvel/dia (o resultado vai ao cache),
    // por titular e global baixo — nenhum visitante consegue repetir o gasto.
    if (!allowPaidGuestUse({ scope: "daily-tip", propertyId: prop.id, perProperty: 1, global: 200 })) {
      return fallback;
    }
    const { allowDailyBudget } = await import("@/lib/public-rate-limit.server");
    if (!allowDailyBudget(`daily-tip:o:${prop.owner_id}`, 20)) return fallback;

    const weather = prop.lat != null && prop.lng != null ? await fetchWeather(Number(prop.lat), Number(prop.lng)) : null;


    let content: DailyTip;
    try {
      const ai = await generateWithAi({
        propertyId: prop.id,
        propertyName: prop.name,
        city: prop.city,
        country: prop.country,
        weather,
        lang: data.lang,
        date: today,
      });
      content = { ...ai, weather };
    } catch {
      /* silent — tip generation failure returns the curated tip */
      return fallback;
    }

    await supabaseAdmin
      .from("property_daily_tips")
      .upsert({ property_id: data.propertyId, date: today, content }, { onConflict: "property_id,date" });

    return content;
  });
