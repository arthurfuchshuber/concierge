// O QUE A IA DECLARA NÃO SABER (F4, primeira etapa, 25/12/2026). Só medição, pura, sem rede. A decisão já traz
// `missingInformation` e `capabilityNeeds`; aqui viram um código fechado para o rastro da geração, depois de a decisão
// estar tomada. Nada lê este código no turno: não muda resposta, decisão, roteiro nem chamado.
// O texto que o modelo escreveu nunca é guardado: sai só a quantidade e o rótulo de uma lista fixa. O rótulo é estatística
// grosseira por palavra ("sobre o que faltou informação"), nunca base para julgar mensagem ou agir.
import type { ModelDecision } from "@/lib/guest-ai/orchestrator/contracts";
import { isCapabilityId } from "@/lib/guest-ai/orchestrator/capabilities";

const TOPICS = [
  ["wifi", /\b(wi-?fi|internet|rede sem fio)\b/],
  [
    "acesso",
    /\b(chaves?|fechaduras?|senhas?|codigos?|cofre|portao|portaria|porteiro|acesso|access|keys?|lock|llaves?|clave)\b/,
  ],
  ["estacionamento", /\b(garagem|estacion\w*|vagas?|parking|cochera|aparcamiento)\b/],
  [
    "horarios",
    /\b(check-?\s?(in|out)|horarios?|early|late|entrada antecipada|saida tardia|arrival|chegada|llegada)\b/,
  ],
  ["datas", /\b(datas?|disponibilidade|calendario|noites?|availability|dates?|fechas?)\b/],
  [
    "valores",
    /\b(valor(es)?|precos?|taxas?|desconto|diarias?|orcamento|custos?|pagamento|price|fees?|precio)\b/,
  ],
  [
    "itens_da_casa",
    /\b(cozinha|utensilios?|eletrodomesticos?|cafeteira|geladeira|microondas|fogao|forno|liquidificador|ferro|secador|ventilador|ar[- ]condicionado|aquecedor|tv|televisao|churrasqueira|maquina de lavar|comodidades?|amenit\w+|equipamentos?|berco)\b/,
  ],
  [
    "enxoval",
    /\b(toalhas?|lencois|lencol|roupas? de cama|enxoval|cobertor(es)?|travesseiros?|towels?|linens?)\b/,
  ],
  [
    "lotacao",
    /\b(camas?|quartos?|capacidade|colchao|colchoes|numero de (hospedes|pessoas)|beds?|bedrooms?)\b/,
  ],
  ["animais", /\b(pets?|animal|animais|cachorros?|caes|gatos?|mascotas?|dogs?)\b/],
  [
    "localizacao",
    /\b(enderecos?|localizacao|distancias?|rota|trajeto|praia|metro|onibus|transporte|bairro|address|location|distance)\b/,
  ],
  [
    "regiao",
    /\b(restaurantes?|mercados?|supermercados?|farmacias?|passeios?|eventos?|padarias?|hospital|restaurants?)\b/,
  ],
  ["regras", /\b(regras?|permitido|permitida|festas?|fumar|visitas?|barulho|rules?)\b/],
  ["reparo", /\b(manutencao|defeito|conserto|vazamento|quebrad[oa]|reparo|repair)\b/],
] as const;

export type GapTopic = (typeof TOPICS)[number][0] | "outros";

const plain = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** `null` = nada declarado (ou decisão ilegível: a medição nunca derruba o turno). */
export function declaredGapsCode(
  decision: Pick<ModelDecision, "missingInformation" | "capabilityNeeds"> | null | undefined,
): string | null {
  try {
    if (!decision) return null;
    const missing = decision.missingInformation;
    const capabilities = [
      ...new Set(decision.capabilityNeeds.map((n) => n.capability).filter(isCapabilityId)),
    ];
    if (!missing.length && !capabilities.length) return null;
    const topics = new Set<GapTopic>();
    for (const item of missing) {
      const text = plain(item);
      const found = TOPICS.filter(([, re]) => re.test(text)).map(([name]) => name);
      for (const t of found.length ? found : (["outros"] as const)) topics.add(t);
    }
    return `lacunas:${missing.length};assuntos=${[...topics].join("+") || "nada"};capacidades=${capabilities.join("+") || "nada"}`;
  } catch {
    return null;
  }
}
