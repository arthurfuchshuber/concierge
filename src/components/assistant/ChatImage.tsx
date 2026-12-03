// Imagem gerada pelo Copiloto, dentro da mensagem (02/12/2026): miniatura, clique abre o visualizador padrão do sistema
// (MediaLightbox) e botão de download. Se o link expirou, mostra um aviso curto em vez do ícone quebrado.
import { useState } from "react";
import { Download } from "lucide-react";
import { MediaLightbox } from "@/components/dashboard/MediaLightbox";

export function ChatImage({ src, alt }: { src?: string; alt?: string }) {
  const [open, setOpen] = useState(false);
  const [broken, setBroken] = useState(false);
  if (!src) return null;
  if (broken)
    return (
      <span className="text-[12px] opacity-70">
        A imagem não está mais disponível (o link expira em 7 dias).
      </span>
    );
  const name = `${(alt || "imagem").replace(/[^\p{L}\p{N}]+/gu, "-").slice(0, 40) || "imagem"}.png`;
  return (
    <span className="my-2 inline-block max-w-full">
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="block overflow-hidden rounded-lg"
        aria-label="Abrir imagem"
      >
        <img
          src={src}
          alt={alt ?? ""}
          onError={() => setBroken(true)}
          className="max-h-[320px] w-full max-w-[360px] object-cover"
        />
      </button>
      <span className="mt-1 flex items-center gap-2">
        <a
          href={src}
          download={name}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-[12px] font-medium underline underline-offset-2"
        >
          <Download className="size-3.5" /> Baixar
        </a>
      </span>
      {open ? (
        <MediaLightbox
          media={[{ id: src, kind: "photo", url: src }]}
          title={alt || "Imagem gerada"}
          subtitle="Gerada pelo Copiloto"
          onClose={() => setOpen(false)}
        />
      ) : null}
    </span>
  );
}
