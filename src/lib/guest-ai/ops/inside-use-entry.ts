/**
 * USO INTERNO DO IMÓVEL = ENTRADA (M7.5.3, GUEST-OPS-ARRIVAL-02; puro: sem banco, rede nem relógio).
 *
 * Caso Studio 102 (registrado pelo titular): às 02:57 da madrugada da entrada, a hóspede, já dentro do imóvel,
 * reclamou do sofá-cama com foto. A IA respondeu, mas o leitor se absteve (`reader_abstain_not_entry`) e o card de
 * check-in ficou pendente. Quem relata, como fato presente, o estado de um item que só existe DENTRO do imóvel (o
 * sofá-cama está afundado, o chuveiro não esquenta, faltou toalha) está dentro dele.
 *
 * Matriz de evidência (parecer do GPT de 16/12; na dúvida, `null`):
 *  - FORTE: entrada dita com todas as letras ("já entramos", "estou dentro", "estamos instalados"), sem negação,
 *    pergunta, futuro ou dúvida (mesma barreira léxica da entrada).
 *  - FORTE: frase afirmativa (sem "?") com item interno + estado observado ("não liga", "quebrado", "afundado",
 *    "faltando", "está sem água"…), no turno corrente do hóspede. "Está"/"tem" sozinhos não bastam (descrevem
 *    o anúncio tanto quanto o que se vê).
 *  - INSUFICIENTE: pergunta sobre item ("o sofá é de casal?"), plano/futuro/condição ("quando chegar vou ver o
 *    chuveiro"), referência ao anúncio ou às fotos ("vi nas fotos que o sofá…"), passado de outra estadia ("da outra
 *    vez", "ontem"), frase que fala de acesso (senha, porta, chave: é assunto da entrada, não do uso interno) e
 *    dificuldade de acesso em qualquer mensagem do turno.
 * Dia da entrada, fase da estadia, reserva ativa e card pendente ficam com `policy.ts` (as mesmas travas da
 * chegada dita pelo hóspede). Entrada não significa que todos os acessos estão bem: só baixa o card de entrada.
 */
import { explicitEntryMarker, lexicalGuard, normalizeText } from "./lexical";

const W = (words: string[]) => new RegExp(`(?:^|[^a-z0-9'])(?:${words.join("|")})(?=$|[^a-z0-9'])`);

/** Itens que só existem dentro do imóvel. */
const INTERIOR_ITEM = W([
  "sofa(?:[ -]cama)?",
  "cama",
  "colchao",
  "travesseiros?",
  "lencol",
  "lencois",
  "cobertor(?:es)?",
  "edredom",
  "toalhas?",
  "chuveiro",
  "ducha",
  "descarga",
  "vaso(?: sanitario)?",
  "privada",
  "pia",
  "torneira",
  "ralo",
  "ar[ -]condicionado",
  "ar",
  "split",
  "tv",
  "televisao",
  "controle(?: remoto)?",
  "geladeira",
  "frigobar",
  "fogao",
  "cooktop",
  "micro[ -]?ondas",
  "cafeteira",
  "chaleira",
  "lampadas?",
  "tomadas?",
  "cortinas?",
  "persianas?",
  "armario",
  "guarda[ -]roupa",
  "ventilador",
  "secador",
  "ferro de passar",
  "maquina de lavar",
  "lava[ -]loucas",
  "box",
]);

/** Estado observado agora (presente ou passado imediato), afirmativo ou de defeito. */
const OBSERVED_STATE = W([
  "nao (?:esta |ta )?(?:liga|ligou|funciona|funcionou|esquenta|esquentou|gela|gelou|acende|acendeu|sai|desce|fecha|abre)",
  "parou",
  "quebrad[oa]s?",
  "estragad[oa]s?",
  "rasgad[oa]s?",
  "furad[oa]s?",
  "sujos?",
  "sujas?",
  "manchad[oa]s?",
  "molhad[oa]s?",
  "umid[oa]s?",
  "vazando",
  "pingando",
  "entupid[oa]s?",
  "afundad[oa]s?",
  "desconfortavel",
  "duro",
  "dura",
  "barulh[a-z]*",
  "fedendo",
  "cheiro",
  "falt(?:a|am|ando|ou|aram)",
  "(?:esta|estao|ta|tao|ficou|ficaram) sem",
  "sem (?:agua|agua quente|luz|energia|sinal|gas)",
  "achei",
  "encontrei",
  "nao achei",
  "nao encontrei",
  "deixaram",
  "usei",
  "usamos",
  "dormi",
  "dormimos",
  "deitei",
  "tomei banho",
  "liguei",
  "ligamos",
]);

