/**
 * Painel do Assistente do Painel (pedido explícito, 07/09/2026).
 *
 * A parte que merece atenção é a confirmação de ação. Quando a resposta vem
 * com uma `pendingAction`, o painel mostra o cartão com os campos exatos que
 * serão gravados e só grava no clique — chamando a MESMA server function que
 * a tela correspondente usaria (`createTask`, `setTaskStatus`, `markNoShow`).
 * Nada de um caminho de escrita paralelo: se a regra de criação de pendência
 * mudar amanhã, o assistente acompanha sem ninguém lembrar dele.
 *
 * Por isso também as queries do painel são invalidadas depois de confirmar —
 * o quadro atrás precisa refletir o que acabou de acontecer.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouterState } from "@tanstack/react-router";
import {
  Send,
  Loader2,
  X,
  Paperclip,
  Mic,
  ChevronUp,
  Check,
  Sparkles,
  ChevronLeft,
  Search,
} from "lucide-react";
import {
  askAssistant,
  queueAssistantMessage,
  listAssistantThread,
  transcribeAssistantAudio,
  recordAssistantAction,
} from "@/lib/assistant.functions";
import { AudioRecorderButton, type RecordedAudio } from "@/components/handoff/AudioRecorderButton";
import { createTask, deleteTasks, setTaskStatus, setTasksStatusBulk } from "@/lib/tasks.functions";
import { advanceArrival, markNoShow, upsertArrivalStatus } from "@/lib/dashboard.functions";
import { createRecordSituation } from "@/lib/reservation-records.functions";
import { pushCalendarFn, pushListingSettingsFn } from "@/lib/listing-writeback.functions";
import { createManualBlockFn, removeManualBlockFn, syncBlockAvailabilityFn } from "@/lib/manual-blocks.functions";
import { saveOwnerLedgerEntry } from "@/lib/owner-finance.functions";
import { savePlaybookRow } from "@/lib/playbook.functions";
import { extFor, inferKind } from "@/components/dashboard/record-draft";
import { enviarMidia } from "@/lib/media-upload";
import type { AssistantAsk, AssistantMessage, PendingAction } from "@/lib/assistant-types";
import { requiresExplicitConfirmation } from "@/lib/assistant-types";
import { mergeAssistantMessages } from "@/lib/assistant/merge-messages";
import { orphanState } from "@/lib/assistant/orphan-question";
import { openQuestion } from "@/lib/assistant/ask-queue";
import { useAskQueue } from "@/components/assistant/use-ask-queue";
import { supabase } from "@/integrations/supabase/client";
import { ChatMarkdown } from "@/components/chat/ChatMarkdown";
import { LazyChatChart, isChartBlock } from "@/components/assistant/chat-chart-lazy";
import { streamingPreview } from "@/lib/assistant/chart-spec";
import { ChatImage } from "@/components/assistant/ChatImage";
import {
  COMPOSER_BAR,
  COMPOSER_FIELD,
  COMPOSER_ICON_BTN,
  COMPOSER_SEND_BTN,
} from "@/components/chat/composer-styles";
import { toast } from "sonner";
import { SearchActionRow } from "@/components/dashboard/SearchActionRow";
import { CORNER_CLOSE_CLASS } from "@/components/ui/corner-close";
import { TelaCheiaTop } from "@/components/ui/tela-cheia-top";
import { useVisualViewport } from "@/hooks/useVisualViewport";
import { longPressCopyClass, useLongPressCopy } from "@/lib/use-long-press-copy";

/** Ficha do arquivo que segue com a pergunta (o conteúdo fica no aparelho). */
type AskAttachment = {
  name: string;
  mime: string;
  sizeBytes: number;
  kind: "photo" | "video" | "audio" | "file";
};

/** Arquivo escolhido para a próxima pergunta. */
type PickedFile = AskAttachment & { file: File; dataUrl: string | null };
/** Mensagem a caminho da IA, agora ou quando chegar a vez dela. */
type OutgoingAsk = { id: string; text: string; hasFile: boolean; attached: PickedFile | null };

/** Blob → base64 puro (sem o cabeçalho data:), que é o que a transcrição espera. */
function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(new Error("Não consegui ler o áudio gravado."));
    reader.readAsDataURL(blob);
  });
}

/** A conexão caiu depois que o servidor recebeu a pergunta: a resposta é terminada em segundo plano. */
const BACKGROUND_REASON = "em-segundo-plano";
/** Altura máxima do campo de mensagem antes de rolar por dentro. */
const DRAFT_MAX_PX = 128;

/** Ajusta a altura do campo ao texto, de uma linha até `DRAFT_MAX_PX`. */
function fitDraftHeight(el: HTMLTextAreaElement | null) {
  if (!el) return;
  el.style.height = "auto";
  el.style.height = `${Math.min(el.scrollHeight, DRAFT_MAX_PX)}px`;
}

/** Celular/tablet: teclado sem Shift, então Enter quebra a linha e quem envia é o botão. */
function isTouchDevice(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches === true;
}

const SUGESTOES = [
  "Como marco que o hóspede não compareceu?",
  "Quantas limpezas eu tenho amanhã?",
  "Por que a pendência de manutenção já aparece na limpeza?",
];

