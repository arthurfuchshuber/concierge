import { describe, expect, it } from "vitest";
import { detectWifi, parsePublicListingHtml, type PublicListing } from "@/lib/airbnb-public-parse";
import { MAX_PHOTO_CAPTION_FACTS, amenityCategorySlug, publicFacts, publicPropertyPatch } from "@/lib/channex-listing.server";
import { listingFactAudience } from "@/lib/guest-ai/data/listing-normalized";

const pdp = {
  overview: { title: "Espaço inteiro: apartamento em Foz do Iguaçu, Brasil", items: ["3 hóspedes", "1 quarto", "2 camas", "1 banheiro"] },
  mediaTour: {
    stops: [
      {
        name: "Sala de estar",
        items: [
          { image: { uri: "https://a0.muscache.com/im/pictures/sala1.jpeg?im_w=720", caption: "Sofá-cama de frente para a TV", altText: "Sala" } },
          { image: { uri: "https://a0.muscache.com/im/pictures/sala2.jpeg", caption: null, altText: "Janela ampla com vista para o parque" } },
        ],
      },
      { name: "Quarto 1", items: [{ image: { uri: "https://a0.muscache.com/im/pictures/q1.jpeg?im_w=1200&q=1", caption: "Cama queen com enxoval" } }] },
      {
        name: "Cozinha",
        items: [
          { image: { uri: "https://a0.muscache.com/im/pictures/coz.jpeg", caption: "Cozinha" } },
          // Repetida e não https: ignoradas.
          { image: { uri: "https://a0.muscache.com/im/pictures/coz.jpeg?im_w=320" } },
          { image: { uri: "http://inseguro.example/x.jpeg" } },
        ],
      },
    ],
  },
  amenities: {
    seeAllAmenitiesGroups: [
      { title: "Banheiro", amenities: [{ title: "Secador de cabelo", available: true }, { title: "Xampu", available: true }] },
      { title: "Climatização", amenities: [{ title: "Ar-condicionado", available: true }, { title: "Aquecimento", available: false }] },
      { title: "Segurança doméstica", items: [{ title: "Extintor de incêndio", available: true }, { title: "Alarme de fumaça", available: false }] },
      { title: "Cozinha e sala de jantar", amenities: [{ title: "Micro-ondas", available: true }, { title: "Micro-ondas", available: true }] },
    ],
  },
  location: { latitude: -25.5163, longitude: -54.5854 },
  quality: {
    isGuestFavorite: true,
    categoryRatings: [
      { label: "Limpeza", localizedRating: "4,9" },
      { label: "Localização", localizedRating: "4,8" },
    ],
  },
  highlights: [{ title: "Self check-in" }, { title: "Fechadura inteligente" }],
  rules: {
    groupItems: [
      { title: "Durante a estadia", items: [{ title: "Horário de silêncio", description: { text: "22:00 - 08:00" } }, { title: "Proibido fumar" }] },
      {
        title: "Antes do checkout",
        items: [{ title: "Jogue o lixo fora" }, { title: "Desligue tudo", description: { text: "ar-condicionado e luzes" } }, { title: "Tranque a porta" }],
      },
    ],
  },
};

const description = "<b>Apartamento aconchegante</b> perto das Cataratas.<br/>Wi-Fi: CasaFoz_5G / Senha: foz2026!";
const html = (p: unknown) =>
  `<meta property="og:title" content="Apartamento · Foz"/><script id="data-deferred-state-0" type="application/json">${JSON.stringify({
    a: [{ data: { node: { pdpPresentation: p }, descriptionItem: { htmlText: description } } }],
  })}</script>`;

