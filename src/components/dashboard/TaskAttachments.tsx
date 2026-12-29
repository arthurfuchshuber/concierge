import { useRef, useState } from "react";
import { Camera, Video, Paperclip, Mic, X, FileText, Loader2 } from "lucide-react";
import { comprimirImagem } from "@/lib/image-compress";
import { chamarServidor, enviarMidia } from "@/lib/media-upload";
import { AudioRecorderButton, type RecordedAudio } from "@/components/handoff/AudioRecorderButton";


/**
 * Anexos de PENDÊNCIA (pedido explícito, 07/09/2026) — os mesmos quatro
 * botões dos registros da reserva, reaproveitados na criação de uma
 * pendência e na comprovação da resolução.
 *
 * Diferença importante em relação aos registros de reserva: aqui os
 * arquivos ficam RETIDOS EM MEMÓRIA até a ação principal terminar. Na
 * criação, a pendência ainda não existe (não há id pra vincular); na
 * conclusão, o envio só faz sentido se a conclusão de fato for gravada.
 * Por isso o fluxo é: escolher arquivos → salvar/concluir → só então subir
 * os anexos (ver `uploadPendingAttachments`). Nada de arquivo órfão no
 * storage quando a pessoa desiste no meio.
 *
 * Também não há seletor de categoria aqui: a categoria de um anexo de
 * pendência é a da própria pendência — perguntar de novo seria fricção à
 * toa.
 */
export type PendingAttachment = {
  /** Chave local só pra renderizar/remover antes do upload. */
  key: string;
  blob: Blob;
  name: string;
  mime: string;
  durationMs?: number;
  kind: "photo" | "video" | "audio" | "file";
};

function inferKind(mime: string): PendingAttachment["kind"] {
  if (mime.startsWith("image/")) return "photo";
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("audio/")) return "audio";
  return "file";
}

function extFor(kind: string, mime: string): string {
  if (kind === "audio") {
    if (mime.includes("mp4")) return "m4a";
    if (mime.includes("mpeg")) return "mp3";
    return "webm";
  }
  const sub = mime.split("/")[1] ?? "bin";
  return sub.replace("jpeg", "jpg").split(";")[0];
}

function fmtSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Sobe os anexos retidos e grava cada um como registro da pendência. Chamar
 * DEPOIS que a pendência existe (criação) ou foi concluída (comprovação).
 * Falha de um arquivo não derruba os outros — nem a ação principal, que já
 * aconteceu.
 */
/** Forma do payload aceito por `attachTaskRecord` — declarada à mão porque
 * derivar do server fn não dá um tipo utilizável aqui. */
export type AttachTaskRecordInput = {
  propertyId: string;
  taskId: string;
  logId?: string;
  reservationId?: string;
  isResolution: boolean;
  path: string;
  kind: "photo" | "video" | "audio" | "file";
  mime: string;
  sizeBytes: number;
  durationMs: number | null;
  fileName: string | null;
  caption: string | null;
};

/** Anexos enviados ao mesmo tempo: paralelo, mas sem afogar o 4G (cada envio tem cão de guarda de silêncio). */
export const ANEXOS_EM_PARALELO = 3;
/** Prazo para gravar o anexo no servidor depois do arquivo subir. */
const PRAZO_ANEXAR_MS = 60_000;

/**
 * ENVIO DOS ANEXOS DE PENDÊNCIA EM REDE MÓVEL (08/12/2026, Fase 1 de performance).
 * Antes: fotos brutas (5-15 MB), `supabase.storage.upload` sem prazo (no Android a promessa podia ficar pendurada
 * para sempre) e um arquivo por vez. Agora:
 *  - foto é comprimida no aparelho (`comprimirImagem`: 1920px, 0,80); falhou, vai o original;
 *  - o arquivo sobe por `enviarMidia` (cão de guarda de silêncio de 45 s, até 3 tentativas, token renovado);
 *  - o vínculo no servidor (`attachFn`) tem prazo (`chamarServidor`, uma tentativa: é INSERT, não idempotente);
 *  - até `ANEXOS_EM_PARALELO` arquivos ao mesmo tempo; a falha de um não derruba os outros.
 * Nenhuma promessa fica pendurada: tudo termina em enviado ou falhou.
 */
