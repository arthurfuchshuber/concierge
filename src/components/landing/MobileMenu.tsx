import { Link } from "@tanstack/react-router";

const ITEMS = [
  { href: "#como", label: "Como funciona" },
  { href: "#recursos", label: "Recursos" },
  { href: "#planos", label: "Preços" },
  { href: "#faq", label: "Dúvidas" },
];

/** Painel do menu do celular (o mockup mostra só o botão; o painel usa o mesmo visual do cabeçalho). */
export function MobileMenu({ onClose }: { onClose: () => void }) {
  return (
    <nav className="mmenu" aria-label="Menu">
      {ITEMS.map((i) => (
        <a key={i.href} href={i.href} className="ml" onClick={onClose}>
          {i.label}
        </a>
      ))}
      <div style={{ display: "flex", gap: "10px", marginTop: "6px" }}>
        <Link to="/auth" search={{ next: "/admin" } as never} className="pill-out" onClick={onClose}>
          Entrar
        </Link>
        <a href="#contato" className="pill-in" onClick={onClose}>
          Agendar demonstração
        </a>
      </div>
    </nav>
  );
}