export function AssistantPanel({
  onClose,
  suggestions,
}: {
  onClose: () => void;
  /** Passo a passo (regra do titular, 13/12): atalhos da etapa atual, que nunca citam algo que a pessoa ainda não viu. */
  suggestions?: string[];
}) {
  const qc = useQueryClient();
  const viewport = useVisualViewport();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  const askFn = useServerFn(askAssistant);
  const listFn = useServerFn(listAssistantThread);
  const createTaskFn = useServerFn(createTask);
  const setStatusFn = useServerFn(setTaskStatus);
  const recordActionFn = useServerFn(recordAssistantAction);
  const deleteTasksFn = useServerFn(deleteTasks);
  const setTasksBulkFn = useServerFn(setTasksStatusBulk);
  const noShowFn = useServerFn(markNoShow);
  const predictionFn = useServerFn(upsertArrivalStatus);
  const advanceFn = useServerFn(advanceArrival);
  const transcribeFn = useServerFn(transcribeAssistantAudio);
  const queueFn = useServerFn(queueAssistantMessage);
  const createRecordSituationFn = useServerFn(createRecordSituation);
  const createBlockFn = useServerFn(createManualBlockFn);
  const removeBlockFn = useServerFn(removeManualBlockFn);
  const syncBlockFn = useServerFn(syncBlockAvailabilityFn);
  const ledgerFn = useServerFn(saveOwnerLedgerEntry);
  const dossierFn = useServerFn(savePlaybookRow);

  const [threadId, setThreadId] = useState<string | null>(null);
  const [histQuery, setHistQuery] = useState("");
  const [showSearch, setShowSearch] = useState(false);
  const [draft, setDraft] = useState("");
  // Mensagens desta sessão de tela — o histórico gravado entra por baixo delas
  // na primeira carga e depois não é mais relido, pra não piscar a conversa.
  const [live, setLive] = useState<AssistantMessage[]>([]);
  /** Ações preparadas esperando o toque. Na rajada pode haver mais de uma, e uma não apaga a outra. */
  const [pending, setPending] = useState<PendingAction[]>([]);
  const [doneActions, setDoneActions] = useState<Set<string>>(new Set());
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const draftRef = useRef<HTMLTextAreaElement>(null);
  /**
   * Bolhas PROVISÓRIAS da pergunta (id local → texto enviado). Quando o servidor devolve o id gravado, a bolha
   * passa a usá-lo; se a resposta veio em segundo plano (a conexão caiu), o histórico relido absorve a bolha pelo
   * texto. Assim a mesma pergunta nunca aparece duas vezes.
   */
  const optimisticRef = useRef(new Map<string, string>());
  /** Trava de duplo toque: vale só até o próximo render, quando o campo já está limpo. */
  const sendingRef = useRef(false);
  /** Perguntas que já tiveram resposta nesta tela: o histórico em memória pode ainda dizer que estão abertas. */
  const settledRef = useRef(new Set<string>());
  const threadRef = useRef<string | null>(null);
  threadRef.current = threadId;
  /** A conexão caiu com o turno rodando: a fila espera a resposta que o servidor termina sozinho. */
  const [background, setBackground] = useState<number | null>(null);
  /**
   * ARQUIVO ANEXADO À PRÓXIMA PERGUNTA (21/09/2026).
   *
   * Aceita qualquer tipo. Imagem também vira data URL, para o modelo olhar o
   * print. Os outros (vídeo, áudio, documento) seguem só como ficha — o
   * conteúdo fica aqui no aparelho e só sobe se a pessoa confirmar o anexo a
   * uma estadia, pelo mesmo caminho da tela de registros.
   */
  const [image, setImage] = useState<PickedFile | null>(null);
  /** O último arquivo enviado na conversa — é ele que sobe na confirmação. */
  const sentFileRef = useRef<File | null>(null);
  /** Arquivo de cada ação preparada: outro envio na rajada não troca o que sobe na confirmação. */
  const actionFileRef = useRef(new WeakMap<PendingAction, File>());
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  /** O que o servidor está fazendo agora e o texto que já foi escrito. */
  const [stage, setStage] = useState<string | null>(null);
  const [streamed, setStreamed] = useState("");

  /** Há uma pergunta gravada esperando a resposta que o servidor termina em segundo plano (ver `orphanState`). */
  const waitingRef = useRef(false);
  const history = useQuery({
    queryKey: ["assistant-thread"],
    queryFn: () => listFn({ data: {} }),
    staleTime: 60_000,
    // Enquanto a resposta é terminada em segundo plano, confere de tempos em tempos (o tempo real também avisa).
    refetchInterval: () => (waitingRef.current ? 5_000 : false),
  });

  /**
   * HISTÓRICO PERMANENTE (pedido explícito, 09/09/2026).
   *
   * O servidor devolve a última página e diz se existem mensagens anteriores;
   * `older` guarda as páginas já buscadas, na ordem certa. Nada é descartado —
   * o que existe é uma janela que a pessoa vai abrindo para trás.
   *
   * Carregar tudo de uma vez seria a única maneira de "mostrar tudo" que
   * trava o navegador depois de alguns meses de uso.
   */
  const [older, setOlder] = useState<AssistantMessage[]>([]);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const oldestLoaded = older[0]?.createdAt ?? history.data?.messages?.[0]?.createdAt ?? null;
  const [moreBefore, setMoreBefore] = useState<boolean | null>(null);
  const hasOlder = moreBefore ?? history.data?.hasMore ?? false;

  async function loadOlder() {
    if (loadingOlder || !oldestLoaded) return;
    setLoadingOlder(true);
    try {
      const res = await listFn({ data: { before: oldestLoaded } });
      setOlder((prev) => [...res.messages, ...prev]);
      setMoreBefore(res.hasMore);
    } catch {
      toast.error("Não consegui carregar as mensagens anteriores.");
    } finally {
      setLoadingOlder(false);
    }
  }

  useEffect(() => {
    if (history.data?.threadId && !threadId) setThreadId(history.data.threadId);
  }, [history.data?.threadId, threadId]);

  /**
   * SEM DUPLICIDADE (14/12/2026). O histórico gravado é relido pelo tempo real (`LiveSync`) e depois de cada ação
   * confirmada; as mensagens desta sessão (`live`) continuam na tela para não piscar. Antes as duas listas eram só
   * concatenadas, e pergunta e resposta apareciam repetidas. Agora o que já veio do banco (mesmo id) sai de `live`,
   * e a bolha provisória da pergunta é absorvida pela pergunta gravada com o mesmo texto.
   */
  const messages = useMemo(
    () => mergeAssistantMessages(older, history.data?.messages ?? [], live, optimisticRef.current),
    [older, history.data?.messages, live],
  );

  // Ações que uma resposta posterior invalidou, também quando ela chega pelo histórico (conexão caiu no meio).
  const supersededRef = useRef(new Set<string>());
  for (const m of messages) for (const id of m.supersededActionIds ?? []) supersededRef.current.add(id);
  const pendingRef = useRef(pending);
  pendingRef.current = pending;
  const confirmingRef = useRef(new WeakSet<PendingAction>());

  // Enviou (ou limpou o campo): volta para uma linha.
  useEffect(() => {
    if (!draft) fitDraftHeight(draftRef.current);
  }, [draft]);

  const scrollToEnd = useCallback(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, []);

  /**
   * ROLAGEM QUANDO O TECLADO ABRE (14/12/2026). No celular o teclado encolhe a área visível; sem acompanhar a
   * altura, as últimas mensagens ficavam escondidas atrás dele. Rola na hora e de novo depois da animação do iOS.
   */
  useEffect(() => {
    scrollToEnd();
    const t = setTimeout(scrollToEnd, 120);
    return () => clearTimeout(t);
  }, [messages.length, pending, streamed, viewport.keyboardOpen, viewport.height, scrollToEnd]);

  /**
   * RESPOSTA EM TEMPO REAL (20/09/2026 — "está demorando MUITO para responder").
   *
   * A pergunta vai para a rota SSE e o painel mostra o que está acontecendo
   * ("consultando pendências") e o texto conforme ele é escrito, em vez de um
   * "pensando…" mudo até o fim. Se o streaming não subir, cai na server
   * function de sempre — mesma resposta, só sem o acompanhamento.
   */
  async function askStreaming(v: {
    text: string;
    existingUserMessageId: string | null;
    imageDataUrl: string | null;
    attachment: AskAttachment | null;
    openActionIds: string[];
  }): Promise<AssistantAsk> {
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) throw new Error("sem-sessao");

    const res = await fetch("/api/assistant-stream", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        threadId: threadRef.current,
        message: v.text,
        existingUserMessageId: v.existingUserMessageId,
        currentPath: pathname,
        imageDataUrl: v.imageDataUrl,
        attachment: v.attachment,
        openActionIds: v.openActionIds,
      }),
    });
    if (!res.ok || !res.body) throw new Error("sem-streaming");
    // Daqui em diante o servidor JÁ gravou a pergunta e o turno roda sozinho: se a conexão cair (app minimizado,
    // rede oscilou), a resposta é terminada em segundo plano. Repetir pela reserva rodaria o turno duas vezes.
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let done: AssistantAsk | null = null;
    let failure: string | null = null;
    let currentStep = 0;
    let partial = "";

    const handle = (event: string, payload: any) => {
      if (event === "stage") setStage(String(payload?.label ?? ""));
      else if (event === "delta") {
        // Cada rodada de ferramentas pode escrever texto; o que vale é o
        // da rodada atual — o preâmbulo da anterior não fica colado.
        if (payload?.step !== currentStep) {
          currentStep = payload?.step ?? currentStep;
          partial = "";
        }
        partial += String(payload?.text ?? "");
        setStreamed(partial);
      } else if (event === "done") done = payload as AssistantAsk;
      else if (event === "error") failure = String(payload?.message ?? "");
    };

    while (true) {
      let chunk: ReadableStreamReadResult<Uint8Array>;
      try {
        chunk = await reader.read();
      } catch {
        throw new Error(BACKGROUND_REASON);
      }
      if (chunk.done) break;
      buffer += decoder.decode(chunk.value, { stream: true });
      const blocks = buffer.split("\n\n");
      buffer = blocks.pop() ?? "";
      for (const block of blocks) {
        let event = "message";
        let dataLine = "";
        for (const line of block.split("\n")) {
          if (line.startsWith("event:")) event = line.slice(6).trim();
          else if (line.startsWith("data:")) dataLine += line.slice(5).trim();
        }
        if (!dataLine) continue;
        try {
          handle(event, JSON.parse(dataLine));
        } catch {
          /* bloco parcial — ignora */
        }
      }
    }

    if (failure) throw new Error(failure);
    if (!done) throw new Error(BACKGROUND_REASON);
    return done;
  }

  const ask = useMutation({
    mutationFn: async (v: {
      /** Id da bolha provisória desta pergunta. */
      localId: string;
      text: string;
      /** Retomada: id da pergunta já gravada (não grava de novo). */
      existingUserMessageId: string | null;
      imageDataUrl: string | null;
      attachment: AskAttachment | null;
      openActionIds: string[];
    }) => {
      try {
        return await askStreaming(v);
      } catch (err) {
        // Erro do próprio turno (o servidor respondeu "error") não se repete:
        // repetir gastaria outra vez e devolveria o mesmo problema.
        const reason = err instanceof Error ? err.message : "";
        if (reason && reason !== "sem-streaming" && reason !== "sem-sessao") throw err;
        return askFn({
          data: {
            threadId: threadRef.current,
            message: v.text,
            existingUserMessageId: v.existingUserMessageId,
            currentPath: pathname,
            imageDataUrl: v.imageDataUrl,
            attachment: v.attachment,
            openActionIds: v.openActionIds,
          },
        });
      } finally {
        setStage(null);
        setStreamed("");
      }
    },
    onSuccess: (res, v) => {
      threadRef.current = res.threadId;
      setThreadId(res.threadId);
      // A bolha provisória passa a ter o id gravado: o histórico relido reconhece a mesma pergunta.
      setLive((prev) => [
        ...prev.map((m) =>
          m.id === v.localId && res.userMessageId && !v.existingUserMessageId ? { ...m, id: res.userMessageId } : m,
        ),
        res.message,
      ]);
      if (res.userMessageId) {
        optimisticRef.current.delete(v.localId);
        settledRef.current.add(res.userMessageId);
      }
      /**
       * CONFIRMAÇÃO AUTOMÁTICA (pedido explícito, 09/09/2026: "se o usuário
       * pedir 'dispense a confirmação', então ela tem que acatar e manter isso
       * memorizado para aquele usuário específico").
       *
       * A ação segue exatamente o mesmo caminho de sempre — a mutation
       * `confirm`, as mesmas server functions das telas, o mesmo RLS. O que
       * muda é só quem dispara: o clique da pessoa ou esta linha. Por isso a
       * autonomia não vira privilégio: se ela não pode gravar aquilo, falha
       * aqui igual falharia no cartão, com o mesmo erro.
       *
       * `res.autoConfirm` é lido no servidor DEPOIS do turno, então "dispense
       * a confirmação" já vale para a ação preparada nesta mesma mensagem.
       */
      const prepared = res.message.pendingAction;
      if (!prepared) return;
      if (sentFileRef.current) actionFileRef.current.set(prepared, sentFileRef.current);
      // Com mensagem esperando a vez, a pessoa pode estar justamente corrigindo este pedido: a ação espera o toque.
      if (res.autoConfirm && !queue.hasQueued() && !requiresExplicitConfirmation(prepared)) {
        confirm.mutate(prepared);
        return;
      }
      setPending((prev) => [...prev, prepared]);
    },
    onError: (e: unknown, v) => {
      // A mensagem da rajada já está gravada: relê a conversa para oferecer "Continuar resposta".
      if (v.existingUserMessageId) void qc.invalidateQueries({ queryKey: ["assistant-thread"] });
      // A conexão caiu depois que o servidor recebeu a pergunta: a resposta chega pelo histórico, sem erro na tela.
      if (e instanceof Error && e.message === BACKGROUND_REASON) {
        setBackground(Date.now());
        void qc.invalidateQueries({ queryKey: ["assistant-thread"] });
        return;
      }
      toast.error(e instanceof Error ? e.message : "Não consegui responder agora.");
    },
  });

  // Resposta terminada em segundo plano: a fila anda quando o histórico relido não tem mais turno rodando.
  useEffect(() => {
    if (background === null || history.dataUpdatedAt <= background) return;
    if (!history.data?.messages.some((m) => m.turnStatus === "running")) setBackground(null);
  }, [background, history.data, history.dataUpdatedAt]);

  const queue = useAskQueue<OutgoingAsk>({
    running: ask.isPending || background !== null,
    ready: threadId !== null,
    save: async (m) => {
      await queueFn({ data: { id: m.id, threadId: threadRef.current!, message: m.text } });
      optimisticRef.current.delete(m.id);
    },
    launch: (batch, saved) => {
      const last = batch[batch.length - 1]!;
      return runAsk(last, batch.find((m) => m.hasFile)?.attached ?? null, saved).then((res) => {
        if (res) batch.forEach((m) => settledRef.current.add(m.id));
      });
    },
  });

  const busy = ask.isPending || transcribing;

  /**
   * PERGUNTA SEM RESPOSTA (14/12/2026). Última mensagem é uma pergunta e nenhum envio está em andamento nesta
   * tela: até 45 s do envio, a resposta ainda pode estar sendo terminada em segundo plano ("Terminando a
   * resposta…", conferindo a cada 5 s); depois disso, o turno foi interrompido e a pessoa retoma com um toque.
   */
  const lastMessage = openQuestion(messages, settledRef.current);
  const [clock, setClock] = useState(() => Date.now());
  const orphan = orphanState(lastMessage, clock, ask.isPending || queue.size > 0);
  waitingRef.current = orphan.kind === "waiting" || background !== null;
  useEffect(() => {
    if (orphan.kind !== "waiting") return;
    const t = setTimeout(() => setClock(Date.now()), orphan.msLeft + 50);
    return () => clearTimeout(t);
  }, [orphan.kind, orphan.kind === "waiting" ? orphan.msLeft : 0]); // eslint-disable-line react-hooks/exhaustive-deps
  // Mensagem nova (inclusive a que chega pelo tempo real): recalcula com o relógio de agora.
  useEffect(() => {
    setClock(Date.now());
  }, [lastMessage?.id, ask.isPending]);

  function send(text: string) {
    const clean = text.trim();
    if (!clean || transcribing || sendingRef.current) return;
    sendingRef.current = true;
    const attached = image;
    const localId = crypto.randomUUID();
    // RAJADA (26/12/2026): com resposta em andamento, a mensagem entra na conversa e espera a vez; o campo não trava.
    const waits = ask.isPending || background !== null || queue.waiting();
    optimisticRef.current.set(localId, clean);
    setDraft("");
    setImage(null);
    if (!waits) setPending([]);
    setLive((prev) => [
      ...prev,
      {
        id: localId,
        // Marca o arquivo na própria bolha: sem isso, a pessoa manda um print
        // e a conversa não guarda sinal nenhum de que ele foi junto.
        content: attached ? `${clean}\n\n📎 ${attached.name}` : clean,
        role: "user",
        createdAt: new Date().toISOString(),
        sources: [],
        pendingAction: null,
      },
    ]);
    const item: OutgoingAsk = { id: localId, text: clean, hasFile: Boolean(attached), attached };
    if (waits) queue.enqueue(item);
    else void runAsk(item, attached, false);
  }

  /** Cartões ainda à espera do toque: é o que uma mensagem da rajada pode corrigir. */
  function openActionIds(): string[] {
    return pendingRef.current
      .filter((p) => !supersededRef.current.has(p.actionId ?? "") && !confirmingRef.current.has(p))
      .flatMap((p) => (p.actionId ? [p.actionId] : []))
      .slice(-20);
  }

  /** Um turno, do envio ao fim. Falha já virou aviso na tela (`onError`): aqui nada mais a fazer. */
  function runAsk(m: OutgoingAsk, attached: PickedFile | null, saved: boolean): Promise<AssistantAsk | null> {
    // O arquivo continua guardado aqui depois do envio: é ele que sobe se a
    // pessoa confirmar o anexo à estadia.
    sentFileRef.current = attached?.file ?? sentFileRef.current;
    return ask
      .mutateAsync({
        localId: m.id,
        existingUserMessageId: saved ? m.id : null,
        text: m.text,
        imageDataUrl: attached?.dataUrl ?? null,
        attachment: attached
          ? {
              name: attached.name,
              mime: attached.mime,
              sizeBytes: attached.sizeBytes,
              kind: attached.kind,
            }
          : null,
        openActionIds: saved ? openActionIds() : [],
      })
      .catch(() => null);
  }

  // O campo já foi limpo na tela: o próximo toque é outra mensagem.
  useEffect(() => {
    sendingRef.current = false;
  });

  /**
   * CONTINUAR RESPOSTA (14/12/2026). Pergunta já gravada: o servidor responde a ela sem gravá-la de novo (e, se a
   * resposta já tiver chegado nesse meio-tempo, devolve a mesma). Bolha que nunca chegou ao servidor vai como
   * pergunta nova. Foto ou arquivo da pergunta original não são reenviados: ficam só no aparelho de quem enviou.
   */
  function resume(m: AssistantMessage) {
    if (busy || sendingRef.current || queue.waiting()) return;
    sendingRef.current = true;
    setPending([]);
    const stored = !optimisticRef.current.has(m.id);
    ask.mutate({
      localId: m.id,
      existingUserMessageId: stored ? m.id : null,
      text: optimisticRef.current.get(m.id) ?? m.content,
      imageDataUrl: null,
      attachment: null,
      openActionIds: [],
    });
  }

  function onPickImage(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    // `||` e não `??`: alguns Android entregam o arquivo da câmera com tipo
    // vazio, e string vazia passa pelo nulo-coalescente.
    const mime = file.type || "application/octet-stream";
    const kind = inferKind(mime);
    // 300 MB é o teto do envio de mídia da tela de registros.
    if (file.size > 300_000_000) {
      toast.error("Arquivo muito grande. O limite é 300 MB.");
      return;
    }
    const base = { file, name: file.name, mime, sizeBytes: file.size, kind };
    // Só imagem vira data URL (e só até 6 MB): é o que o modelo consegue
    // olhar. Vídeo, áudio e documento seguem como ficha e sobem depois.
    if (kind === "photo" && file.size <= 6_000_000) {
      const reader = new FileReader();
      reader.onload = () => setImage({ ...base, dataUrl: String(reader.result) });
      reader.onerror = () => toast.error("Não consegui ler esse arquivo.");
      reader.readAsDataURL(file);
      return;
    }
    setImage({ ...base, dataUrl: null });
  }

  /**
   * Áudio vira texto e segue como qualquer pergunta digitada — inclusive o
   * cartão de confirmação, quando é um pedido de ação. Falar é outra forma de
   * escrever, não um segundo caminho com regras próprias.
   */
  async function onRecorded(a: RecordedAudio) {
    setRecording(false);
    setTranscribing(true);
    try {
      const base64 = await blobToBase64(a.blob);
      const { text } = await transcribeFn({ data: { audioBase64: base64, mimeType: a.mime } });
      setTranscribing(false);
      send(text);
    } catch (err) {
      setTranscribing(false);
      toast.error(err instanceof Error ? err.message : "Não consegui transcrever o áudio.");
    }
  }

  /** Executa a ação confirmada pela mesma porta que a interface normal usa. */
  const confirm = useMutation({
    mutationFn: async (p: PendingAction) => {
      // A pessoa corrigiu este pedido depois: ele não executa mais, nem por um toque dado no mesmo instante.
      if (supersededRef.current.has(p.actionId ?? "")) throw new Error("Este pedido foi substituído pelo mais recente.");
      confirmingRef.current.add(p);
      const a = p.action;
      if (a.kind === "attach_record_media") {
        /**
         * O arquivo sobe AGORA, não na pergunta: mesma sequência da tela de
         * registros — primeiro o storage, depois a linha. Falhando o envio,
         * nada é gravado e a mensagem de erro é a mesma que a equipe vê no
         * celular.
         */
        const file = actionFileRef.current.get(p) ?? sentFileRef.current;
        if (!file) {
          throw new Error("O arquivo não está mais aqui. Anexe de novo e peça outra vez.");
        }
        const mime = file.type || "application/octet-stream";
        const kind = inferKind(mime);
        const pasta = a.payload.logId ?? a.payload.reservationId ?? "avulso";
        const path = `${a.payload.propertyId}/${pasta}/${crypto.randomUUID()}.${extFor(kind, mime)}`;
        const envio = await enviarMidia({
          bucket: "reservation-records",
          path,
          blob: file,
          contentType: mime,
        });
        if (!envio.ok) throw new Error(envio.mensagem ?? "Não consegui enviar o arquivo.");

        await createRecordSituationFn({
          data: {
            propertyId: a.payload.propertyId,
            logId: a.payload.logId ?? undefined,
            reservationId: a.payload.reservationId ?? undefined,
            cardMode: a.payload.cardMode,
            category: a.payload.category,
            title: a.payload.title,
            description: a.payload.description,
            media: [{ path, kind, mime, sizeBytes: file.size }],
          },
        } as never);
        if (sentFileRef.current === file) sentFileRef.current = null;
        return;
      }
      if (a.kind === "create_task") {
        await createTaskFn({
          data: {
            title: a.payload.title,
            description: a.payload.description ?? undefined,
            category: a.payload.category,
            priority: a.payload.priority,
            propertyId: a.payload.propertyId ?? undefined,
            ownerContactId: a.payload.ownerContactId ?? undefined,
            dueDate: a.payload.dueDate ?? undefined,
            showInCleaning: a.payload.showInCleaning ?? undefined,
            recurrenceDays: a.payload.recurrenceDays ?? undefined,
          },
        } as never);
        return;
      }
      if (a.kind === "complete_task") {
        await setStatusFn({
          data: {
            taskId: a.payload.taskId,
            status: "done",
            resolutionNote: a.payload.resolutionNote,
          },
        } as never);
        return;
      }
      if (a.kind === "create_task_bulk") {
        /**
         * UMA confirmação, N gravações — pedido explícito (08/09/2026): "crie
         * a recorrência em todos os imóveis sem me pedir para confirmar a
         * gravação de cada um deles".
         *
         * Em série, de propósito: `createTask` é a MESMA server function da
         * tela de Pendências, e disparar quarenta em paralelo só troca a
         * espera do usuário por picos no banco. Em série, um erro no meio não
         * derruba o que já entrou — o que já foi criado, fica.
         */
        const falhas: string[] = [];
        for (const prop of a.payload.properties) {
          try {
            await createTaskFn({
              data: {
                title: a.payload.base.title,
                description: a.payload.base.description ?? undefined,
                category: a.payload.base.category,
                priority: a.payload.base.priority,
                propertyId: prop.id,
                dueDate: a.payload.base.dueDate ?? undefined,
                showInCleaning: a.payload.base.showInCleaning ?? undefined,
                recurrenceDays: a.payload.base.recurrenceDays ?? undefined,
              },
            } as never);
          } catch {
            falhas.push(prop.name);
          }
        }
        if (falhas.length) {
          throw new Error(
            `Criei em ${a.payload.properties.length - falhas.length} de ${a.payload.properties.length}. Não consegui em: ${falhas.join(", ")}.`,
          );
        }
        return;
      }
      if (a.kind === "set_task_status") {
        await setStatusFn({
          data: { taskId: a.payload.taskId, status: a.payload.status },
        } as never);
        return;
      }
      if (a.kind === "listing_settings" || a.kind === "calendar_change") {
        const r =
          a.kind === "listing_settings"
            ? await pushListingSettingsFn({ data: { propertyId: a.payload.propertyId, patch: a.payload.patch, allowPricing: a.payload.allowPricing } } as never)
            : await pushCalendarFn({
                data: { propertyId: a.payload.propertyId, dateFrom: a.payload.dateFrom, dateTo: a.payload.dateTo, fields: a.payload.fields, allowPricing: a.payload.allowPricing },
              } as never);
        const res = r as { ok: boolean; errors: string[] };
        if (!res.ok) throw new Error(res.errors?.[0] ?? "Não foi possível enviar ao Airbnb.");
        return;
      }
      if (a.kind === "manual_block") {
        // Mesmo caminho do botão da tela: grava o bloqueio e depois empurra a disponibilidade (fila ARI).
        await createBlockFn({
          data: { propertyId: a.payload.propertyId, from: a.payload.from, to: a.payload.to, note: a.payload.note },
        } as never);
        await syncBlockFn({ data: { propertyId: a.payload.propertyId } } as never);
        return;
      }
      if (a.kind === "manual_block_remove") {
        // Mesmo caminho do botão da tela: cancela o bloqueio e depois libera as datas na fila ARI.
        await removeBlockFn({ data: { propertyId: a.payload.propertyId, id: a.payload.blockId } } as never);
        await syncBlockFn({ data: { propertyId: a.payload.propertyId } } as never);
        return;
      }
      if (a.kind === "ledger_expense") {
        await ledgerFn({
          data: {
            ownerId: a.payload.ownerId,
            propertyId: a.payload.propertyId,
            direction: a.payload.direction,
            description: a.payload.description,
            amount: a.payload.amount,
            dueDate: a.payload.dueDate,
            paid: false,
          },
        } as never);
        return;
      }
      if (a.kind === "dossier_update") {
        await dossierFn({
          data: { propertyId: a.payload.propertyId, rowId: a.payload.rowId, value: a.payload.value },
        } as never);
        return;
      }
      if (a.kind === "set_prediction") {
        await predictionFn({
          data: {
            logId: a.payload.logId ?? undefined,
            reservationId: a.payload.reservationId ?? undefined,
            kind: a.payload.kind,
            // `null` aqui é significativo — é como a tela LIMPA o campo. Por
            // isso não pode virar `undefined` (que o servidor lê como "não
            // mexer neste campo").
            arrivalDateOverride: a.payload.arrivalDateOverride,
            arrivalTimeOverride: a.payload.arrivalTimeOverride,
          },
        } as never);
        return;
      }
      if (a.kind === "task_bulk") {
        /**
         * Uma chamada só para a lista inteira — não um laço de N chamadas como
         * na criação em lote. Ali cada imóvel é uma linha nova e um erro no
         * meio não pode derrubar o que já entrou; aqui é um único `IN (...)`
         * sobre linhas que já existem, então o banco resolve de uma vez e o
         * resultado é tudo-ou-nada, que é o que se espera de "apague estas".
         */
        if (a.payload.operation === "delete") {
          await deleteTasksFn({ data: { taskIds: a.payload.taskIds } } as never);
        } else {
          await setTasksBulkFn({
            data: { taskIds: a.payload.taskIds, status: a.payload.operation },
          } as never);
        }
        return;
      }
      if (a.kind === "advance") {
        await advanceFn({
          data: {
            logId: a.payload.logId ?? undefined,
            reservationId: a.payload.reservationId ?? undefined,
            from: a.payload.from,
            cleaningType: a.payload.cleaningType ?? undefined,
          },
        } as never);
        return;
      }
      await noShowFn({
        data: {
          logId: a.payload.logId ?? undefined,
          reservationId: a.payload.reservationId ?? undefined,
        },
      } as never);
    },
    onSuccess: (_r, p) => {
      setDoneActions((prev) => new Set(prev).add(JSON.stringify(p.action)));
      setPending((prev) => prev.filter((x) => x !== p));
      /* A decisão vira mensagem e fica no histórico para sempre — inclusive
         quando a confirmação automática está ligada e cartão nenhum chegou a
         aparecer na tela. Falha aqui não desfaz a gravação nem incomoda a
         pessoa: o que foi gravado, foi. */
      if (threadId) {
        void recordActionFn({
          data: {
            threadId,
            label: p.confirmLabel,
            detail: p.preview
              .map((r) => `${r.label}: ${r.value}`)
              .join(" · ")
              .slice(0, 2000),
          },
        } as never)
          .then(() => qc.invalidateQueries({ queryKey: ["assistant-thread"] }))
          .catch(() => undefined);
      }
      // Com a confirmação dispensada, este aviso é o ÚNICO sinal de que algo
      // foi gravado — então ele diz o quê, não só "feito".
      toast.success(p.confirmLabel ? `${p.confirmLabel} — feito.` : "Feito.");
      // O quadro atrás precisa refletir a gravação — mesma lógica de
      // invalidação que as telas usam depois de qualquer mutação.
      qc.invalidateQueries();
    },
    onError: (e: unknown, p) => {
      confirmingRef.current.delete(p);
      toast.error(e instanceof Error ? e.message : "Não consegui concluir a ação.");
    },
  });

  // Busca no histórico: filtra as mensagens carregadas (o "Carregar mensagens anteriores" continua valendo).
  const normQ = (t: string) =>
    t
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
  const hq = normQ(histQuery.trim());
  const shownMessages = hq ? messages.filter((m) => normQ(m.content ?? "").includes(hq)) : messages;

  const empty = !messages.length && !history.isLoading;

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      {/* CELULAR (tela cheia): só a barra do sistema (menu, marca e tema); o "‹ Voltar" fica DENTRO do cabeçalho em degradê. */}
      <TelaCheiaTop onClose={onClose} compact={viewport.keyboardOpen} hideDate />
      {/* CABEÇALHO DO CHAT (board 3.1b, 14/12/2026): degradê roxo→magenta, avatar com brilho, "Assistente ConciergeIA" e
          "IA interna · responde em segundos". Computador: X de canto translúcido. Celular: pílula "‹ Voltar" no canto.
          A busca no histórico continua disponível pela lupa, que abre a linha de busca logo abaixo (sem poluir o topo). */}
      <div
        className="relative flex shrink-0 items-center gap-3 py-3.5 pl-4 pr-[84px] text-white max-md:pr-4"
        style={{ background: "linear-gradient(135deg,#7c1ad8 0%,#e82dae 100%)" }}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar"
          className={`${CORNER_CLOSE_CLASS} max-md:hidden !bg-white/[0.22] !text-white hover:!bg-white/[0.32]`}
        >
          <X className="size-[15px]" strokeWidth={1.8} />
        </button>
        <button
          type="button"
          onClick={() => {
            if (showSearch) setHistQuery("");
            setShowSearch((v) => !v);
          }}
          aria-label="Buscar no histórico"
          aria-pressed={showSearch}
          className="absolute right-[38px] top-0 z-10 grid size-8 cursor-pointer place-items-center rounded-bl-[12px] bg-white/[0.22] text-white transition-colors hover:bg-white/[0.32] focus:outline-none focus-visible:ring-2 focus-visible:ring-white max-md:hidden"
        >
          <Search className="size-[15px]" strokeWidth={2} />
        </button>
        <div className="absolute right-[14px] top-[13px] z-10 flex items-center gap-1.5 md:hidden">
          <button
            type="button"
            onClick={() => {
              if (showSearch) setHistQuery("");
              setShowSearch((v) => !v);
            }}
            aria-label="Buscar no histórico"
            aria-pressed={showSearch}
            className="grid size-[26px] cursor-pointer place-items-center rounded-[8px] bg-white/[0.22] text-white transition-colors hover:bg-white/[0.32] focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <Search className="size-[14px]" strokeWidth={2} />
          </button>
          <button
            type="button"
            data-window-back
            onClick={onClose}
            className="inline-flex h-[26px] cursor-pointer items-center gap-0.5 rounded-[8px] bg-white/[0.22] pl-1.5 pr-2.5 text-[12px] font-bold text-white transition-colors hover:bg-white/[0.32] focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <ChevronLeft className="size-[15px]" strokeWidth={2.4} />
            Voltar
          </button>
        </div>
        <span className="grid size-[38px] shrink-0 place-items-center rounded-full bg-white/[0.2]">
          <Sparkles className="size-[19px]" strokeWidth={2} aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[14.5px] font-bold leading-tight max-md:mr-[112px]">Assistente ConciergeIA</h2>
          <p className="mt-0.5 flex items-center gap-1.5 whitespace-nowrap text-[12px] leading-tight opacity-90">
            <span className="size-1.5 shrink-0 rounded-full bg-[#7ee2a8]" aria-hidden />
            IA interna · responde em segundos
          </p>
        </div>
      </div>
      {showSearch ? (
        <div className="shrink-0 border-b border-border px-3 py-2">
          <SearchActionRow value={histQuery} onChange={setHistQuery} placeholder="Buscar no histórico" className="!h-[34px] md:!h-[34px]" />
        </div>
      ) : null}

      <div ref={scrollRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-[color-mix(in_oklab,var(--foreground)_3%,var(--background))] p-4">
        {empty && suggestions ? (
          <div className="grid gap-3.5 py-1">
            <div className="flex items-end gap-2">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-gradient-to-r from-brand-purple to-brand-magenta text-white">
                <Sparkles className="size-3.5" strokeWidth={2} aria-hidden />
              </span>
              <span className="max-w-[84%] rounded-[16px_16px_16px_4px] bg-card px-3.5 py-2.5 text-[13.5px] leading-[1.5] shadow-[0_0_0_1px_var(--border)]">
                Olá! Eu sou a IA do ConciergeIA. Posso ajudar com qualquer etapa do seu cadastro. Sobre o que você quer falar?
              </span>
            </div>
            <div className="flex flex-wrap gap-2 pl-9">
              {suggestions.map((s) => (
                <button
                  type="button"
                  key={s}
                  onClick={() => send(s)}
                  className="inline-flex items-center rounded-full bg-foreground/[0.05] px-3 py-[7px] text-[12.5px] font-semibold text-muted-foreground shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--foreground)_12%,transparent)] transition-colors hover:text-foreground"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : empty ? (
          <div className="space-y-3 py-2">
            <p className="text-sm text-muted-foreground">
              Pergunte como algo funciona, consulte a sua operação ou peça para eu preparar uma
              ação.
            </p>
            <div className="flex flex-col gap-1.5">
              {SUGESTOES.map((s) => (
                <button
                  type="button"
                  key={s}
                  onClick={() => send(s)}
                  className="rounded-lg border border-border bg-card px-3 py-2 text-left text-[12.5px] hover:bg-secondary/50"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {/* O histórico é contínuo: a divisória marca onde alguém começou uma
            conversa nova, sem esconder o que veio antes. */}
        {hasOlder && (
          <div className="flex justify-center pb-1">
            <button
              type="button"
              onClick={loadOlder}
              disabled={loadingOlder}
              className="inline-flex items-center gap-1.5 rounded-[0.3rem] bg-secondary/60 px-2.5 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:text-foreground disabled:opacity-60"
            >
              {loadingOlder ? (
                <Loader2 className="size-3 animate-spin" />
              ) : (
                <ChevronUp className="size-3" />
              )}
              Carregar mensagens anteriores
            </button>
          </div>
        )}

        {histQuery.trim() && shownMessages.length === 0 ? (
          <p className="py-6 text-center text-[13px] text-muted-foreground">Nada encontrado no histórico.</p>
        ) : null}
        {shownMessages.map((m, i) => {
          const prev = i > 0 ? shownMessages[i - 1] : null;
          const newConversation =
            !!prev && !!m.threadId && !!prev.threadId && m.threadId !== prev.threadId;
          return (
            <div key={m.id}>
              {newConversation && (
                <div className="my-3 flex items-center gap-2">
                  <span className="h-px flex-1 bg-border" />
                  <span className="text-[9.5px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
                    Nova conversa
                  </span>
                  <span className="h-px flex-1 bg-border" />
                </div>
              )}
              <MessageBubble message={m} />
            </div>
          );
        })}

        {orphan.kind === "waiting" && (
          <div className="flex items-center gap-2 text-[12px] text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" />
            <span className="min-w-0 break-words">Terminando a resposta…</span>
          </div>
        )}

        {orphan.kind === "interrupted" && !histQuery.trim() && (
          <div className="ml-auto flex max-w-[85%] flex-col items-end gap-2 rounded-lg bg-warning/10 px-3 py-2 text-right">
            <p className="text-[12px] leading-snug text-warning">
              A resposta foi interrompida enquanto o aplicativo estava fechado.
            </p>
            <button
              type="button"
              onClick={() => resume(orphan.message)}
              disabled={busy}
              className="inline-flex h-7 items-center rounded-full bg-warning px-3 text-[12px] font-semibold text-warning-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              Continuar resposta
            </button>
          </div>
        )}

        {background !== null && orphan.kind !== "waiting" && !ask.isPending && (
          <div className="flex items-center gap-2 text-[12px] text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" />
            <span className="min-w-0 break-words">Terminando a resposta…</span>
          </div>
        )}

        {ask.isPending && (
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-[12px] text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin" />
              <span className="min-w-0 break-words">{stage ?? "pensando…"}</span>
            </div>
            {streamed && (
              <div className="min-w-0 text-[13px] leading-relaxed">
                <ChatMarkdown extraComponents={ASSISTANT_MD}>{streamingPreview(streamed)}</ChatMarkdown>
              </div>
            )}
          </div>
        )}

        {pending
          .filter((p) => !doneActions.has(JSON.stringify(p.action)) && !supersededRef.current.has(p.actionId ?? ""))
          .map((p, i) => (
            <ActionCard
              key={p.actionId ?? i}
              pending={p}
              // Mensagem mais nova na fila ou sendo avaliada: ela pode corrigir este pedido, então o toque espera.
              busy={confirm.isPending || ask.isPending || queue.size > 0 || background !== null}
              onConfirm={() => confirm.mutate(p)}
              onCancel={() => setPending((prev) => prev.filter((x) => x !== p))}
            />
          ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(draft);
        }}
        /* ÁREA SEGURA DO iOS (14/12/2026): com o teclado fechado, a barra fica acima do indicador de início do
           aparelho (nunca menos de 8px); com o teclado aberto, a área visível já termina acima dele. */
        className={`shrink-0 border-t border-border bg-surface px-3 pt-2 ${
          viewport.keyboardOpen ? "pb-2" : "pb-[max(8px,env(safe-area-inset-bottom,0px))]"
        }`}
      >
        <input ref={fileRef} type="file" className="hidden" onChange={onPickImage} />

        {image && (
          <div className="mb-2 flex items-center gap-2 rounded-lg border border-border bg-card px-2 py-1.5">
            {image.dataUrl ? (
              <img src={image.dataUrl} alt="" className="size-8 shrink-0 rounded object-cover" />
            ) : (
              <span className="grid size-8 shrink-0 place-items-center rounded bg-muted text-[10px] font-semibold uppercase text-muted-foreground">
                {image.kind === "video"
                  ? "Vid"
                  : image.kind === "audio"
                    ? "Áud"
                    : image.kind === "photo"
                      ? "Foto"
                      : "Arq"}
              </span>
            )}
            <span className="min-w-0 flex-1 truncate text-[11.5px]">
              {image.name}
              <span className="ml-1 text-muted-foreground">
                {(image.sizeBytes / 1_000_000).toFixed(1)} MB
              </span>
            </span>
            <button
              type="button"
              onClick={() => setImage(null)}
              aria-label="Remover arquivo"
              className="grid size-6 shrink-0 place-items-center rounded text-muted-foreground hover:text-destructive"
            >
              <X className="size-3.5" />
            </button>
          </div>
        )}

        {/* Anexo à esquerda, áudio à direita — a mesma disposição do resto do
            sistema, para o gesto não mudar de lugar entre uma tela e outra. */}
        <div className="flex items-end gap-2">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={transcribing}
            aria-label="Anexar arquivo"
            title="Anexar foto, vídeo, áudio ou documento"
            className={COMPOSER_ICON_BTN}
          >
            <Paperclip className="size-4" />
          </button>

          {/* CAMPO QUE CRESCE (14/12/2026, estilo WhatsApp): começa com uma linha (36px) e cresce até 128px conforme o
              texto, em vez de rolar para o lado. No computador Enter envia e Shift+Enter quebra a linha; no celular
              Enter quebra a linha e quem envia é o botão (o teclado do celular não tem Shift). */}
          <div className={`${COMPOSER_FIELD} !h-auto min-h-9 !items-end !rounded-[18px] py-[7px]`}>
            <textarea
              ref={draftRef}
              value={draft}
              rows={1}
              aria-label="Mensagem para o Assistente"
              onChange={(e) => {
                setDraft(e.target.value);
                fitDraftHeight(e.target);
              }}
              onKeyDown={(e) => {
                if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
                if (isTouchDevice()) return;
                e.preventDefault();
                send(draft);
              }}
              onFocus={() => {
                scrollToEnd();
                setTimeout(scrollToEnd, 300);
              }}
              placeholder={transcribing ? "transcrevendo…" : "Pergunte alguma coisa…"}
              disabled={transcribing}
              className="block max-h-32 min-h-0 w-full min-w-0 resize-none overflow-y-auto border-0 bg-transparent p-0 text-sm leading-[1.35rem] shadow-none outline-none placeholder:text-muted-foreground focus:ring-0 focus-visible:ring-0"
            />
          </div>

          {/* Enviar só toma o lugar do microfone quando há texto — do contrário
              o botão de falar sumiria justamente de quem prefere falar. */}
          {draft.trim() || image ? (
            <button
              type="submit"
              disabled={!draft.trim() || transcribing}
              aria-label="Enviar"
              className={`${COMPOSER_SEND_BTN} bg-accent text-accent-foreground`}
            >
              <Send className="size-4" />
            </button>
          ) : transcribing ? (
            <span className="grid size-8 shrink-0 place-items-center text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
            </span>
          ) : recording ? (
            <AudioRecorderButton
              autoStart
              compact
              maxSeconds={120}
              onRecorded={onRecorded}
              onCancel={() => setRecording(false)}
            />
          ) : (
            <button
              type="button"
              onClick={() => setRecording(true)}
              disabled={transcribing}
              aria-label="Falar"
              title="Ditar sua pergunta ou um pedido"
              className={COMPOSER_ICON_BTN}
            >
              <Mic className="size-4" />
            </button>
          )}
        </div>
      </form>
    </div>
  );
}

// Blocos ```grafico viram gráfico; imagens da IA ganham visualizador e download. O resto segue o Markdown padrão.
const ASSISTANT_MD = {
  pre: ({ children, ...props }: { children?: React.ReactNode }) => {
    const child = Array.isArray(children) ? children[0] : children;
    const el = child as React.ReactElement<{ className?: string; children?: React.ReactNode }> | undefined;
    if (el?.props?.className?.includes("language-grafico")) {
      const raw = String(el.props.children ?? "").trim();
      if (isChartBlock(raw)) return <LazyChatChart raw={raw} />;
    }
    return (
      <pre {...props} className="my-1.5 overflow-x-auto rounded-lg bg-black/10 p-2 text-[0.9em] dark:bg-white/10">
        {children}
      </pre>
    );
  },
  img: ({ src, alt }: { src?: string; alt?: string }) => <ChatImage src={src} alt={alt} />,
};

function MessageBubble({ message }: { message: AssistantMessage }) {
  const mine = message.role === "user";
  // TOQUE LONGO (14/12/2026): segurar o balão copia a mensagem inteira (o Markdown puro da resposta),
  // com o balão aceso, vibração e o aviso "Mensagem copiada" — sem arrastar as alças de seleção.
  const press = useLongPressCopy({ textToCopy: message.content ?? "", label: "Mensagem copiada" });

  /**
   * Uma DECISÃO não é uma fala — e não pode se parecer com uma.
   *
   * "Criar em 9 imóveis" dito pela IA é uma proposta; gravado no histórico é
   * um fato. Como bolha de conversa os dois ficariam idênticos, e depois de
   * meses ninguém saberia distinguir o que foi sugerido do que foi feito. Por
   * isso o registro de execução sai como uma linha própria, com o ✓ na cor de
   * confirmado e a lista do que foi gravado embaixo.
   */
  if (message.executedAction) {
    const [label, ...rest] = message.content.split("\n");
    return (
      <div className="flex items-start gap-2 rounded-[0.3rem] border border-emerald-500/25 bg-emerald-500/[0.06] px-2.5 py-2">
        <Check className="mt-[3px] size-3.5 shrink-0 text-emerald-500" strokeWidth={3} />
        <div className="min-w-0 flex-1">
          <div className="text-[12px] font-semibold leading-snug">{label}</div>
          {rest.length > 0 && (
            <div className="mt-0.5 text-[10.5px] leading-snug text-muted-foreground">
              {rest.join(" ")}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={`flex flex-col gap-1.5 ${mine ? "items-end" : "items-start"}`}>
      <div
        {...press.handlers}
        className={`max-w-[88%] break-words rounded-xl px-3 py-2 text-[13px] leading-relaxed ${
          mine
            ? "whitespace-pre-wrap bg-primary text-primary-foreground"
            : `border border-border ${press.isCopiedHighlight ? "" : "bg-card"}`
        } ${longPressCopyClass(press.isCopiedHighlight, mine ? "onPrimary" : "default")}`}
      >
        {/* O que a pessoa digitou é texto puro — se ela escrever asteriscos,
            deve ver asteriscos. Só a resposta da IA passa pelo Markdown. */}
        {mine ? message.content : <ChatMarkdown extraComponents={ASSISTANT_MD}>{message.content}</ChatMarkdown>}
      </div>
    </div>
  );
}

function ActionCard({
  pending,
  busy,
  onConfirm,
  onCancel,
}: {
  pending: PendingAction;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="rounded-xl border border-border border-l-[3px] border-l-accent bg-card p-3">
      <p className="text-[10px] font-bold uppercase tracking-wider text-accent">
        Confirmar antes de gravar
      </p>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[12px]">
        {pending.preview.map((row) => (
          <div key={row.label} className="contents">
            <dt className="text-muted-foreground">{row.label}</dt>
            <dd className="m-0 font-medium">{row.value}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-3 flex gap-2">
        <button
          onClick={onConfirm}
          disabled={busy}
          className="inline-flex items-center gap-1.5 rounded-full bg-primary px-3.5 py-1.5 text-[11.5px] font-semibold text-primary-foreground disabled:opacity-50"
        >
          {busy && <Loader2 className="size-3 animate-spin" />}
          {pending.confirmLabel}
        </button>
        <button
          onClick={onCancel}
          disabled={busy}
          className="rounded-full border border-border bg-card px-3.5 py-1.5 text-[11.5px] font-semibold hover:bg-secondary/50 disabled:opacity-50"
        >
          Cancelar
        </button>
      </div>
    </div>
  );
}