export async function uploadPendingAttachments(
  attachFn: (args: { data: AttachTaskRecordInput }) => Promise<unknown>,
  files: PendingAttachment[],
  ctx: {
    propertyId: string;
    taskId: string;
    logId?: string;
    reservationId?: string;
    isResolution: boolean;
  },
): Promise<{ sent: number; failed: number; ids: string[] }> {
  let sent = 0;
  let failed = 0;
  // Ids dos registros criados — o "Desfazer" da conclusão usa para retirá-los.
  const ids: string[] = [];

  const enviarUm = async (f: PendingAttachment) => {
    let blob: Blob = f.blob;
    if (f.kind === "photo") {
      try {
        blob = await comprimirImagem(f.blob, f.mime);
      } catch {
        /* silent — compression failure falls back to raw blob */
        blob = f.blob;
      }
    }
    const path = `${ctx.propertyId}/task-${ctx.taskId}/${crypto.randomUUID()}.${extFor(f.kind, f.mime)}`;
    const up = await enviarMidia({ bucket: "reservation-records", path, blob, contentType: f.mime });
    if (!up.ok) throw new Error(up.mensagem);
    const res = await chamarServidor(
      () =>
        attachFn({
          data: {
            propertyId: ctx.propertyId,
            taskId: ctx.taskId,
            logId: ctx.logId,
            reservationId: ctx.reservationId,
            isResolution: ctx.isResolution,
            path,
            kind: f.kind,
            mime: f.mime,
            sizeBytes: blob.size,
            durationMs: f.durationMs ?? null,
            fileName: f.name,
            caption: null,
          },
        }),
      // Uma tentativa só: o vínculo é um INSERT simples; repetir depois de uma resposta perdida duplicaria o anexo.
      { prazoMs: PRAZO_ANEXAR_MS, tentativas: 1 },
    );
    return (res as { id?: string } | null)?.id;
  };

  const fila = [...files];
  const trabalhador = async () => {
    for (let f = fila.shift(); f; f = fila.shift()) {
      try {
        const id = await enviarUm(f);
        if (id) ids.push(id);
        sent++;
      } catch (e) {
        console.warn("[task-attachments] anexo não enviado", f.kind, e instanceof Error ? e.message : String(e));
        failed++;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(ANEXOS_EM_PARALELO, files.length) }, trabalhador));
  return { sent, failed, ids };
}

/** Aviso de anexo que não chegou: a ação principal já foi gravada, mas a pessoa precisa saber o que faltou. */
export function anexosNaoEnviados(failed: number, total: number): string {
  return failed >= total
    ? total === 1
      ? "O anexo não foi enviado. Abra a pendência e anexe de novo."
      : "Nenhum anexo foi enviado. Abra a pendência e anexe de novo."
    : `${failed} de ${total} anexos não foram enviados. Abra a pendência e anexe de novo.`;
}

/** Acrescenta um anexo à lista, preservando os que já estavam lá. */
function appendAttachment(
  files: PendingAttachment[],
  onChange: (next: PendingAttachment[]) => void,
  blob: Blob,
  name: string,
  mime: string,
  durationMs?: number,
) {
  onChange([...files, { key: crypto.randomUUID(), blob, name, mime, durationMs, kind: inferKind(mime) }]);
}