/** Não é observação presente de dentro do imóvel. */
const NOT_INSIDE = W([
  "fotos?",
  "anuncio",
  "site",
  "airbnb",
  "booking",
  "descricao",
  "quando (?:chegar|chegarmos|entrar|entrarmos)",
  "assim que",
  "vou",
  "vamos",
  "iremos",
  "pretend[a-z]*",
  "se",
  "caso",
  "sera",
  "seria",
  "tera",
  "teria",
  "talvez",
  "ontem",
  "outra vez",
  "da ultima vez",
  "na ultima vez",
  "outra estadia",
  "outro imovel",
  "outro apartamento",
  "em casa",
  "na minha casa",
  "lá em casa",
  "la em casa",
]);

/** A frase fala de acesso: assunto da entrada (há detectores próprios), nunca de uso interno. */
const ACCESS_WORDS = W([
  "senha",
  "codigo",
  "cofre",
  "cadeado",
  "chaves?",
  "fechadura",
  "tranca",
  "porta",
  "portao[a-z]*",
  "portaria",
  "tag",
  "interfone",
  "lockbox",
  "teclado",
  "acesso",
  "entrar",
]);

/** Dificuldade de acesso no turno: derruba a entrada. */
const ACCESS_TROUBLE_TURN = W([
  "nao (?:consig[a-z]*|consegu[a-z]*|abre|abriu|entr[a-z]*|funcion[a-z]*|aceit[a-z]*|destrav[a-z]*)",
  "nao (?:estou |to |estamos )?conseguindo",
  "travou",
  "travad[ao]",
  "trancad[ao]s?",
  "errad[ao]s?",
]);
/** Ainda do lado de fora: derruba a entrada mesmo sem palavra de acesso. */
const OUTSIDE = W(["do lado de fora", "aqui fora", "ainda nao entr[a-z]*", "nao conseguimos entrar", "nao consegui entrar"]);

function sentencesOf(text: string): string[] {
  return normalizeText(text)
    .split(/(?<=[.!?;\n])/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** A frase é observação de uso interno? (forte pela matriz acima) */
export function insideUseSentence(sentence: string): boolean {
  const s = normalizeText(sentence);
  if (s.includes("?")) return false;
  if (!INTERIOR_ITEM.test(s) || !OBSERVED_STATE.test(s)) return false;
  if (NOT_INSIDE.test(s) || ACCESS_WORDS.test(s)) return false;
  return true;
}

function accessTroubleIn(text: string): boolean {
  const t = normalizeText(text);
  return (ACCESS_WORDS.test(t) && ACCESS_TROUBLE_TURN.test(t)) || OUTSIDE.test(t);
}

/**
 * No turno corrente do hóspede (as mensagens dele depois da última fala de outro falante), a mensagem mais recente
 * com observação de uso interno, sem dificuldade de acesso no turno. `null` = nenhuma.
 */
export function detectInsideUseEntry(
  history: readonly { messageId: string | null; speaker: string; text: string }[],
): { messageId: string; sentence: string } | null {
  let start = history.length;
  while (start > 0 && history[start - 1]!.speaker === "guest") start -= 1;
  const turn = history.slice(start);
  if (turn.some((e) => accessTroubleIn(e.text))) return null;
  for (let i = turn.length - 1; i >= 0; i -= 1) {
    const e = turn[i]!;
    if (!e.messageId) continue;
    // entrada dita com todas as letras ("já entramos", "estamos instalados") também é uso interno consumado
    const sentence = sentencesOf(e.text).find(
      (x) => insideUseSentence(x) || (explicitEntryMarker(x) && lexicalGuard(x, "checkin_done") === null),
    );
    if (sentence) return { messageId: e.messageId, sentence };
  }
  return null;
}
