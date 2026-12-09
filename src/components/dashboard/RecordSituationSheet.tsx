import { useEffect, useRef, useState } from "react";
import { CalendarWindow, isoToLocalDate, localDateToIso } from "@/components/dashboard/CalendarWindow";
import { OwnerLine } from "@/components/dashboard/OwnerLine";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { notifyAction } from "@/components/UndoActionBar";
import {
  AlertTriangle,
  Camera,
  ChevronRight,
  Check,
  Repeat,
  RotateCcw,
  FileText,
  Images,
  Loader2,
  Mic,
  Paperclip,
  Plus,
  Video,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { track } from "@/lib/trail";
import { comprimirImagem } from "@/lib/image-compress";
import { comprimirVideo } from "@/lib/video-compress";
import { chamarServidor, enviarMidia } from "@/lib/media-upload";
import { enfileirarSituacao, guardadoSoNaMemoria } from "@/lib/offline/situation-outbox";
import {
  apagarRascunho,
  chaveRascunho,
  gravarRascunho,
  lerRascunho,
  resumoRascunho,
  type RascunhoSituacao,
} from "@/lib/offline/situation-draft";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CoverImage } from "@/components/ui/cover-image";
import { cn } from "@/lib/utils";
import { Switch } from "@/components/ui/switch";
import { CheckoutCalendar } from "@/components/dashboard/CheckoutCalendar";
import {
  advance,
  describeFrequency,
  fmtBR,
  type RecurrenceUnit,
} from "@/lib/recurrence-dates";
import { AudioPill } from "@/components/records/AudioPill";
import { AudioRecorderButton, type RecordedAudio } from "@/components/handoff/AudioRecorderButton";
import { CATEGORY_BY_KEY } from "@/components/dashboard/record-categories";
import {
  RECORD_TITLE_MAX,
  SITUATION_MEDIA_MAX,
  appendSituationMedia,
  createRecordSituation,
  undoRecordSituation,
  transcribeRecordAudio,
  type RecordCategory,
} from "@/lib/reservation-records.functions";
import type { CardMode } from "@/components/dashboard/record-categories";
import {
  draftItemFrom,
  extFor,
  type DraftItem,
  type SituationTarget,
} from "@/components/dashboard/record-draft";
import { useRestorableState } from "@/lib/window-restore";

/* Envios que continuam depois de a folha fechar (28/09/2026). */
const progressoGlobal = new Map<string, number>();
let envios2oPlano = 0;
if (typeof window !== "undefined") {
  window.addEventListener("beforeunload", (e) => {
    if (envios2oPlano > 0) {
      e.preventDefault();
      e.returnValue = "";
    }
  });
}


/**
 * A FOLHA DA SITUAÇÃO (pedido explícito, 10/09/2026).
 *
 * "cada vez que o prestador for gravar video/audio/foto, etc.. criar uma
 *  'folha' para aquela situação e um botão 'registrar situação' para que ele
 *  consiga registrar uma nova, e assim por diante"
 *
 * Antes, a captura subia o arquivo na hora e acabava ali: sem título, sem
 * descrição, e cada toque virava um registro (e uma pendência) separado. Agora
 * a captura ABRE ESTA FOLHA e nada sai do aparelho até "Registrar situação":
 *
 *  · a faixa de mídias, com o "+" para juntar mais arquivos DA MESMA situação
 *    (a categoria já é da situação — o "+" não pergunta de novo);
 *  · título curto e descrição, cada um com microfone que vira TEXTO;
 *  · um envio só, que cria UMA pendência com todas as provas dentro.
 *
 * ÁUDIO AQUI É SEMPRE DITADO (pedido explícito, 10/09/2026): "esse botão de
 * áudio ali em mídias não tem que existir, pois há a descrição para caso a
 * pessoa queira explicar por áudio". Ou seja, quem quiser falar fala no
 * microfone do campo e o texto fica gravado — ninguém depois precisa parar a
 * operação para escutar um anexo de voz só para saber do que se trata.
 */

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Não consegui ler o áudio."));
    reader.onloadend = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.readAsDataURL(blob);
  });
}

const KIND_ICON = { photo: Camera, video: Video, audio: Mic, file: Paperclip } as const;

/**
 * Campo de texto com DITADO. O microfone monta o gravador já gravando; ao
 * parar, o áudio vai para a transcrição e o texto cai no campo (somando ao
 * que já estava escrito, nunca substituindo).
 */