export function AttachmentPicker({
  files,
  onChange,
  disabled,
  showAudio = true,
}: {
  files: PendingAttachment[];
  onChange: (next: PendingAttachment[]) => void;
  disabled?: boolean;
  /** false quando o microfone é renderizado à parte (ver AudioAttachButton). */
  showAudio?: boolean;
}) {
  const photoRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [recording, setRecording] = useState(false);

  function add(blob: Blob, name: string, mime: string, durationMs?: number) {
    appendAttachment(files, onChange, blob, name, mime, durationMs);
  }

  function onPicked(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    add(f, f.name, f.type || "application/octet-stream");
  }

  async function onAudio(a: RecordedAudio) {
    setRecording(false);
    add(a.blob, `audio-${Date.now()}.${a.mime.includes("mp4") ? "m4a" : "webm"}`, a.mime, a.durationMs);
  }

  const btn =
    "inline-flex items-center gap-1.5 rounded-lg border border-border/60 bg-secondary/30 px-2.5 py-1.5 text-[11px] font-medium text-foreground/80 hover:bg-secondary/50 disabled:opacity-50";

  return (
    <div>
      <input ref={photoRef} type="file" aria-label="Tirar foto da pendência" accept="image/*" capture="environment" className="hidden" onChange={onPicked} />
      <input ref={videoRef} type="file" aria-label="Gravar vídeo da pendência" accept="video/*" capture="environment" className="hidden" onChange={onPicked} />
      <input ref={fileRef} type="file" aria-label="Anexar arquivo da pendência" className="hidden" onChange={onPicked} />

      {recording ? (
        <AudioRecorderButton autoStart maxSeconds={120} onRecorded={onAudio} onCancel={() => setRecording(false)} compact />
      ) : (
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" disabled={disabled} onClick={() => photoRef.current?.click()} className={btn}>
            <Camera className="size-3.5" /> Foto
          </button>
          <button type="button" disabled={disabled} onClick={() => videoRef.current?.click()} className={btn}>
            <Video className="size-3.5" /> Vídeo
          </button>
          <button type="button" disabled={disabled} onClick={() => fileRef.current?.click()} className={btn}>
            <Paperclip className="size-3.5" /> Arquivo
          </button>
          {showAudio && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => setRecording(true)}
              aria-label="Gravar áudio"
              title="Gravar áudio"
              className="grid size-8 place-items-center rounded-lg border border-border/60 bg-secondary/30 text-foreground/80 hover:bg-secondary/50 disabled:opacity-50"
            >
              <Mic className="size-3.5" />
            </button>
          )}
        </div>
      )}

      {files.length > 0 && (
        <div className="mt-2 flex flex-col gap-1.5">
          {files.map((f) => (
            <div key={f.key} className="flex items-center gap-2 rounded-lg border border-border/60 bg-card px-2 py-1.5">
              {f.kind === "photo" ? (
                <img
                  src={URL.createObjectURL(f.blob)}
                  alt=""
                  className="size-9 shrink-0 rounded-md border border-border/50 object-cover"
                />
              ) : (
                <span className="grid size-9 shrink-0 place-items-center rounded-md border border-border/50 bg-secondary/40 text-muted-foreground">
                  {f.kind === "video" ? (
                    <Video className="size-4" />
                  ) : f.kind === "audio" ? (
                    <Mic className="size-4" />
                  ) : (
                    <FileText className="size-4" />
                  )}
                </span>
              )}
              <div className="min-w-0 flex-1">
                <div className="truncate text-[11.5px] font-medium">{f.name}</div>
                <div className="text-[10px] text-muted-foreground">{fmtSize(f.blob.size)}</div>
              </div>
              <button
                type="button"
                onClick={() => onChange(files.filter((x) => x.key !== f.key))}
                aria-label="Remover anexo"
                className="grid size-6 shrink-0 place-items-center rounded text-muted-foreground hover:text-destructive"
              >
                <X className="size-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Indicador de envio dos anexos, usado enquanto a ação principal termina. */
export function AttachmentsSending({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <div className="inline-flex items-center gap-1 text-[10.5px] text-muted-foreground">
      <Loader2 className="size-3 animate-spin" /> enviando {count} {count === 1 ? "anexo" : "anexos"}…
    </div>
  );
}
