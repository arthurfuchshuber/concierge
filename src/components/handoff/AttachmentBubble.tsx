import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { signChatAttachmentUrl } from "@/lib/chat-attachments.functions";
import { FileText, Download, Loader2 } from "lucide-react";

export type AttachmentInfo = {
  type: "image" | "audio" | "video" | "document";
  mime: string | null;
  durationMs: number | null;
  sizeBytes: number | null;
  name: string | null;
  /** For guest side we already receive a signed URL from the API. */
  url?: string | null;
  /** For staff side we get the storage path and sign it here. */
  path?: string | null;
  /** O que foi FALADO no áudio — a mesma transcrição que a IA lê. */
  transcript?: string | null;
};

function formatSize(bytes: number | null): string {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDuration(ms: number | null): string {
  if (!ms || ms < 1000) return "0:00";
  const total = Math.floor(ms / 1000);
  const mm = Math.floor(total / 60);
  const ss = total % 60;
  return `${mm}:${String(ss).padStart(2, "0")}`;
}

/**
 * Renders a chat attachment. If `url` is already provided, uses it directly.
 * Otherwise (staff view), signs the storage path via server function.
 */
export function AttachmentBubble({ attachment }: { attachment: AttachmentInfo }) {
  const signFn = useServerFn(signChatAttachmentUrl);
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(attachment.url ?? null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (attachment.url) {
      setResolvedUrl(attachment.url);
      return;
    }
    if (!attachment.path) return;
    setLoading(true);
    let objectUrl: string | null = null;
    signFn({ data: { path: attachment.path } })
      .then((res) => {
        if (cancelled) return;
        const bin = atob(res.base64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        objectUrl = URL.createObjectURL(new Blob([bytes], { type: res.mime }));
        setResolvedUrl(objectUrl);
      })
      .catch(() => { /* silent — attachment preview download may fail or be offline */ })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [attachment.path, attachment.url, signFn]);

  if (loading && !resolvedUrl) {
    return (
      <div className="inline-flex items-center gap-2 text-xs text-muted-foreground py-2">
        <Loader2 className="size-3 animate-spin" /> carregando anexo…
      </div>
    );
  }
  if (!resolvedUrl) {
    return <div className="text-xs text-muted-foreground italic">anexo indisponível</div>;
  }

  if (attachment.type === "image") {
    return (
      <a href={resolvedUrl} target="_blank" rel="noopener noreferrer" className="block">
        <img
          src={resolvedUrl}
          alt={attachment.name ?? "Imagem"}
          className="max-w-[260px] max-h-[300px] w-auto h-auto rounded-lg object-cover"
          loading="lazy"
        />
      </a>
    );
  }

  if (attachment.type === "video") {
    return (
      <video
        src={resolvedUrl}
        controls
        className="max-w-[260px] max-h-[320px] rounded-lg bg-black"
        preload="metadata"
      />
    );
  }

  if (attachment.type === "audio") {
    // Player nativo do navegador — funciona cross-browser (Chrome, Safari, Firefox)
    // e sempre expõe o botão de download como fallback quando o codec não é suportado
    // (ex.: webm/opus gravado no Chrome sendo aberto em iOS Safari).
    const mime = attachment.mime ?? undefined;
    // A linha "Baixar" saiu (pedido explícito, 10/09/2026): ela ocupava uma
    // altura inteira embaixo de cada áudio e o próprio player do navegador já
    // tem o menu com "fazer download" no "⋮".
    return (
      <div className="min-w-[220px]">
        <audio controls preload="metadata" className="h-10 w-full max-w-[280px]">
          <source src={resolvedUrl} type={mime} />
          {/* Fallback sem type quando o mime do banco veio vazio/desconhecido */}
          <source src={resolvedUrl} />
          Seu navegador não suporta reprodução deste áudio.
        </audio>
        {/* A TRANSCRIÇÃO FICA À VISTA (11/09/2026): é o mesmo texto que a IA
            passou a ler, então quem atende confere o que ela está "ouvindo" —
            e quem prefere ler a ouvir resolve sem dar play. */}
        {attachment.transcript && (
          <p className="mt-1 max-w-[280px] whitespace-pre-wrap break-words text-[11px] italic leading-relaxed opacity-75">
            “{attachment.transcript}”
          </p>
        )}
      </div>
    );
  }

  // document
  return (
    <a
      href={resolvedUrl}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-background/60 border border-border hover:bg-background transition-colors"
      download={attachment.name ?? undefined}
    >
      <FileText className="size-4 text-muted-foreground" />
      <div className="flex flex-col min-w-0">
        <span className="text-xs font-medium truncate max-w-[200px]">
          {attachment.name ?? "Documento"}
        </span>
        <span className="text-[10px] text-muted-foreground">
          {formatSize(attachment.sizeBytes)}
        </span>
      </div>
      <Download className="size-3.5 text-muted-foreground ml-1" />
    </a>
  );
}
