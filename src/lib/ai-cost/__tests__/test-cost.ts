// Origem de custo usada pelos testes que chamam os gateways com transporte falso (nenhuma chamada real ao provedor).
import type { AiCostContext } from "../ledger";

export const TEST_COST: AiCostContext = Object.freeze({
  origin: "guest_reply.generation",
  conversationId: "00000000-0000-4000-8000-0000000000c1",
});