describe("leitura pública rica do anúncio (mediaTour, comodidades, coordenadas, regras, Wi-Fi)", () => {
  const p = parsePublicListingHtml(html(pdp))!;

  it("galeria completa por cômodo, URL original sem redimensionamento, sem repetir e só https", () => {
    expect(p.photos).toEqual([
      { url: "https://a0.muscache.com/im/pictures/sala1.jpeg", room: "Sala de estar", caption: "Sofá-cama de frente para a TV" },
      { url: "https://a0.muscache.com/im/pictures/sala2.jpeg", room: "Sala de estar", caption: "Janela ampla com vista para o parque" },
      { url: "https://a0.muscache.com/im/pictures/q1.jpeg", room: "Quarto 1", caption: "Cama queen com enxoval" },
      { url: "https://a0.muscache.com/im/pictures/coz.jpeg", room: "Cozinha", caption: "Cozinha" },
    ]);
    // Sem og:image, a capa é a primeira foto da galeria.
    expect(p.cover).toBe("https://a0.muscache.com/im/pictures/sala1.jpeg");
  });

  it("comodidades nas categorias oficiais com ausências declaradas", () => {
    expect(p.amenityCategories).toEqual([
      { category: "Banheiro", items: [{ name: "Secador de cabelo", available: true }, { name: "Xampu", available: true }] },
      { category: "Climatização", items: [{ name: "Ar-condicionado", available: true }, { name: "Aquecimento", available: false }] },
      { category: "Segurança doméstica", items: [{ name: "Extintor de incêndio", available: true }, { name: "Alarme de fumaça", available: false }] },
      { category: "Cozinha e sala de jantar", items: [{ name: "Micro-ondas", available: true }] },
    ]);
    expect(p.unavailable).toEqual(expect.arrayContaining(["Aquecimento", "Alarme de fumaça"]));
  });

  it("coordenadas, selo Preferido dos hóspedes, notas e destaques", () => {
    expect([p.latitude, p.longitude]).toEqual([-25.5163, -54.5854]);
    expect(p.isGuestFavorite).toBe(true);
    expect(p.categoryRatings).toEqual([
      { category: "Limpeza", rating: "4,9" },
      { category: "Localização", rating: "4,8" },
    ]);
    expect(p.highlights).toEqual(["Self check-in", "Fechadura inteligente"]);
  });

  it("horário de silêncio e tarefas de 'Antes do checkout'", () => {
    expect(p.quietHours).toBe("22:00 - 08:00");
    expect(p.checkoutTasks).toEqual(["Jogue o lixo fora", "Desligue tudo: ar-condicionado e luzes", "Tranque a porta"]);
  });

  it("detecta Wi-Fi escrito no texto público", () => {
    expect(p.detectedWifi).toEqual({ ssid: "CasaFoz_5G", password: "foz2026!" });
    expect(detectWifi(["Wi-Fi\nRede: Studio101\nSenha: 12345678"])).toEqual({ ssid: "Studio101", password: "12345678" });
    expect(detectWifi(["WiFi: MinhaRede, password: abcd1234"])).toEqual({ ssid: "MinhaRede", password: "abcd1234" });
  });

  it("não inventa Wi-Fi a partir de frases comuns", () => {
    expect(detectWifi(["Wi-Fi: disponível, senha: enviada no check-in"])).toBeNull();
    expect(detectWifi(["Wi-Fi rápido de 500 Mbps em todo o apartamento"])).toBeNull();
    expect(detectWifi(["A senha do Wi-Fi fica na geladeira"])).toBeNull();
    expect(p.detectedWifi && detectWifi([null, undefined])).toBeNull();
  });

  it("é resiliente: sem os nós novos tudo vem vazio, nada quebra", () => {
    const q = parsePublicListingHtml(html({ overview: pdp.overview, location: { latitude: 0, longitude: 0 }, mediaTour: { stops: "x" }, amenities: null }))!;
    expect(q.photos).toEqual([]);
    expect(q.amenityCategories).toEqual([]);
    expect([q.latitude, q.longitude]).toEqual([null, null]);
    expect(q.isGuestFavorite).toBeNull();
    expect(q.quietHours).toBeNull();
    expect(q.checkoutTasks).toEqual([]);
    expect(parsePublicListingHtml(html({ location: { latitude: "-25.5", longitude: "999" } }))!.latitude).toBeNull();
  });
});