export function DictationField({
  label,
  required,
  value,
  onChange,
  placeholder,
  propertyId,
  maxLength,
  multiline,
  dictation = true,
  uniformFont = false,
  onAudio,
}: {
  label: string;
  required?: boolean;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  propertyId: string;
  maxLength?: number;
  multiline?: boolean;
  /** Microfone de ditado dentro do campo (padrão: sim). A "Nova situação" não usa (board de 08/11/2026). */
  dictation?: boolean;
  /** Mesma fonte do texto da descrição também no campo de uma linha (board de 08/11/2026). */
  uniformFont?: boolean;
  /** Com isto o microfone NÃO transcreve: o áudio gravado vai inteiro para quem chamou (Descrição, 13/11/2026). */
  onAudio?: (audio: RecordedAudio) => void;
}) {
  const transcribeFn = useServerFn(transcribeRecordAudio);
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);

  async function onRecorded(audio: RecordedAudio) {
    setRecording(false);
    if (onAudio) {
      onAudio(audio);
      return;
    }
    setBusy(true);
    try {
      const base64 = await blobToBase64(audio.blob);
      const { text } = await transcribeFn({
        data: { propertyId, audioBase64: base64, mimeType: audio.mime },
      });
      const clean = (text ?? "").trim();
      if (!clean) {
        toast.error("Não entendi o áudio. Tente de novo ou digite.");
        return;
      }
      const merged = value.trim() ? `${value.trim()} ${clean}` : clean;
      onChange(maxLength ? merged.slice(0, maxLength) : merged);
    } catch {
      toast.error("Não consegui transcrever agora. Pode digitar.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="mb-1.5 flex items-center gap-1.5">
        <span className="ds-eyebrow text-muted-foreground">
          {label}
          {required && (
            <span className="ml-0.5 text-destructive" aria-label="obrigatório">
              *
            </span>
          )}
        </span>
        {maxLength && (
          <span className="ds-eyebrow tabular-nums text-muted-foreground">
            {value.length}/{maxLength}
          </span>
        )}
      </div>

      <div
        className={`flex items-start gap-2 rounded-[0.3rem] border bg-background/60 px-2.5 py-2 ${
          recording ? "border-brand-magenta/60" : "border-border/60"
        }`}
      >
        {multiline ? (
          <textarea
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            rows={3}
            className="min-w-0 flex-1 resize-none bg-transparent text-[12px] leading-relaxed outline-none placeholder:text-muted-foreground/70"
          />
        ) : (
          <input
            value={value}
            maxLength={maxLength}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            className={`min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground/70 ${
              uniformFont
                ? "text-[12px] leading-relaxed"
                : "text-[12.5px] font-semibold placeholder:font-normal"
            }`}
          />
        )}
        {dictation && (
        <button
          type="button"
          onClick={() => setRecording(true)}
          disabled={recording || busy}
          aria-label={`Ditar ${label.toLowerCase()}`}
          title={`Ditar ${label.toLowerCase()}`}
          className="grid size-[26px] shrink-0 place-items-center rounded-full bg-foreground/[0.07] text-muted-foreground transition-colors hover:bg-foreground/[0.12] hover:text-foreground disabled:opacity-50"
        >
          {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Mic className="size-3.5" />}
        </button>
        )}
      </div>

      {recording && (
        <div className="mt-1.5">
          <AudioRecorderButton
            autoStart
            compact
            maxSeconds={90}
            onRecorded={onRecorded}
            onCancel={() => setRecording(false)}
          />
        </div>
      )}
    </div>
  );
}

function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function RecordSituationSheet({
  open,
  onOpenChange,
  propertyId,
  propertyLabel,
  target,
  cardMode,
  category,
  initial,
  initialTitle,
  initialExtra,
  initialDescription,
  transcribeInitialAudio,
  onSaved,
  owner,
  contextLine,
  extraProperties,
  propertyPhotoUrl,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  propertyId: string;
  propertyLabel: string;
  target: SituationTarget;
  /** Vazio quando o registro nasce no "+" da página Registros (sem coluna). */
  cardMode: CardMode | null;
  category: RecordCategory;
  /** Proprietário do imóvel (cabeçalho do "+ Registro"): só o nome do proprietário. */
  owner?: { name: string | null; phone: string | null; country: string | null } | null;
  /** Linha extra do cabeçalho — a reserva, quando o registro é ligado a uma. */
  contextLine?: string | null;
  /** Demais imóveis marcados no "+ Registro": uma situação para cada (13/11/2026). */
  extraProperties?: Array<{
    id: string;
    name: string;
    photoUrl?: string | null;
    owner: { name: string | null; phone: string | null; country: string | null };
  }>;
  /** Capa do imóvel principal, no cabeçalho com foto. */
  propertyPhotoUrl?: string | null;
  /** Primeira mídia, capturada antes da folha abrir. */
  initial: DraftItem | null;
  /** Texto já digitado no campo "Descrever situação" — vira o título. */
  initialTitle?: string;
  /** Demais arquivos escolhidos junto com o primeiro (seleção múltipla). */
  initialExtra?: DraftItem[];
  /** Texto digitado no campo do modal "Registros da reserva" — vai INTEIRO para a Descrição (08/11/2026). */
  initialDescription?: string;
  /** O áudio inicial veio do microfone do modal: transcrever e pôr o texto na Descrição (o áudio fica salvo). */
  transcribeInitialAudio?: boolean;
  onSaved: () => void;
}) {
  const createFn = useServerFn(createRecordSituation);
  const appendFn = useServerFn(appendSituationMedia);
  const meta = CATEGORY_BY_KEY.get(category);
  const requiresTitle = !!meta?.createsTask;

  const [items, setItems] = useState<DraftItem[]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);
  const savingLockRef = useRef(false);
  // REPETIR (13/11/2026): só Manutenção e Limpeza, no "+" da página Registros (sem reserva).
  const canRepeat =
    (category === "maintenance" || category === "cleaning") &&
    cardMode === null &&
    !target.reservationId &&
    !target.logId;
  const [view, setView] = useRestorableState<"form" | "repeat">("RecordSituationSheet:RecordSituationSheet:view", "form", { perInstance: true });
  type RepeatCfg = { unit: RecurrenceUnit; interval: number; start: string; startTouched: boolean; checklist: boolean };
  /* AGENDA (mockups p/q, 13/11/2026): sem série (`repeat` nulo) a situação é UMA vez só —
     "Próximo checkout" (padrão, presa ao card do próximo checkout do imóvel) ou "Personalizar…" = uma data
     específica. Com série (semana/mês/3 meses) vale o `repeat`. */
  const [repeat, setRepeat] = useState<RepeatCfg | null>(null);
  // "Começa em": calendário padrão do sistema (janela "Ir para", 18/11/2026), não o seletor nativo.
  const [startCal, setStartCal] = useRestorableState("RecordSituationSheet:RecordSituationSheet:startCal", false, { perInstance: true });
  const [agendaMode, setAgendaMode] = useState<"next" | "date">("next");
  const [specificDate, setSpecificDate] = useState<string>(() => todayStr());
  const [dateChecklist, setDateChecklist] = useState(category === "cleaning");
  // "Próximo checkout": Limpeza nasce com a chave ligada, o resto (Manutenção) desligada.
  const [nextChecklist, setNextChecklist] = useState(category === "cleaning");
  const serieKeyRef = useRef<string | null>(null);
  const gruposRef = useRef<Map<string, string>>(new Map());
  const multi = (extraProperties?.length ?? 0) > 0;
  const nProps = 1 + (extraProperties?.length ?? 0);
  const allOwners = Array.from(
    new Set(
      [owner?.name, ...(extraProperties ?? []).map((e) => e.owner.name)].filter((n): n is string => !!n),
    ),
  );
  const ownersText = allOwners.length <= 2 ? allOwners.join(", ") : `${allOwners.slice(0, 2).join(", ")} +${allOwners.length - 2}`;
  const todayIso = todayStr;
  const defaultStart = (unit: RecurrenceUnit, interval: number) =>
    advance(todayIso(), unit, interval, Number(todayIso().slice(8, 10)));
  const FREQS: Array<{ label: string; unit: RecurrenceUnit; interval: number }> = [
    { label: "Toda semana", unit: "week", interval: 1 },
    { label: "Todo mês", unit: "month", interval: 1 },
    { label: "A cada 3 meses", unit: "month", interval: 3 },
  ];
  function pickFreq(unit: RecurrenceUnit, interval: number) {
    setRepeat((r) => ({
      unit,
      interval,
      // Limpeza (Auditoria) já nasce com a chavinha ligada; Manutenção, desligada (pedido de 13/11/2026).
      checklist: r?.checklist ?? category === "cleaning",
      startTouched: r?.startTouched ?? false,
      start: r?.startTouched ? r.start : defaultStart(unit, interval),
    }));
  }
  /** Quantos arquivos já foram resolvidos e quanto do atual já subiu.
   *
   *  O `pct` existe por causa do relato de 11/09: "o botão ficou carregando
   *  sem ser liberado". Um vídeo de 40 MB em rede móvel demora minutos, e sem
   *  número na tela "está indo" e "travou" são a mesma coisa — a pessoa troca
   *  de aplicativo e aí trava de verdade. */
  const [progresso, setProgresso] = useState<{ feitos: number; total: number; pct: number } | null>(
    null,
  );
  /** Erro do último envio, MOSTRADO NA FOLHA. Um toast some em quatro
   *  segundos e não deixa rastro nenhum — foi por isso que ninguém soube
   *  dizer o que tinha acontecido. */
  const [erro, setErro] = useState<string | null>(null);
  /** Permite cortar um envio pendurado sem recarregar a página. */
  const cancelarRef = useRef<AbortController | null>(null);
  /** A situação já criada nesta folha. Guardada para que "tentar de novo" NÃO
   *  abra uma segunda situação com as mesmas provas. */
  const grupoRef = useRef<string | null>(null);
  /** Pendência aberta junto com a situação (sai no "Desfazer"). */
  const tarefaRef = useRef<string | null>(null);
  const undoSituationFn = useServerFn(undoRecordSituation);
  const qcSheet = useQueryClient();

  /**
   * "DESFAZER" (17/09/2026): a situação inteira sai — mídias, arquivos e a
   * pendência que ela abriu.
   */
  function avisarComDesfazer(mensagem: string) {
    const groupId = grupoRef.current;
    const taskId = tarefaRef.current;
    if (!groupId) {
      toast.success(mensagem);
      return;
    }
    notifyAction(mensagem, () => {
      void undoSituationFn({ data: { groupId, taskId } })
        .then(() => {
          for (const k of ["account-records", "reservation-records", "dash-tasks"]) {
            void qcSheet.invalidateQueries({ queryKey: [k] });
          }
        })
        .catch((e) => toast.error(e instanceof Error ? e.message : "Não foi possível desfazer."));
    });
  }

  /**
   * RASCUNHO GUARDADO NO APARELHO (11/09/2026).
   *
   * Em 11/09 o app reiniciou sozinho com esta folha aberta e um vídeo de
   * auditoria dentro — e levou o vídeo e o texto junto. A prestadora refilmou
   * tudo. A partir daqui, cada mudança cai no IndexedDB COM os arquivos, e ao
   * reabrir a folha oferecemos retomar.
   *
   * Oferecer, e não restaurar sozinho: quem descartou de propósito não quer a
   * pia de meia hora atrás voltando por conta própria.
   */
  const chave = chaveRascunho(propertyId, target);
  const [rascunho, setRascunho] = useState<RascunhoSituacao | null>(null);

  const photoRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);

  // Cada abertura começa uma situação NOVA — é o "e assim por diante" do
  // pedido: registrou uma, a próxima captura abre uma folha limpa.
  useEffect(() => {
    if (!open) return;
    setItems(initial ? [initial, ...(initialExtra ?? [])] : []);
    // Rotina repetitiva (ex.: limpeza): o título já vem preenchido com a
    // categoria; a pessoa pode trocar se quiser.
    // Mockup da folha (13/11/2026, decisão do titular): o título começa vazio.
    setTitle(initialTitle?.trim() ? initialTitle : "");
    setDescription(initialDescription?.trim() ?? "");
    setErro(null);
    setRascunho(null);
    grupoRef.current = null;
    serieKeyRef.current = null;
    let vivo = true;
    void lerRascunho(chave).then((r) => {
      if (vivo && r) setRascunho(r);
    });
    return () => {
      vivo = false;
    };
  }, [open, initial, initialTitle, initialDescription, chave]);

  /* MICROFONE DO MODAL (08/11/2026): gravou UMA vez ⇒ o áudio fica salvo como mídia da situação E a transcrição
     cai na Descrição (somando ao que já houver, nunca substituindo). */
  const transcribeSheetFn = useServerFn(transcribeRecordAudio);
  const [transcribing, setTranscribing] = useState(false);
  useEffect(() => {
    if (!open || !transcribeInitialAudio || !initial || initial.kind !== "audio") return;
    let vivo = true;
    setTranscribing(true);
    void (async () => {
      try {
        const base64 = await blobToBase64(initial.blob);
        const { text } = await transcribeSheetFn({
          data: { propertyId, audioBase64: base64, mimeType: initial.mime },
        });
        const clean = (text ?? "").trim();
        if (!vivo) return;
        if (!clean) {
          toast.error("Não entendi o áudio para transcrever — ele continua salvo. Escreva a descrição.");
          return;
        }
        setDescription((prev) => (prev.trim() ? `${prev.trim()} ${clean}` : clean));
      } catch {
        if (vivo) toast.error("Não consegui transcrever agora — o áudio continua salvo. Escreva a descrição.");
      } finally {
        if (vivo) setTranscribing(false);
      }
    })();
    return () => {
      vivo = false;
    };
  }, [open, initial, transcribeInitialAudio, propertyId]);

  /* Grava o rascunho a cada respiro. O atraso evita escrever a cada tecla
     digitada no título — e o que realmente precisa sobreviver (os arquivos)
     muda poucas vezes. */
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => {
      void gravarRascunho(chave, {
        criadoEm: Date.now(),
        propertyId,
        logId: target.logId,
        reservationId: target.reservationId,
        cardMode: cardMode ?? "",
        category,
        title,
        description,
        midias: items.map((i) => ({
          key: i.key,
          blob: i.blob,
          kind: i.kind,
          mime: i.mime,
          name: i.name,
          durationMs: i.durationMs,
        })),
      });
    }, 900);
    return () => clearTimeout(t);
  }, [open, chave, propertyId, target, cardMode, category, title, description, items]);

  function retomarRascunho() {
    if (!rascunho) return;
    setTitle(rascunho.title);
    setDescription(rascunho.description);
    setItems(
      rascunho.midias.map((m) => ({
        key: m.key,
        blob: m.blob,
        kind: m.kind,
        mime: m.mime,
        name: m.name,
        durationMs: m.durationMs,
        previewUrl: m.kind === "photo" || m.kind === "video" ? URL.createObjectURL(m.blob) : null,
      })),
    );
    setRascunho(null);
  }

  function descartarRascunho() {
    setRascunho(null);
    void apagarRascunho(chave);
  }

  // Os previews são object URLs; soltar ao desmontar evita segurar o vídeo
  // inteiro na memória do celular. O revoke só pode acontecer no unmount —
  // se dependesse de `items`, adicionar a 2ª foto invalidaria a 1ª miniatura.
  // (correção do Lovable, commit 9301f2d — o efeito com `[items]` rodava a
  // limpeza a cada item novo e a foto anterior virava quadrado vazio.)
  const itemsRef = useRef(items);
  itemsRef.current = items;
  useEffect(() => {
    return () => {
      for (const it of itemsRef.current) if (it.previewUrl) URL.revokeObjectURL(it.previewUrl);
    };
  }, []);

  /* ENVIO ANTECIPADO (28/09/2026): cada arquivo começa a subir no instante
     em que entra na folha — em QUALIDADE ORIGINAL (auditoria), sem compressão.
     Enquanto a pessoa escreve o título, o vídeo já está indo. "Registrar" só
     espera o que ainda faltar. */
  type Envio = { path: string; ctrl: AbortController; promise: Promise<Awaited<ReturnType<typeof enviarMidia>>> };
  const enviosRef = useRef(new Map<string, Envio>());
  const [pctPorItem, setPctPorItem] = useState<Record<string, number>>({});
  const folderEnvio = target.logId ?? target.reservationId ?? propertyId;

  /* 15/10/2026: NADA sobe enquanto a folha está aberta — o envio antecipado
     disputava o 4G com o registro (1 KB) e travava "Registrar". Agora o
     registro nasce primeiro; depois cada arquivo é otimizado (foto e VÍDEO,
     ver video-compress.ts) e sobe UM POR VEZ em segundo plano. */
  function iniciarEnvio(it: DraftItem): Envio & { final: Promise<{ blob: Blob; mime: string }> } {
    const ctrl = new AbortController();
    const box: Envio & { final: Promise<{ blob: Blob; mime: string }> } = {
      path: `${propertyId}/${folderEnvio}/${crypto.randomUUID()}.${extFor(it.kind, it.mime)}`,
      ctrl,
      promise: null as unknown as Envio["promise"],
      final: null as unknown as Promise<{ blob: Blob; mime: string }>,
    };
    box.final =
      it.kind === "photo"
        ? comprimirImagem(it.blob, it.mime).then((blob) => ({ blob, mime: it.mime }))
        : it.kind === "video"
          ? comprimirVideo(it.blob, { signal: ctrl.signal })
          : Promise.resolve({ blob: it.blob, mime: it.mime });
    box.promise = box.final.then(({ blob, mime }) => {
      if (it.kind === "video" && mime === "video/mp4" && !box.path.endsWith(".mp4")) {
        box.path = box.path.replace(/\.[^./]+$/, ".mp4");
      }
      return enviarMidia({
        bucket: "reservation-records",
        path: box.path,
        blob,
        contentType: mime || "application/octet-stream",
        signal: ctrl.signal,
        onProgress: (pct) => progressoGlobal.set(box.path, pct),
      });
    });
    return box;
  }

  useEffect(() => {
    const envios = enviosRef.current;
    return () => {
      for (const e of envios.values()) e.ctrl.abort();
    };
  }, []);

  // Fechou sem registrar: corta o que estava subindo.
  useEffect(() => {
    if (open) return;
    for (const e of enviosRef.current.values()) e.ctrl.abort();
    enviosRef.current.clear();
    setPctPorItem({});
  }, [open]);

  function addItem(item: DraftItem) {
    setItems((prev) => {
      if (prev.length >= SITUATION_MEDIA_MAX) {
        toast.error(`Máximo de ${SITUATION_MEDIA_MAX} arquivos por situação.`);
        return prev;
      }
      return [...prev, item];
    });
  }

  function onPicked(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (!files.length) return;
    setItems((prev) => {
      const livres = SITUATION_MEDIA_MAX - prev.length;
      if (files.length > livres) {
        toast.error(`Máximo de ${SITUATION_MEDIA_MAX} arquivos por situação.`);
      }
      // O mesmo arquivo escolhido duas vezes não sobe em dobro.
      const assinatura = (b: Blob, n: string | null) => `${n ?? ""}|${b.size}|${b.type}`;
      const ja = new Set(prev.map((i) => assinatura(i.blob, i.name)));
      const unicos = files.filter((f) => {
        const k = assinatura(f, f.name);
        if (ja.has(k)) return false;
        ja.add(k);
        return true;
      });
      if (unicos.length < files.length) toast.info("Esse arquivo já está nesta situação.");
      const novos = unicos
        .slice(0, Math.max(0, livres))
        .map((f) => draftItemFrom(f, { name: f.name, mime: f.type }));
      return [...prev, ...novos];
    });
  }

  function removeItem(key: string) {
    enviosRef.current.get(key)?.ctrl.abort();
    enviosRef.current.delete(key);
    setItems((prev) => {
      const gone = prev.find((i) => i.key === key);
      if (gone?.previewUrl) URL.revokeObjectURL(gone.previewUrl);
      return prev.filter((i) => i.key !== key);
    });
  }

  // Título sempre obrigatório (25/09/2026). O botão fica ativo para que, ao
  // tocar sem título, a pessoa receba a explicação clara em vez de nada.
  // Mockup da folha (13/11/2026, decisão do titular): "Registrar" fica apagado até Título e Descrição
  // (os dois obrigatórios) estarem preenchidos.
  const canSave = !saving && !!title.trim() && !!description.trim();
  const faltaTexto =
    !title.trim() && !description.trim()
      ? "Falta título e descrição para registrar"
      : !title.trim()
        ? "Falta o título para registrar"
        : !description.trim()
          ? "Falta a descrição para registrar"
          : null;
  const pctGeral = items.length
    ? Math.round(items.reduce((s, it) => s + (pctPorItem[it.key] ?? 0), 0) / items.length)
    : 0;

  function cancelarEnvio() {
    cancelarRef.current?.abort();
  }

  async function enviarEmSegundoPlano(lote: DraftItem[], groupId: string, rotulo: string) {
    const id = `bg-${groupId}`;
    const total = lote.length;
    const pos = { position: "top-center" as const };
    let feitos = 0;
    let atual: string | null = null;
    let ultimo = "";
    const atualizar = () => {
      const pctAtual = atual ? (progressoGlobal.get(atual) ?? 0) : 0;
      const media = Math.round(((feitos + pctAtual / 100) / total) * 100);
      const txt = `Enviando ${Math.min(feitos + 1, total)} de ${total} · ${media}%`;
      if (txt === ultimo) return;
      ultimo = txt;
      toast.loading(txt, { id, description: rotulo, ...pos });
    };
    envios2oPlano += 1;
    atualizar();
    const tick = setInterval(atualizar, 700);
    let ok = 0;
    const falhas: string[] = [];
    for (const it of lote) {
      const envio = iniciarEnvio(it);
      try {
        const r = await envio.promise;
        atual = envio.path;
        if (!r.ok) {
          falhas.push(it.name || it.kind);
          track({
            type: "record_media_failed",
            label: "Falha ao enviar mídia de situação",
            category: "ERROR",
            severity: "error",
            metadata: { kind: it.kind, mime: it.mime || null, sizeBytes: it.blob.size, motivo: r.motivo, propertyId, groupId },
          });
          continue;
        }
        const fin = await envio.final;
        await chamarServidor(() =>
          appendFn({
            data: {
              groupId,
              propertyId,
              path: envio.path,
              kind: it.kind,
              mime: fin.mime || "application/octet-stream",
              sizeBytes: fin.blob.size,
              durationMs: it.durationMs,
            },
          }),
        );
        ok += 1;
      } catch {
        falhas.push(it.name || it.kind);
      } finally {
        progressoGlobal.delete(envio.path);
        atual = null;
        feitos += 1;
        if (it.previewUrl) URL.revokeObjectURL(it.previewUrl);
      }
    }
    clearInterval(tick);
    envios2oPlano -= 1;
    if (falhas.length) {
      toast.error(`${ok} de ${total} arquivo(s) enviados`, {
        id,
        description: `${rotulo} — não subiram: ${falhas.join(", ")}. Anexe de novo na situação.`,
        duration: 15000,
        ...pos,
      });
    } else {
      toast.success(`${total} arquivo(s) enviados`, { id, description: rotulo, duration: 5000, ...pos });
    }
    onSaved();
  }

  async function save() {
    // Trava síncrona: dois toques rápidos não criam dois registros.
    if (!canSave || savingLockRef.current) return;
    if (!title.trim()) {
      setErro("Falta o título. Escreva em poucas palavras o que aconteceu (ex.: \"Toalha manchada\") e toque em registrar de novo. Suas fotos e vídeos continuam aqui.");
      return;
    }
    // Descrição obrigatória (board de 08/11/2026).
    if (!description.trim() && !items.some((i) => i.kind === "audio")) {
      setErro(
        transcribing
          ? "Ainda estou transcrevendo o áudio para a descrição. Aguarde um instante e toque em registrar de novo."
          : "Falta a descrição. Conte onde, desde quando e o que precisa ser feito, e toque em registrar de novo. Nada do que você anexou foi perdido.",
      );
      return;
    }
    savingLockRef.current = true;
    setTimeout(() => { savingLockRef.current = false; }, 3000);
    setErro(null);
    setSaving(true);
    const ctrl = new AbortController();
    cancelarRef.current = ctrl;
    setProgresso(items.length ? { feitos: 0, total: items.length, pct: 0 } : null);

    /* SALVAR PRIMEIRO, SUBIR DEPOIS — UMA MÍDIA POR VEZ (11/09/2026).
     *
     * O que havia aqui: um laço que subia TODOS os arquivos e, só no fim,
     * gravava a situação. Um vídeo de auditoria tem 30-55 MB; a faxineira está
     * no imóvel, em rede móvel, e sai do navegador para gravar cada um. Quando
     * o celular mata a aba durante o envio — e mata —, TUDO se perde.
     *
     * Agora a situação nasce primeiro, com o texto, e cada arquivo se junta a
     * ela na hora em que sobe.
     *
     * E A SEGUNDA METADE DA CORREÇÃO (11/09, depois do relato "o botão ficou
     * carregando sem liberar"): antes de qualquer coisa, GARANTIR A SESSÃO. O
     * envio saía com o token ainda não restaurado e a política do bucket, que
     * exige `auth.uid()`, negava em silêncio — zero arquivos no armazenamento
     * o dia inteiro. Ver `media-upload.ts` e `_authenticated/route.tsx`.
     */
    try {
      /* FILA NO APARELHO (18/10/2026): registrar só GRAVA aqui (texto +
         arquivos) e fecha. A fila envia em segundo plano, retoma sozinha e
         nunca duplica — ver `situation-outbox.ts`. */
      const groupId = grupoRef.current ?? crypto.randomUUID();
      grupoRef.current = groupId;
      const alvos = [
        { id: propertyId, groupId, primary: true },
        ...(extraProperties ?? []).map((e) => {
          const g = gruposRef.current.get(e.id) ?? crypto.randomUUID();
          gruposRef.current.set(e.id, g);
          return { id: e.id, groupId: g, primary: false };
        }),
      ];
      // A série do "Repetir" vai DENTRO do trabalho guardado no aparelho (só no principal) e é enviada
      // pela fila, com retentativa e chave própria: nenhuma oscilação de internet trava ou perde o registro.
      if (repeat && canRepeat && !serieKeyRef.current) serieKeyRef.current = crypto.randomUUID();
      const serie =
        repeat && canRepeat && serieKeyRef.current
          ? {
              seriesKey: serieKeyRef.current,
              propertyIds: alvos.map((a) => a.id),
              category: (category === "cleaning" ? "cleaning" : "maintenance") as "cleaning" | "maintenance",
              title: title.trim(),
              description: description.trim() || null,
              frequency: { unit: repeat.unit, interval: repeat.interval },
              startDate: repeat.start,
              endsOn: null,
              inCleaningChecklist: repeat.checklist,
            }
          : null;
      let gravou = true;
      for (const a of alvos) {
        const ok = await enfileirarSituacao({
          groupId: a.groupId,
          criadoEm: Date.now(),
          propertyId: a.id,
          logId: target.logId,
          reservationId: target.reservationId,
          cardMode: cardMode ?? null,
          category,
          title: title.trim() || null,
          description: description.trim() || null,
          // Sem série, a situação nasce presa ao próximo checkout ou à data escolhida.
          agenda:
            canRepeat && !repeat
              ? agendaMode === "date"
                ? { mode: "date" as const, date: specificDate, checklist: dateChecklist }
                : { mode: "next_checkout" as const, checklist: nextChecklist }
              : undefined,
          criada: false,
          serie: a.primary ? serie : null,
          midias: items.map((it) => ({
            key: a.primary ? it.key : crypto.randomUUID(),
            blob: it.blob,
            kind: it.kind,
            mime: it.mime,
            name: it.name,
            durationMs: it.durationMs,
          })),
        });
        if (!ok) gravou = false;
      }
      // `enfileirarSituacao` nunca devolve falso: sem armazenamento no aparelho, o trabalho fica em
      // memória e a fila continua enviando. Só avisamos para a pessoa não fechar o app.
      if (!gravou || guardadoSoNaMemoria()) {
        toast.warning("Guardado só nesta tela — não feche o app até terminar o envio", { position: "top-center" });
      }
      if (items.length > 0) {
        toast.message(
          nProps > 1 ? `${nProps} situações guardadas — enviando em segundo plano` : "Situação guardada — enviando em segundo plano",
          { position: "top-center" },
        );
      }
      if (repeat && canRepeat) toast.success("Recorrência guardada — a fila cria sozinha", { position: "top-center" });
      for (const it of items) if (it.previewUrl) URL.revokeObjectURL(it.previewUrl);
      setItems([]);
      void apagarRascunho(chave);
      onSaved();
      onOpenChange(false);
    } catch (e) {
      const m = (e as Error)?.message ?? "";
      setErro(
        m === "PRAZO"
          ? "O servidor demorou demais para responder. Toque em “Tentar de novo” — nada foi perdido."
          : m === "CANCELADO"
            ? "Envio cancelado. O que você digitou continua aqui."
            : m || "Não consegui guardar o registro neste aparelho. Toque em “Tentar de novo” — o que você digitou continua aqui.",
      );
    } finally {
      cancelarRef.current = null;
      setProgresso(null);
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !saving && onOpenChange(v)}>
      <DialogContent
        className={cn("flex w-[calc(100vw-2rem)] flex-col gap-0 overflow-hidden p-0 sm:w-full sm:max-w-sm", view === "repeat" && "max-h-[min(98dvh,calc(100dvh_-_var(--kb-inset,0px)_-_1rem))]")}
        cover
        aria-describedby={undefined}
        onBack={view === "repeat" ? () => setView("form") : undefined}
      >
        {/* CABEÇALHO COM A CAPA DO IMÓVEL (mockups de recorrência, 13/11/2026): mesma capa borrada de
            "Pendências do imóvel"; eyebrow + título + proprietário sobre a foto. */}
        <div className="relative h-[140px] shrink-0 overflow-hidden bg-secondary/60">
          <div className="absolute inset-0 origin-center scale-[1.04] [filter:blur(1.5px)_brightness(.9)]">
            <CoverImage urls={[propertyPhotoUrl, ...(extraProperties ?? []).map((e) => e.photoUrl)]} empty={false} />
          </div>
          <div className="absolute inset-0 bg-gradient-to-b from-black/10 via-black/60 to-[var(--panel)]" />
          <div className="absolute inset-x-4 bottom-2.5 min-w-0 pr-12 text-left">
            <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/80">
              {view === "repeat" ? "Repetir" : "Nova situação"}
              {view === "form" && meta ? (
                <span className="ml-2 inline-flex items-center gap-[5px] rounded-full bg-white/[0.14] px-2 py-0.5 align-[1px] text-[10.5px] font-semibold normal-case tracking-normal text-white">
                  <span className={cn("size-1.5 rounded-full", meta.dot)} />
                  {meta.short}
                </span>
              ) : null}
            </div>
            <DialogTitle className="mt-1 block truncate text-sm font-bold leading-tight text-white">
              {view === "repeat" ? title.trim() || "Nova situação" : multi ? `${nProps} imóveis` : propertyLabel}
            </DialogTitle>
            {view === "repeat" ? (
              <span className="mt-0.5 block truncate text-[12px] text-white/90">
                {multi ? `${nProps} imóveis` : propertyLabel}
              </span>
            ) : multi ? (
              ownersText ? (
                <span className="mt-0.5 flex min-w-0 items-center gap-[5px] text-[12px] text-white">
                  <span className="min-w-0 truncate">{ownersText}</span>
                </span>
              ) : null
            ) : owner?.name ? (
              <OwnerLine
                name={owner.name}
                phone={owner.phone}
                country={owner.country}
                phonePosition="adjacent"
                className="mt-0.5 [&>span:first-child]:text-white"
              />
            ) : null}
            {contextLine && view === "form" && !multi ? (
              <span className="mt-0.5 block truncate text-[10.5px] text-white/75">{contextLine}</span>
            ) : null}
          </div>
        </div>

        {view === "form" ? (
        <div className="sg-elegant-scroll min-h-0 flex-auto space-y-3.5 overflow-y-auto px-4 py-3">
          {/* O QUE FICOU PARA TRÁS (11/09/2026). Aparece só quando existe algo
              guardado deste mesmo imóvel e reserva — na folha limpa do dia a
              dia esta faixa não existe. */}
          {rascunho && (
            <div className="rounded-[0.35rem] border border-brand-magenta/30 bg-brand-purple/[0.07] px-3 py-2.5">
              <div className="flex items-start gap-2">
                <RotateCcw className="mt-px size-3.5 shrink-0 text-brand-lilac" />
                <div className="min-w-0 flex-1">
                  <p className="text-[11.5px] font-bold leading-snug text-foreground">
                    Você tem um registro não enviado
                  </p>
                  <p className="mt-0.5 text-[10.5px] leading-snug text-muted-foreground">
                    {resumoRascunho(rascunho)} — ficou guardado neste aparelho. Nada foi perdido.
                  </p>
                </div>
              </div>
              <div className="mt-2 flex items-center gap-2">
                <button
                  type="button"
                  onClick={descartarRascunho}
                  className="px-1.5 py-1 text-[10.5px] font-semibold text-muted-foreground hover:text-foreground"
                >
                  Começar do zero
                </button>
                <span className="flex-1" />
                <button
                  type="button"
                  onClick={retomarRascunho}
                  className="rounded-[0.3rem] bg-gradient-to-br from-brand-purple to-brand-magenta px-3 py-1.5 text-[11px] font-bold text-white"
                >
                  Retomar
                </button>
              </div>
            </div>
          )}

          {/* Board de 08/11/2026: sem microfone nos campos (o áudio vem do microfone do modal e já chega
              transcrito), Título com a mesma fonte da Descrição, Descrição obrigatória. */}
          <DictationField
            label="Título"
            required
            value={title}
            onChange={setTitle}
            placeholder="Em poucas palavras, o que houve"
            propertyId={propertyId}
            maxLength={RECORD_TITLE_MAX}
            uniformFont
            dictation={false}
          />

          <DictationField
            label="Descrição"
            required
            value={description}
            onChange={setDescription}
            placeholder={transcribing ? "Transcrevendo o áudio…" : "Onde, desde quando, o que precisa ser feito"}
            propertyId={propertyId}
            multiline
            dictation={false}
          />

          {/* O áudio gravado, compacto, no lugar da antiga dica "Prefere falar?". */}
          {items
            .filter((i) => i.kind === "audio")
            .map((it) => (
              <div
                key={it.key}
                className="rounded-full border border-border/60 bg-secondary/30 py-1 pl-1 pr-3"
              >
                <AudioPill blob={it.blob} durationMs={it.durationMs} onDelete={() => removeItem(it.key)} />
              </div>
            ))}

          <div>
            <div className="mb-1.5 flex items-center gap-1.5">
              <span className="ds-eyebrow text-muted-foreground">Mídias</span>
              <span className="ds-eyebrow tabular-nums text-muted-foreground">
                {items.filter((i) => i.kind !== "audio").length}/{SITUATION_MEDIA_MAX}
              </span>
            </div>
            <div className={cn("flex-wrap gap-1.5", items.some((i) => i.kind !== "audio") ? "flex" : "hidden")}>
              {/* Áudio não entra no quadro de mídias: aparece como player logo abaixo da Descrição (08/11/2026). */}
              {items.filter((i) => i.kind !== "audio").map((it) => {
                const Icon = KIND_ICON[it.kind];
                return (
                  <span
                    key={it.key}
                    className="relative grid size-[62px] place-items-center overflow-hidden rounded-[0.25rem] bg-gradient-to-br from-secondary/70 to-secondary/30"
                  >
                    {/* PRÉVIA DE VERDADE no quadradinho (pedido explícito,
                        16/10/2026: "uma imagem nesse quadrado do arquivo que
                        subiu, para ele ter certeza de que subiu"): foto = a
                        própria imagem; vídeo = um quadro dele (`#t=0.1` +
                        `preload="metadata"`, sem tocar). O ícone fica por
                        baixo e só aparece se o aparelho não conseguir
                        desenhar o arquivo (ex.: formato sem suporte). */}
                    <Icon className="size-4 text-muted-foreground" />
                    {it.previewUrl && it.kind === "photo" && (
                      <img
                        src={it.previewUrl}
                        alt=""
                        className="absolute inset-0 size-full object-cover"
                        onError={(e) => { e.currentTarget.style.display = "none"; }}
                      />
                    )}
                    {it.previewUrl && it.kind === "video" && (
                      <>
                        <video
                          src={`${it.previewUrl}#t=0.1`}
                          preload="metadata"
                          muted
                          playsInline
                          aria-hidden
                          tabIndex={-1}
                          className="pointer-events-none absolute inset-0 size-full object-cover"
                          onError={(e) => { e.currentTarget.style.display = "none"; }}
                        />
                        <span className="pointer-events-none absolute bottom-1 left-1 grid size-[15px] place-items-center rounded-full bg-black/60 text-white">
                          <Video className="size-2.5" />
                        </span>
                      </>
                    )}
                    {/* Progresso do envio antecipado deste arquivo. */}
                    <span className="absolute inset-x-0 bottom-0 h-[3px] bg-black/40">
                      <span
                        className={`block h-full transition-[width] duration-300 ${
                          (pctPorItem[it.key] ?? 0) >= 100
                            ? "bg-success"
                            : "bg-gradient-to-r from-brand-purple to-brand-magenta"
                        }`}
                        style={{ width: `${pctPorItem[it.key] ?? 0}%` }}
                      />
                    </span>
                    <button
                      type="button"
                      onClick={() => removeItem(it.key)}
                      aria-label="Remover"
                      className="absolute right-1 top-1 grid size-[15px] place-items-center rounded-full bg-black/60 text-white"
                    >
                      <X className="size-2.5" />
                    </button>
                    {it.kind === "audio" && it.durationMs && (
                      <span className="absolute inset-x-0 bottom-0 bg-black/55 px-1 text-right text-[7.5px] font-bold tabular-nums text-white">
                        {Math.round(it.durationMs / 1000)}s
                      </span>
                    )}
                  </span>
                );
              })}

              {/* SÓ O "+", centrado (pedido explícito, 10/09/2026): a legenda
                  "mesma situação" dentro do quadrado confundia mais do que
                  explicava. O que ele faz continua dito no `title`. */}
              {items.length < SITUATION_MEDIA_MAX && items.some((i) => i.kind !== "audio") && (
                <button
                  type="button"
                  onClick={() => galleryRef.current?.click()}
                  className="grid size-[62px] place-items-center rounded-[0.25rem] border border-dashed border-brand-magenta/45 bg-brand-magenta/[0.07] text-brand-magenta transition-colors hover:bg-brand-magenta/[0.12]"
                  aria-label="Adicionar mais uma mídia a esta situação"
                  title="Adicionar mais uma mídia a esta situação"
                >
                  <Plus className="size-5" />
                </button>
              )}
            </div>

            {/* A bandeja do "+" — sem perguntar a categoria de novo: ela já é
                da situação. SEM ÁUDIO aqui (pedido explícito, 10/09/2026):
                "há a descrição para caso a pessoa queira explicar por áudio".
                Áudio na situação é DITADO — vira texto no campo, que qualquer
                um lê depois; anexo de voz obrigaria a operação a parar e
                escutar. */}
            {items.length < SITUATION_MEDIA_MAX && (
              <div className={cn("grid grid-cols-4 gap-1.5", items.some((i) => i.kind !== "audio") && "mt-1.5")}>
                <button
                  type="button"
                  onClick={() => photoRef.current?.click()}
                  className="inline-flex min-w-0 items-center justify-center gap-1.5 rounded-[0.3rem] border border-border/60 bg-secondary/30 px-1.5 py-2 text-[11px] font-medium text-foreground/80 hover:bg-secondary/50"
                >
                  <Camera className="size-3" /> Foto
                </button>
                <button
                  type="button"
                  onClick={() => videoRef.current?.click()}
                  className="inline-flex min-w-0 items-center justify-center gap-1.5 rounded-[0.3rem] border border-border/60 bg-secondary/30 px-1.5 py-2 text-[11px] font-medium text-foreground/80 hover:bg-secondary/50"
                >
                  <Video className="size-3" /> Vídeo
                </button>
                <button
                  type="button"
                  onClick={() => galleryRef.current?.click()}
                  className="inline-flex min-w-0 items-center justify-center gap-1.5 rounded-[0.3rem] border border-border/60 bg-secondary/30 px-1.5 py-2 text-[11px] font-medium text-foreground/80 hover:bg-secondary/50"
                >
                  <Images className="size-3" /> Galeria
                </button>
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex min-w-0 items-center justify-center gap-1.5 rounded-[0.3rem] border border-border/60 bg-secondary/30 px-1.5 py-2 text-[11px] font-medium text-foreground/80 hover:bg-secondary/50"
                >
                  <FileText className="size-3" /> Arquivo
                </button>
              </div>
            )}
          </div>

          {canRepeat && (
            <button
              type="button"
              onClick={() => setView("repeat")}
              className="flex w-full items-center gap-3 rounded-[0.35rem] border border-border/60 bg-background/60 px-3 py-3 text-left"
            >
              <Repeat className="size-[18px] shrink-0 text-brand-magenta" />
              <span className="text-[13px] font-bold text-foreground">Repetir</span>
              <span className="ml-auto min-w-0 truncate text-[12.5px] font-semibold text-brand-magenta">
                {repeat
                  ? describeFrequency(repeat.unit, repeat.interval, Number(repeat.start.slice(8, 10)))
                  : agendaMode === "date"
                    ? `Em ${fmtBR(specificDate)}`
                    : "Próximo checkout"}
              </span>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
            </button>
          )}

          {faltaTexto && !saving ? (
            <p className="-mt-1.5 text-[10.5px] leading-snug text-muted-foreground">{faltaTexto}</p>
          ) : null}
        </div>
        ) : (
        <div className="sg-elegant-scroll min-h-0 flex-auto space-y-3.5 overflow-y-auto px-4 py-3.5">
          <div>
            <div className="mb-2 ds-eyebrow text-muted-foreground">Frequência</div>
            <div className="overflow-hidden rounded-[10px] bg-[var(--panel-well)]">
              {/* "Próximo checkout" ocupa o lugar do antigo "Não repetir": uma vez, no card do próximo
                  checkout do imóvel. */}
              {(
                [
                  { key: "next", label: "Próximo checkout", sub: "Uma vez, no card do próximo checkout" },
                  ...FREQS.map((f) => ({ key: `${f.unit}-${f.interval}`, label: f.label, sub: null as string | null })),
                  { key: "date", label: "Personalizar…", sub: "Em uma data específica, uma única vez" },
                ] as Array<{ key: string; label: string; sub: string | null }>
              ).map((f, i) => {
                const on =
                  f.key === "next"
                    ? !repeat && agendaMode === "next"
                    : f.key === "date"
                      ? !repeat && agendaMode === "date"
                      : !!repeat && `${repeat.unit}-${repeat.interval}` === f.key;
                return (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => {
                      if (f.key === "next" || f.key === "date") {
                        setRepeat(null);
                        setAgendaMode(f.key);
                      } else {
                        const fr = FREQS.find((x) => `${x.unit}-${x.interval}` === f.key)!;
                        pickFreq(fr.unit, fr.interval);
                      }
                    }}
                    className={`flex min-h-0 w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-[12.5px] font-semibold text-foreground ${
                      i > 0 ? "border-t border-[var(--panel-div)]" : ""
                    } ${on ? "bg-accent/[0.10]" : ""}`}
                  >
                    <span className="min-w-0 flex-1">
                      <span className={`block ${on ? "font-bold" : ""}`}>{f.label}</span>
                      {f.sub && (f.key !== "date" || on) && <span className="block text-[10.5px] font-normal text-muted-foreground">{f.sub}</span>}
                    </span>
                    {on ? <Check className="size-4 text-accent" strokeWidth={2.6} /> : f.key === "date" ? <ChevronRight className="size-[15px] text-muted-foreground" /> : null}
                  </button>
                );
              })}
            </div>
          </div>

          {!repeat && agendaMode === "next" && (
            <div className="overflow-hidden rounded-[10px] bg-[var(--panel-well)]">
              <div className="flex items-center gap-2.5 px-3.5 py-2.5">
                <span className="flex-1 text-[12.5px] font-semibold text-foreground">Começa em</span>
                <span className="text-[12.5px] font-bold text-foreground">No checkout</span>
              </div>
              <div className="flex items-center gap-2.5 border-t border-[var(--panel-div)] px-3.5 py-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block text-[12.5px] font-semibold text-foreground">Entra no checklist de limpeza</span>
                  <span className="block text-[10.5px] leading-snug text-muted-foreground">
                    {nextChecklist
                      ? "Fica presa ao card do próximo checkout"
                      : "Vira pendência no dia do checkout, sem ligar a uma limpeza"}
                  </span>
                </span>
                <Switch checked={nextChecklist} onCheckedChange={setNextChecklist} />
              </div>
            </div>
          )}

          {!repeat && agendaMode === "date" && (
            <div className="overflow-hidden rounded-[10px] bg-[var(--panel-well)]">
              <div className="flex items-center gap-2.5 px-3.5 py-2.5">
                <span className="flex-1 text-[12.5px] font-semibold text-foreground">Data</span>
                <span className="text-[12.5px] font-bold tabular-nums text-foreground">{fmtBR(specificDate)}</span>
              </div>
              <div className="border-t border-[var(--panel-div)]">
                <CheckoutCalendar
                  value={specificDate}
                  min={todayIso()}
                  today={todayIso()}
                  propertyIds={[propertyId, ...(extraProperties ?? []).map((e) => e.id)]}
                  onChange={setSpecificDate}
                />
              </div>
              <div className="flex items-center gap-2.5 border-t border-[var(--panel-div)] px-3.5 py-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block text-[12.5px] font-semibold text-foreground">Entra no checklist de limpeza</span>
                  <span className="block text-[10.5px] leading-snug text-muted-foreground">
                    {dateChecklist
                      ? "Fica presa ao checkout mais próximo dessa data"
                      : "Vira pendência no dia, sem ligar a uma limpeza"}
                  </span>
                </span>
                <Switch checked={dateChecklist} onCheckedChange={setDateChecklist} />
              </div>
            </div>
          )}

          {repeat && (
            <div className="overflow-hidden rounded-[10px] bg-[var(--panel-well)]">
              <button
                type="button"
                onClick={() => setStartCal(true)}
                aria-label="Começa em"
                className="relative flex w-full cursor-pointer items-center gap-2.5 px-3.5 py-2.5 text-left"
              >
                <span className="flex-1 text-[12.5px] font-semibold text-foreground">Começa em</span>
                <span className="text-[12.5px] font-bold tabular-nums text-foreground">{fmtBR(repeat.start)}</span>
                <ChevronRight className="size-[15px] text-muted-foreground" />
              </button>
              <CalendarWindow
                open={startCal}
                onOpenChange={setStartCal}
                title="Escolher Data de Início"
                value={isoToLocalDate(repeat.start)}
                min={isoToLocalDate(todayIso())}
                onPick={(d) => setRepeat({ ...repeat, start: localDateToIso(d), startTouched: true })}
              />
              <div className="flex items-center gap-2.5 border-t border-[var(--panel-div)] px-3.5 py-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block text-[12.5px] font-semibold text-foreground">Entra no checklist de limpeza</span>
                  <span className="block text-[10.5px] leading-snug text-muted-foreground">
                    {repeat.checklist ? "Aparecerá no checklist do dia" : "Vira pendência no dia, sem ligar a uma limpeza"}
                  </span>
                </span>
                <Switch checked={repeat.checklist} onCheckedChange={(v) => setRepeat({ ...repeat, checklist: v })} />
              </div>
            </div>
          )}
        </div>
        )}

        <input
          ref={photoRef}
          type="file"
          aria-label="Anexar foto"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={onPicked}
        />
        <input
          ref={videoRef}
          type="file"
          aria-label="Anexar vídeo"
          accept="video/*"
          capture="environment"
          className="hidden"
          onChange={onPicked}
        />
        {/* Galeria: vários de uma vez, sem abrir a câmera. */}
        <input
          ref={galleryRef}
          type="file"
          aria-label="Selecionar da galeria"
          accept="image/*,video/*"
          multiple
          className="hidden"
          onChange={onPicked}
        />
        <input ref={fileRef} type="file" aria-label="Anexar arquivo" multiple className="hidden" onChange={onPicked} />


        {/* O ERRO MORA NA FOLHA, não num toast que some (11/09/2026): a
            pessoa precisa ler o que houve E ter o botão de tentar de novo
            embaixo, sem perder nada do que já digitou. */}
        {erro && (
          <p className="mx-4 mb-3 flex shrink-0 items-start gap-1.5 rounded-[0.3rem] border border-amber-500/30 bg-amber-500/[0.08] px-3 py-2 text-[11px] leading-snug text-amber-600 dark:text-amber-400">
            <AlertTriangle className="mt-px size-3.5 shrink-0" />
            <span>{erro}</span>
          </p>
        )}

        {/* Enquanto sobe, o pior inimigo é a pessoa trocar de aba: o sistema
            operacional mata o envio. A barra e a porcentagem existem para
            segurá-la aqui — foi a falta delas que fez o envio parecer travado. */}
        {progresso && (
          <div className="mx-4 mb-3 shrink-0 rounded-[0.3rem] bg-amber-500/[0.07] px-3 py-2">
            <div className="h-1 w-full overflow-hidden rounded-full bg-amber-500/20">
              <div
                className="h-full rounded-full bg-gradient-to-r from-brand-purple to-brand-magenta transition-[width] duration-300"
                style={{ width: `${Math.max(3, pctGeral)}%` }}
              />
            </div>
            <p className="mt-1.5 text-center text-[11px] leading-snug text-amber-600 dark:text-amber-400">
              Enviando… pode fechar esta janela, o envio continua. Mantenha o navegador aberto até terminar.
            </p>
          </div>
        )}

        {/* "Descartar" e "Registrar situação" juntos, à direita (board de 08/11/2026). */}
        {view === "repeat" ? (
          <div className="shrink-0 border-t border-foreground/[0.08] px-4 py-3">
            <button
              type="button"
              onClick={() => setView("form")}
              className="inline-flex h-10 w-full items-center justify-center rounded-[10px] bg-gradient-to-br from-brand-purple to-brand-magenta text-[13px] font-bold text-white"
            >
              Concluir
            </button>
          </div>
        ) : (
        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border/50 bg-secondary/20 px-4 py-2.5">
          {/* NUNCA PRENDER NINGUÉM (11/09/2026): antes este botão ficava
              desabilitado durante o envio e o diálogo não fechava, então um
              envio pendurado só saía recarregando a página — e aí perdia
              tudo. Agora ele CORTA o envio; o que já subiu fica guardado. */}
          <button
            type="button"
            onClick={saving ? cancelarEnvio : () => onOpenChange(false)}
            className="rounded-[0.3rem] px-2.5 py-2 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
          >
            {saving ? "Cancelar envio" : "Descartar"}
          </button>
          <button
            type="button"
            disabled={!canSave}
            onClick={save}
            className="inline-flex items-center gap-1.5 rounded-[0.3rem] bg-gradient-to-br from-brand-purple to-brand-magenta px-3.5 py-2 text-[12px] font-bold text-white disabled:opacity-40"
          >
            {saving && <Loader2 className="size-3.5 animate-spin" />}
            {progresso
              ? `Enviando ${Math.min(progresso.feitos + 1, progresso.total)} de ${progresso.total} · ${pctGeral}%`
              : erro
                ? "Tentar de novo"
                : nProps > 1
                  ? `Registrar ${nProps} situações`
                  : "Registrar situação"}
          </button>
        </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