describe("ingestão no Dossiê do imóvel", () => {
  const p = parsePublicListingHtml(html(pdp))!;
  const facts = publicFacts(p);
  const byKey = Object.fromEntries(facts.map((f) => [f.key, f]));

  it("fatos ricos por categoria oficial, ausentes, silêncio, checkout, selos e legendas", () => {
    expect(amenityCategorySlug("Cozinha e sala de jantar")).toBe("cozinha_e_sala_de_jantar");
    expect(amenityCategorySlug("Climatização")).toBe("climatizacao");
    expect(byKey["comodidade_banheiro"]!.content).toBe("• Secador de cabelo\n• Xampu");
    expect(byKey["comodidade_climatizacao"]!.content).toBe("• Ar-condicionado");
    expect(byKey["comodidade_seguranca_domestica"]!.content).toBe("• Extintor de incêndio");
    // A lista plana não repete o que já está nas categorias.
    expect(byKey["comodidades"]).toBeUndefined();
    expect(byKey["comodidades_ausentes"]!.content).toContain("Alarme de fumaça");
    expect(byKey["horario_silencio"]!.content).toBe("22:00 - 08:00");
    expect(byKey["tarefas_checkout"]!.content).toBe("• Jogue o lixo fora\n• Desligue tudo: ar-condicionado e luzes\n• Tranque a porta");
    expect(byKey["selos_anuncio"]!.content).toBe("Anúncio é Preferido dos hóspedes\nNota de Limpeza: 4,9\nNota de Localização: 4,8");
    expect(byKey["destaques_anuncio"]!.content).toBe("• Self check-in\n• Fechadura inteligente");
    // "Cozinha" é só o nome do cômodo: não é legenda útil.
    expect(byKey["fotos_legendas"]!.content).toBe(
      "• Sala de estar: Sofá-cama de frente para a TV\n• Sala de estar: Janela ampla com vista para o parque\n• Quarto 1: Cama queen com enxoval",
    );
    // Wi-Fi nunca vira fato do Dossiê (credencial fica só nas colunas próprias).
    expect(facts.some((f) => /foz2026/.test(f.content) && !f.key.startsWith("descricao_"))).toBe(false);
  });

  it("audiências: tarefas de checkout = G; comodidades, notas, fotos e regras públicas = P", () => {
    expect(listingFactAudience("tarefas_checkout")).toBe("G");
    for (const k of ["comodidade_banheiro", "comodidade_seguranca_domestica", "comodidades_ausentes", "horario_silencio", "selos_anuncio", "fotos_legendas", "regras_publicas", "destaques_anuncio"]) {
      expect(listingFactAudience(k), k).toBe("P");
    }
  });

  it("legendas de fotos limitadas a 30", () => {
    const many: PublicListing = { ...p, photos: Array.from({ length: 80 }, (_, i) => ({ url: `https://a0.muscache.com/${i}.jpg`, room: null, caption: `Detalhe número ${i} do apartamento` })) };
    const f = publicFacts(many).find((x) => x.key === "fotos_legendas")!;
    expect(f.content.split("\n")).toHaveLength(MAX_PHOTO_CAPTION_FACTS);
  });

  it("properties: galeria completa, coordenadas, saída e Wi-Fi só preenchem o vazio", () => {
    const empty = { lat: null, lng: null, checkout_instructions: null, wifi_ssid: null, wifi_password: null, gallery_images: [] };
    const patch = publicPropertyPatch(p, empty, {}, false);
    expect(patch["gallery_images"]).toEqual(p.photos!.map((x) => x.url));
    expect([patch["lat"], patch["lng"]]).toEqual([-25.5163, -54.5854]);
    expect(patch["checkout_instructions"]).toBe("• Jogue o lixo fora\n• Desligue tudo: ar-condicionado e luzes\n• Tranque a porta");
    expect([patch["wifi_ssid"], patch["wifi_password"]]).toEqual(["CasaFoz_5G", "foz2026!"]);

    const filled = { lat: -25.1, lng: -54.1, checkout_instructions: "Deixe a chave no cofre", wifi_ssid: "Manual", wifi_password: null, gallery_images: ["https://meu-storage.example/foto.jpg"] };
    expect(publicPropertyPatch(p, filled, {}, false)).toEqual({});
  });

  it("a API do anfitrião prevalece: fotos e campos que ela trouxe não são tocados", () => {
    const empty = { lat: null, lng: null, checkout_instructions: null, wifi_ssid: null, wifi_password: null, gallery_images: [] };
    const out = publicPropertyPatch(p, empty, { lat: 1, lng: 2, checkout_instructions: "da API", wifi_ssid: "api" }, true);
    expect(out).toEqual({});
  });
});
