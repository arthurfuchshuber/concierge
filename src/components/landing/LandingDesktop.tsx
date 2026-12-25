import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import type { CSSProperties } from "react";

import LOGO from "@/assets/concierge-logo.png";
import { LeadFormFields } from "./LeadForm";
import heroClipRaw from "./hero-clip.html?raw";
import "./hero-clip.css";

const HERO_CLIP_HTML = heroClipRaw.split("__LOGO__").join(LOGO);

/**
 * Landing — visão computador.
 * Estrutura, textos, medidas e cores seguem o mockup aprovado do canvas
 * (Landing-computador); o estilo vem de `landing.css`.
 */
export function LandingDesktop() {
  // O clipe do hero só começa depois que a pessoa rola a página, ainda que pouco.
  const [clipPlay, setClipPlay] = useState(false);
  useEffect(() => {
    if (window.scrollY > 0) {
      setClipPlay(true);
      return;
    }
    const onScroll = () => {
      if (window.scrollY > 0) {
        setClipPlay(true);
        window.removeEventListener("scroll", onScroll);
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  return (
    <div className="lpx-d">
      <header className="hd">
        <div
          className="wrap"
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(3, 1fr)",
            alignItems: "center",
            gap: "16px",
            height: "72px",
          }}
        >
          <a href="#topo" className="brand" style={{ justifySelf: "start" }}>
            <img src={LOGO} alt="ConciergeIA" />
            <span>ConciergeIA</span>
          </a>
          <nav
            style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "36px" }}
          >
            <a href="#como" style={{ fontSize: "14px", whiteSpace: "nowrap", color: "#a9a39b" }}>
              Como funciona
            </a>
            <a
              href="#recursos"
              style={{ fontSize: "14px", whiteSpace: "nowrap", color: "#a9a39b" }}
            >
              Recursos
            </a>
            <a href="#planos" style={{ fontSize: "14px", whiteSpace: "nowrap", color: "#a9a39b" }}>
              Preços
            </a>
            <a href="#faq" style={{ fontSize: "14px", whiteSpace: "nowrap", color: "#a9a39b" }}>
              Dúvidas
            </a>
          </nav>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "flex-end",
              gap: "12px",
            }}
          >
            <Link to="/auth" search={{ next: "/admin" } as never} className="pill-out">
              Entrar
            </Link>
            <a href="#contato" className="pill-in">
              Agendar demonstração
            </a>
          </div>
        </div>
      </header>
      <section id="topo" style={{ position: "relative", paddingTop: "72px" }}>
        <div
          className="grid-bg"
          style={{
            height: "900px",
            backgroundSize: "64px 64px",
            WebkitMaskImage:
              "radial-gradient(ellipse 55% 60% at 50% 30%, #000 20%, transparent 75%)",
            maskImage: "radial-gradient(ellipse 55% 60% at 50% 30%, #000 20%, transparent 75%)",
          }}
        ></div>
        <div
          className="glow g1"
          style={{
            top: "-224px",
            left: "50%",
            marginLeft: "-620px",
            height: "560px",
            width: "760px",
          }}
        ></div>
        <div
          className="glow g2"
          style={{
            top: "-176px",
            left: "50%",
            marginLeft: "-80px",
            height: "520px",
            width: "700px",
          }}
        ></div>
        <div
          className="wrap"
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            textAlign: "center",
          }}
        >
          <h1
            className="d"
            style={{
              marginTop: "0",
              maxWidth: "1040px",
              fontSize: "62px",
              lineHeight: "1.06",
              fontWeight: "800",
              letterSpacing: "-0.035em",
              textWrap: "balance",
            }}
          >
            Sua hospedagem,
            <br />
            <span className="shim">rodando sozinha.</span>
          </h1>
          <div style={{ marginTop: "36px", display: "flex", gap: "16px" }}>
            <Link
              to="/auth"
              search={{ next: "/admin" } as never}
              className="cta"
              style={{ width: "220px" }}
            >
              Começar agora{" "}
              <svg
                aria-hidden="true"
                className=""
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M5 12h14"></path>
                <path d="m12 5 7 7-7 7"></path>
              </svg>
            </Link>
            <a href="#contato" className="cta2" style={{ width: "252px" }}>
              <svg
                aria-hidden="true"
                className=""
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polygon points="6 3 20 12 6 21 6 3"></polygon>
              </svg>{" "}
              Agendar demonstração
            </a>
          </div>

          <div style={{ marginTop: "80px", width: "100%", padding: "0 16px", boxSizing: "border-box" }}>
            <div
              style={{
                position: "relative",
                width: "100%",
                maxWidth: "1120px",
                margin: "0 auto",
                textAlign: "left",
              }}
            >
              <div
                className="glow g1"
                style={{ top: "-60px", left: "-120px", width: "520px", height: "420px" }}
              ></div>
              <div
                className="glow g2"
                style={{ bottom: "-80px", right: "-100px", width: "520px", height: "420px" }}
              ></div>
              <div
                data-clip-play={clipPlay ? "1" : "0"}
                dangerouslySetInnerHTML={{ __html: HERO_CLIP_HTML }}
              />
            </div>
          </div>
        </div>
      </section>
      <div className="wrap" style={{ marginTop: "48px" }}>
        <div className="strip" style={{ gridTemplateColumns: "repeat(4, 1fr)" }}>
          <div className="line"></div>
          <div className="" style={{ padding: "28px 24px" }}>
            <p className="d" style={{ fontSize: "20px", fontWeight: "700" }}>
              Guia Digital por imóvel
            </p>
            <p className="mu" style={{ marginTop: "6px", fontSize: "14px" }}>
              Link e QR code próprios
            </p>
          </div>
          <div className="bl" style={{ padding: "28px 24px" }}>
            <p className="d" style={{ fontSize: "20px", fontWeight: "700" }}>
              PT + EN
            </p>
            <p className="mu" style={{ marginTop: "6px", fontSize: "14px" }}>
              Guia e IA bilíngues
            </p>
          </div>
          <div className="bl" style={{ padding: "28px 24px" }}>
            <p className="d" style={{ fontSize: "20px", fontWeight: "700" }}>
              IA de Atendimento
            </p>
            <p className="mu" style={{ marginTop: "6px", fontSize: "14px" }}>
              Integração direta com o Airbnb.
            </p>
          </div>
          <div className="bl" style={{ padding: "28px 24px" }}>
            <p className="d" style={{ fontSize: "20px", fontWeight: "700" }}>
              Equipes integradas
            </p>
            <p className="mu" style={{ marginTop: "6px", fontSize: "14px" }}>
              Limpeza, manutenção e atendimento
            </p>
          </div>
        </div>
      </div>
      <section id="gargalo" style={{ position: "relative", paddingTop: "144px" }}>
        <div className="wrap" style={{ padding: "0 0" }}>
          <div className="sh"></div>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: "24px",
              marginTop: "48px",
            }}
          >
            <div
              style={{
                borderRadius: "24px",
                border: "1px solid rgba(255,255,255,.08)",
                background: "rgba(255,255,255,.025)",
                padding: "36px 36px",
              }}
            >
              <p className="lbl-up" style={{ color: "#c98c8c" }}>
                Antes
              </p>
              <p
                className="d"
                style={{ marginTop: "10px", fontSize: "24px", fontWeight: "700", color: "#cfc9c2" }}
              >
                Operação no improviso
              </p>
              <ul
                style={{ marginTop: "24px", display: "flex", flexDirection: "column", gap: "20px" }}
              >
                <li style={{ display: "flex", gap: "14px", alignItems: "flex-start" }}>
                  <span
                    style={{
                      display: "grid",
                      placeItems: "center",
                      flexShrink: "0",
                      width: "28px",
                      height: "28px",
                      borderRadius: "999px",
                      background: "rgba(201,140,140,.12)",
                      color: "#c98c8c",
                    }}
                  >
                    <svg
                      aria-hidden="true"
                      className=""
                      width="15"
                      height="15"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M18 6 6 18"></path>
                      <path d="m6 6 12 12"></path>
                    </svg>
                  </span>
                  <span style={{ fontSize: "16px", lineHeight: "1.5", color: "#a9a39b" }}>
                    Perguntas repetidas conduzidas uma a uma, a qualquer hora
                  </span>
                </li>
                <li style={{ display: "flex", gap: "14px", alignItems: "flex-start" }}>
                  <span
                    style={{
                      display: "grid",
                      placeItems: "center",
                      flexShrink: "0",
                      width: "28px",
                      height: "28px",
                      borderRadius: "999px",
                      background: "rgba(201,140,140,.12)",
                      color: "#c98c8c",
                    }}
                  >
                    <svg
                      aria-hidden="true"
                      className=""
                      width="15"
                      height="15"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M18 6 6 18"></path>
                      <path d="m6 6 12 12"></path>
                    </svg>
                  </span>
                  <span style={{ fontSize: "16px", lineHeight: "1.5", color: "#a9a39b" }}>
                    A equipe pergunta no grupo o que fazer em cada imóvel
                  </span>
                </li>
                <li style={{ display: "flex", gap: "14px", alignItems: "flex-start" }}>
                  <span
                    style={{
                      display: "grid",
                      placeItems: "center",
                      flexShrink: "0",
                      width: "28px",
                      height: "28px",
                      borderRadius: "999px",
                      background: "rgba(201,140,140,.12)",
                      color: "#c98c8c",
                    }}
                  >
                    <svg
                      aria-hidden="true"
                      className=""
                      width="15"
                      height="15"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M18 6 6 18"></path>
                      <path d="m6 6 12 12"></path>
                    </svg>
                  </span>
                  <span style={{ fontSize: "16px", lineHeight: "1.5", color: "#a9a39b" }}>
                    Inventário, fornecedores e ocorrências espalhados em planilhas
                  </span>
                </li>
                <li style={{ display: "flex", gap: "14px", alignItems: "flex-start" }}>
                  <span
                    style={{
                      display: "grid",
                      placeItems: "center",
                      flexShrink: "0",
                      width: "28px",
                      height: "28px",
                      borderRadius: "999px",
                      background: "rgba(201,140,140,.12)",
                      color: "#c98c8c",
                    }}
                  >
                    <svg
                      aria-hidden="true"
                      className=""
                      width="15"
                      height="15"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M18 6 6 18"></path>
                      <path d="m6 6 12 12"></path>
                    </svg>
                  </span>
                  <span style={{ fontSize: "16px", lineHeight: "1.5", color: "#a9a39b" }}>
                    Senhas e regras enviadas por mensagem, sem controle
                  </span>
                </li>
              </ul>
            </div>
            <div className="ringwrap">
              <div className="ringclip">
                <div className="ring"></div>
              </div>
              <div className="ringin" style={{ padding: "36px 36px", borderRadius: "22.5px" }}>
                <p className="lbl-up" style={{ color: "#e97bd6" }}>
                  Depois
                </p>
                <p className="d" style={{ marginTop: "10px", fontSize: "24px", fontWeight: "700" }}>
                  Operação com o ConciergeIA
                </p>
                <ul
                  style={{
                    marginTop: "24px",
                    display: "flex",
                    flexDirection: "column",
                    gap: "20px",
                  }}
                >
                  <li style={{ display: "flex", gap: "14px", alignItems: "flex-start" }}>
                    <span
                      style={{
                        display: "grid",
                        placeItems: "center",
                        flexShrink: "0",
                        width: "28px",
                        height: "28px",
                        borderRadius: "999px",
                        background: "rgba(226,79,201,.14)",
                        color: "#e97bd6",
                      }}
                    >
                      <svg
                        aria-hidden="true"
                        className=""
                        width="15"
                        height="15"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M20 6 9 17l-5-5"></path>
                      </svg>
                    </span>
                    <span style={{ fontSize: "16px", lineHeight: "1.5", color: "#f6f3ef" }}>
                      A IA conduz o hóspede na hora, em português e inglês
                    </span>
                  </li>
                  <li style={{ display: "flex", gap: "14px", alignItems: "flex-start" }}>
                    <span
                      style={{
                        display: "grid",
                        placeItems: "center",
                        flexShrink: "0",
                        width: "28px",
                        height: "28px",
                        borderRadius: "999px",
                        background: "rgba(226,79,201,.14)",
                        color: "#e97bd6",
                      }}
                    >
                      <svg
                        aria-hidden="true"
                        className=""
                        width="15"
                        height="15"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M20 6 9 17l-5-5"></path>
                      </svg>
                    </span>
                    <span style={{ fontSize: "16px", lineHeight: "1.5", color: "#f6f3ef" }}>
                      Cada pessoa vê o que precisa fazer em cada imóvel, e quando
                    </span>
                  </li>
                  <li style={{ display: "flex", gap: "14px", alignItems: "flex-start" }}>
                    <span
                      style={{
                        display: "grid",
                        placeItems: "center",
                        flexShrink: "0",
                        width: "28px",
                        height: "28px",
                        borderRadius: "999px",
                        background: "rgba(226,79,201,.14)",
                        color: "#e97bd6",
                      }}
                    >
                      <svg
                        aria-hidden="true"
                        className=""
                        width="15"
                        height="15"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M20 6 9 17l-5-5"></path>
                      </svg>
                    </span>
                    <span style={{ fontSize: "16px", lineHeight: "1.5", color: "#f6f3ef" }}>
                      Histórico de cada imóvel em um só registro, sempre atualizado
                    </span>
                  </li>
                  <li style={{ display: "flex", gap: "14px", alignItems: "flex-start" }}>
                    <span
                      style={{
                        display: "grid",
                        placeItems: "center",
                        flexShrink: "0",
                        width: "28px",
                        height: "28px",
                        borderRadius: "999px",
                        background: "rgba(226,79,201,.14)",
                        color: "#e97bd6",
                      }}
                    >
                      <svg
                        aria-hidden="true"
                        className=""
                        width="15"
                        height="15"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M20 6 9 17l-5-5"></path>
                      </svg>
                    </span>
                    <span style={{ fontSize: "16px", lineHeight: "1.5", color: "#f6f3ef" }}>
                      Senhas liberadas só com reserva ativa
                    </span>
                  </li>
                </ul>
              </div>
            </div>
          </div>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(3, 1fr)",
              marginTop: "32px",
              gap: "24px",
              borderTop: "1px solid rgba(255,255,255,.08)",
              paddingTop: "32px",
            }}
          >
            <div style={{ textAlign: "center" }}>
              <p className="d" style={{ fontSize: "22px", fontWeight: "700" }}>
                Menos tempo
              </p>
              <p className="mu" style={{ marginTop: "4px", fontSize: "14px" }}>
                conduzindo as perguntas repetidas
              </p>
            </div>
            <div style={{ textAlign: "center" }}>
              <p className="d" style={{ fontSize: "22px", fontWeight: "700" }}>
                Menos retrabalho
              </p>
              <p className="mu" style={{ marginTop: "4px", fontSize: "14px" }}>
                da equipe entre grupos e planilhas
              </p>
            </div>
            <div style={{ textAlign: "center" }}>
              <p className="d" style={{ fontSize: "22px", fontWeight: "700" }}>
                Menos erro
              </p>
              <p className="mu" style={{ marginTop: "4px", fontSize: "14px" }}>
                na operação de cada imóvel
              </p>
            </div>
          </div>
        </div>
      </section>
      <section id="como" style={{ position: "relative", paddingTop: "144px" }}>
        <div className="wrap" style={{ padding: "0 0" }}>
          <div className="sh">
            <h2
              style={{
                marginTop: "0",
                fontSize: "48px",
                lineHeight: "1.1",
                letterSpacing: "-0.03em",
              }}
            >
              Três passos simples.
              <br />
              Sem projeto de implantação.
            </h2>
          </div>
          <div
            style={{
              position: "relative",
              marginTop: "64px",
              display: "grid",
              gridTemplateColumns: "repeat(3, 1fr)",
              gap: "24px",
            }}
          >
            <div
              style={{
                position: "absolute",
                top: "44px",
                right: "16.667%",
                left: "16.667%",
                height: "1px",
                background: "linear-gradient(90deg, rgba(139,43,226,.6), rgba(232,45,174,.6))",
              }}
            >
              <span
                className="travel"
                style={{
                  top: "-3px",
                  marginLeft: "-60px",
                  height: "7px",
                  width: "120px",
                  animation: "lpx-travel 4.5s cubic-bezier(.6,0,.4,1) infinite",
                }}
              ></span>
            </div>
            <div
              style={{
                position: "relative",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                padding: "0 16px",
                textAlign: "center",
              }}
            >
              <span className="num o" style={{ width: "88px", height: "88px", fontSize: "22px" }}>
                01
              </span>
              <h3 className="d" style={{ marginTop: "28px", fontSize: "22px", fontWeight: "700" }}>
                Conecte
              </h3>
              <p
                className="mu"
                style={{ marginTop: "10px", fontSize: "15px", lineHeight: "1.625" }}
              >
                Importe os anúncios do Airbnb automaticamente, ou cadastre os imóveis à mão. A
                importação é opcional.
              </p>
            </div>
            <div
              style={{
                position: "relative",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                padding: "0 16px",
                textAlign: "center",
              }}
            >
              <span className="num o" style={{ width: "88px", height: "88px", fontSize: "22px" }}>
                02
              </span>
              <h3 className="d" style={{ marginTop: "28px", fontSize: "22px", fontWeight: "700" }}>
                Configure
              </h3>
              <p
                className="mu"
                style={{ marginTop: "10px", fontSize: "15px", lineHeight: "1.625" }}
              >
                Preencha o guia de cada imóvel, convide a equipe e defina o que cada pessoa pode ver
                e fazer.
              </p>
            </div>
            <div
              style={{
                position: "relative",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                padding: "0 16px",
                textAlign: "center",
              }}
            >
              <span className="num l" style={{ width: "88px", height: "88px", fontSize: "22px" }}>
                03
              </span>
              <h3 className="d" style={{ marginTop: "28px", fontSize: "22px", fontWeight: "700" }}>
                Automatize
              </h3>
              <p
                className="mu"
                style={{ marginTop: "10px", fontSize: "15px", lineHeight: "1.625" }}
              >
                A IA atende o hóspede com o histórico do imóvel, e a equipe segue as tarefas no
                mesmo fluxo.
              </p>
            </div>
          </div>
        </div>
      </section>
      <section id="recursos" style={{ position: "relative", paddingTop: "144px" }}>
        <div className="wrap" style={{ padding: "0 0" }}>
          <div className="sh"></div>
          <div
            style={{
              marginTop: "128px",
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: "96px",
              alignItems: "center",
            }}
          >
            <div>
              <h3
                className="d"
                style={{
                  marginTop: "0",
                  fontSize: "34px",
                  fontWeight: "700",
                  lineHeight: "1.12",
                  letterSpacing: "-0.025em",
                }}
              >
                Hóspede conduzido de ponta a ponta, sem espera.
              </h3>
              <p
                className="mu"
                style={{ marginTop: "14px", fontSize: "17px", lineHeight: "1.625" }}
              >
                A IA conhece cada imóvel e atende em português e inglês, a qualquer hora. As senhas
                só aparecem com reserva ativa.
              </p>
              <ul
                style={{ marginTop: "24px", display: "flex", flexDirection: "column", gap: "12px" }}
              >
                <li style={{ display: "flex", gap: "12px", alignItems: "center" }}>
                  <span
                    className="icobox"
                    style={{ width: "34px", height: "34px", flexShrink: "0", borderRadius: "10px" }}
                  >
                    <svg
                      aria-hidden="true"
                      className=""
                      width="17"
                      height="17"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"></path>
                      <path d="M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path>
                    </svg>
                  </span>
                  <span style={{ fontSize: "15px", color: "#d9d4ce" }}>
                    Guia digital por imóvel, com link e QR code
                  </span>
                </li>
                <li style={{ display: "flex", gap: "12px", alignItems: "center" }}>
                  <span
                    className="icobox"
                    style={{ width: "34px", height: "34px", flexShrink: "0", borderRadius: "10px" }}
                  >
                    <svg
                      aria-hidden="true"
                      className=""
                      width="17"
                      height="17"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z"></path>
                    </svg>
                  </span>
                  <span style={{ fontSize: "15px", color: "#d9d4ce" }}>
                    IA com a base de conhecimento própria
                  </span>
                </li>
                <li style={{ display: "flex", gap: "12px", alignItems: "center" }}>
                  <span
                    className="icobox"
                    style={{ width: "34px", height: "34px", flexShrink: "0", borderRadius: "10px" }}
                  >
                    <svg
                      aria-hidden="true"
                      className=""
                      width="17"
                      height="17"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <circle cx="12" cy="16" r="1"></circle>
                      <rect x="3" y="10" width="18" height="12" rx="2"></rect>
                      <path d="M7 10V7a5 5 0 0 1 10 0v3"></path>
                    </svg>
                  </span>
                  <span style={{ fontSize: "15px", color: "#d9d4ce" }}>
                    Wi-Fi, portão e fechadura protegidos
                  </span>
                </li>
                <li style={{ display: "flex", gap: "12px", alignItems: "center" }}>
                  <span
                    className="icobox"
                    style={{ width: "34px", height: "34px", flexShrink: "0", borderRadius: "10px" }}
                  >
                    <svg
                      aria-hidden="true"
                      className=""
                      width="17"
                      height="17"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"></path>
                      <circle cx="12" cy="10" r="3"></circle>
                    </svg>
                  </span>
                  <span style={{ fontSize: "15px", color: "#d9d4ce" }}>
                    Dicas da cidade perto de cada imóvel
                  </span>
                </li>
              </ul>
            </div>
            <div style={{ position: "relative" }}>
              <div style={{ position: "relative" }}>
                <div
                  className="glow g2"
                  style={{ top: "-40px", right: "-40px", width: "360px", height: "300px" }}
                ></div>
                <div
                  className="glass"
                  style={{
                    position: "relative",
                    width: "320px",
                    margin: "0 auto",
                    borderRadius: "28px",
                    padding: "16px",
                    boxShadow: "0 40px 90px -40px rgba(124,26,216,.7)",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "10px",
                      paddingBottom: "12px",
                      borderBottom: "1px solid rgba(255,255,255,.08)",
                    }}
                  >
                    <span
                      className="icobox"
                      style={{ width: "34px", height: "34px", borderRadius: "11px" }}
                    >
                      <svg
                        aria-hidden="true"
                        className=""
                        width="17"
                        height="17"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"></path>
                      </svg>
                    </span>
                    <div>
                      <p className="d" style={{ fontSize: "14px", fontWeight: "700" }}>
                        Guia · Casa da Praia 02
                      </p>
                      <p className="mu" style={{ fontSize: "11px" }}>
                        Português · English
                      </p>
                    </div>
                  </div>
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: "10px",
                      paddingTop: "14px",
                    }}
                  >
                    <div className="bub b-g">Qual é a senha do Wi-Fi?</div>
                    <div className="bub b-a">
                      O Wi-Fi e o código do portão já estão liberados no seu guia, na aba Acesso.
                    </div>
                    <div className="bub b-g">Tem mercado aqui perto?</div>
                    <div className="bub b-a">
                      Tem sim. O mais próximo fica a 4 minutos a pé, e deixei a rota no guia.
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div
            style={{
              marginTop: "128px",
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: "96px",
              alignItems: "center",
            }}
          >
            <div style={{ position: "relative" }}>
              <div className="win">
                <div className="bar">
                  <i></i>
                  <i></i>
                  <i></i>
                  <span
                    className="mu"
                    style={{ marginLeft: "12px", fontSize: "12px", fontWeight: "600" }}
                  >
                    Tarefas da equipe
                  </span>
                </div>
                <div
                  style={{ display: "flex", flexDirection: "column", gap: "10px", padding: "18px" }}
                >
                  <div
                    className="kc"
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "12px",
                    }}
                  >
                    <div style={{ minWidth: "0" }}>
                      <p className="d" style={{ fontSize: "13px", fontWeight: "700" }}>
                        Limpeza · Apto 302
                      </p>
                      <p className="mu" style={{ fontSize: "12px" }}>
                        Hoje · 11:00 · Maria
                      </p>
                    </div>
                    <span className="chip c-ok" style={{ flexShrink: "0" }}>
                      Concluída
                    </span>
                  </div>
                  <div
                    className="kc"
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "12px",
                    }}
                  >
                    <div style={{ minWidth: "0" }}>
                      <p className="d" style={{ fontSize: "13px", fontWeight: "700" }}>
                        Manutenção · Loft Jardins
                      </p>
                      <p className="mu" style={{ fontSize: "12px" }}>
                        Hoje · 15:00 · João
                      </p>
                    </div>
                    <span className="chip c-at" style={{ flexShrink: "0" }}>
                      Em andamento
                    </span>
                  </div>
                  <div
                    className="kc"
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "12px",
                    }}
                  >
                    <div style={{ minWidth: "0" }}>
                      <p className="d" style={{ fontSize: "13px", fontWeight: "700" }}>
                        Limpeza · Casa da Praia 02
                      </p>
                      <p className="mu" style={{ fontSize: "12px" }}>
                        Amanhã · 09:00 · Maria
                      </p>
                    </div>
                    <span className="chip c-mg" style={{ flexShrink: "0" }}>
                      Agendada
                    </span>
                  </div>
                  <div
                    className="kc"
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "12px",
                    }}
                  >
                    <div style={{ minWidth: "0" }}>
                      <p className="d" style={{ fontSize: "13px", fontWeight: "700" }}>
                        Auditoria · Studio Vila Nova
                      </p>
                      <p className="mu" style={{ fontSize: "12px" }}>
                        Sex · 10:00 · Ana
                      </p>
                    </div>
                    <span className="chip c-rd" style={{ flexShrink: "0" }}>
                      Pendente
                    </span>
                  </div>
                </div>
                <div className="sweep"></div>
              </div>
            </div>
            <div>
              <h3
                className="d"
                style={{
                  marginTop: "0",
                  fontSize: "34px",
                  fontWeight: "700",
                  lineHeight: "1.12",
                  letterSpacing: "-0.025em",
                }}
              >
                Equipe alinhada e sincronizada, sem grupos de WhatsApp.
              </h3>
              <p
                className="mu"
                style={{ marginTop: "14px", fontSize: "17px", lineHeight: "1.625" }}
              >
                Limpeza, manutenção e atendimento no mesmo fluxo. Cada pessoa vê o que precisa
                fazer, em qual imóvel e quando.
              </p>
              <ul
                style={{ marginTop: "24px", display: "flex", flexDirection: "column", gap: "12px" }}
              >
                <li style={{ display: "flex", gap: "12px", alignItems: "center" }}>
                  <span
                    className="icobox"
                    style={{ width: "34px", height: "34px", flexShrink: "0", borderRadius: "10px" }}
                  >
                    <svg
                      aria-hidden="true"
                      className=""
                      width="17"
                      height="17"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M8 2v4"></path>
                      <path d="M16 2v4"></path>
                      <rect width="18" height="18" x="3" y="4" rx="2"></rect>
                      <path d="M3 10h18"></path>
                    </svg>
                  </span>
                  <span style={{ fontSize: "15px", color: "#d9d4ce" }}>
                    Kanban e calendário da operação
                  </span>
                </li>
                <li style={{ display: "flex", gap: "12px", alignItems: "center" }}>
                  <span
                    className="icobox"
                    style={{ width: "34px", height: "34px", flexShrink: "0", borderRadius: "10px" }}
                  >
                    <svg
                      aria-hidden="true"
                      className=""
                      width="17"
                      height="17"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M20 6 9 17l-5-5"></path>
                    </svg>
                  </span>
                  <span style={{ fontSize: "15px", color: "#d9d4ce" }}>
                    Limpezas com etapas e aprovação
                  </span>
                </li>
                <li style={{ display: "flex", gap: "12px", alignItems: "center" }}>
                  <span
                    className="icobox"
                    style={{ width: "34px", height: "34px", flexShrink: "0", borderRadius: "10px" }}
                  >
                    <svg
                      aria-hidden="true"
                      className=""
                      width="17"
                      height="17"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"></path>
                      <path d="M16 3.128a4 4 0 0 1 0 7.744"></path>
                      <path d="M22 21v-2a4 4 0 0 0-3-3.87"></path>
                      <circle cx="9" cy="7" r="4"></circle>
                    </svg>
                  </span>
                  <span style={{ fontSize: "15px", color: "#d9d4ce" }}>
                    Equipe com permissões por pessoa
                  </span>
                </li>
                <li style={{ display: "flex", gap: "12px", alignItems: "center" }}>
                  <span
                    className="icobox"
                    style={{ width: "34px", height: "34px", flexShrink: "0", borderRadius: "10px" }}
                  >
                    <svg
                      aria-hidden="true"
                      className=""
                      width="17"
                      height="17"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M10.268 21a2 2 0 0 0 3.464 0"></path>
                      <path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"></path>
                    </svg>
                  </span>
                  <span style={{ fontSize: "15px", color: "#d9d4ce" }}>
                    Registros e ocorrências por imóvel
                  </span>
                </li>
              </ul>
            </div>
          </div>
          <div
            style={{
              marginTop: "128px",
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: "96px",
              alignItems: "center",
            }}
          >
            <div>
              <h3
                className="d"
                style={{
                  marginTop: "0",
                  fontSize: "34px",
                  fontWeight: "700",
                  lineHeight: "1.12",
                  letterSpacing: "-0.025em",
                }}
              >
                Todos os imóveis, proprietários e hóspedes em um só lugar.
              </h3>
              <p
                className="mu"
                style={{ marginTop: "14px", fontSize: "17px", lineHeight: "1.625" }}
              >
                Importe os anúncios do Airbnb ou cadastre à mão. Veja a situação de cada unidade,
                com proprietário, prestadores e histórico.
              </p>
              <ul
                style={{ marginTop: "24px", display: "flex", flexDirection: "column", gap: "12px" }}
              >
                <li style={{ display: "flex", gap: "12px", alignItems: "center" }}>
                  <span
                    className="icobox"
                    style={{ width: "34px", height: "34px", flexShrink: "0", borderRadius: "10px" }}
                  >
                    <svg
                      aria-hidden="true"
                      className=""
                      width="17"
                      height="17"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M10 12h4"></path>
                      <path d="M10 8h4"></path>
                      <path d="M14 21v-3a2 2 0 0 0-4 0v3"></path>
                      <path d="M6 10H4a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-2"></path>
                      <path d="M6 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16"></path>
                    </svg>
                  </span>
                  <span style={{ fontSize: "15px", color: "#d9d4ce" }}>
                    Vários imóveis e proprietários com visão completa
                  </span>
                </li>
                <li style={{ display: "flex", gap: "12px", alignItems: "center" }}>
                  <span
                    className="icobox"
                    style={{ width: "34px", height: "34px", flexShrink: "0", borderRadius: "10px" }}
                  >
                    <svg
                      aria-hidden="true"
                      className=""
                      width="17"
                      height="17"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path>
                      <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path>
                    </svg>
                  </span>
                  <span style={{ fontSize: "15px", color: "#d9d4ce" }}>
                    Importação automática do Airbnb (opcional)
                  </span>
                </li>
                <li style={{ display: "flex", gap: "12px", alignItems: "center" }}>
                  <span
                    className="icobox"
                    style={{ width: "34px", height: "34px", flexShrink: "0", borderRadius: "10px" }}
                  >
                    <svg
                      aria-hidden="true"
                      className=""
                      width="17"
                      height="17"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="m16 11 2 2 4-4"></path>
                      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"></path>
                      <circle cx="9" cy="7" r="4"></circle>
                    </svg>
                  </span>
                  <span style={{ fontSize: "15px", color: "#d9d4ce" }}>
                    Prestadores de serviço por imóvel
                  </span>
                </li>
                <li style={{ display: "flex", gap: "12px", alignItems: "center" }}>
                  <span
                    className="icobox"
                    style={{ width: "34px", height: "34px", flexShrink: "0", borderRadius: "10px" }}
                  >
                    <svg
                      aria-hidden="true"
                      className=""
                      width="17"
                      height="17"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"></path>
                      <path d="m9 12 2 2 4-4"></path>
                    </svg>
                  </span>
                  <span style={{ fontSize: "15px", color: "#d9d4ce" }}>
                    Histórico e inventário sempre atualizados
                  </span>
                </li>
              </ul>
            </div>
            <div style={{ position: "relative" }}>
              <div className="win">
                <div className="bar">
                  <i></i>
                  <i></i>
                  <i></i>
                  <span
                    className="mu"
                    style={{ marginLeft: "12px", fontSize: "12px", fontWeight: "600" }}
                  >
                    Imóveis e proprietários
                  </span>
                </div>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "1fr 1fr",
                    gap: "10px",
                    padding: "18px",
                  }}
                >
                  <div
                    className="kc"
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: "12px",
                      padding: "10px",
                    }}
                  >
                    <span
                      className="sq"
                      style={{ width: "56px", height: "56px", borderRadius: "12px" }}
                    >
                      <svg
                        aria-hidden="true"
                        className=""
                        width="22"
                        height="22"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"></path>
                        <path d="M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path>
                      </svg>
                    </span>
                    <div style={{ minWidth: "0" }}>
                      <p
                        className="d"
                        style={{
                          fontSize: "13px",
                          fontWeight: "700",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        Casa da Praia 02
                      </p>
                      <p
                        className="mu"
                        style={{
                          fontSize: "12px",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        Proprietário: Carlos Mendes
                      </p>
                      <span className="chip c-ok" style={{ marginTop: "4px" }}>
                        Ativo
                      </span>
                    </div>
                  </div>
                  <div
                    className="kc"
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: "12px",
                      padding: "10px",
                    }}
                  >
                    <span
                      className="sq"
                      style={{ width: "56px", height: "56px", borderRadius: "12px" }}
                    >
                      <svg
                        aria-hidden="true"
                        className=""
                        width="22"
                        height="22"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"></path>
                        <path d="M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path>
                      </svg>
                    </span>
                    <div style={{ minWidth: "0" }}>
                      <p
                        className="d"
                        style={{
                          fontSize: "13px",
                          fontWeight: "700",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        Cobertura Centro
                      </p>
                      <p
                        className="mu"
                        style={{
                          fontSize: "12px",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        Proprietária: Luiza Prado
                      </p>
                      <span className="chip c-ok" style={{ marginTop: "4px" }}>
                        Ativo
                      </span>
                    </div>
                  </div>
                  <div
                    className="kc"
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: "12px",
                      padding: "10px",
                    }}
                  >
                    <span
                      className="sq"
                      style={{ width: "56px", height: "56px", borderRadius: "12px" }}
                    >
                      <svg
                        aria-hidden="true"
                        className=""
                        width="22"
                        height="22"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"></path>
                        <path d="M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path>
                      </svg>
                    </span>
                    <div style={{ minWidth: "0" }}>
                      <p
                        className="d"
                        style={{
                          fontSize: "13px",
                          fontWeight: "700",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        Loft Jardins
                      </p>
                      <p
                        className="mu"
                        style={{
                          fontSize: "12px",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        Proprietário: Rafael Souza
                      </p>
                      <span className="chip c-ok" style={{ marginTop: "4px" }}>
                        Ativo
                      </span>
                    </div>
                  </div>
                  <div
                    className="kc"
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: "12px",
                      padding: "10px",
                    }}
                  >
                    <span
                      className="sq"
                      style={{ width: "56px", height: "56px", borderRadius: "12px" }}
                    >
                      <svg
                        aria-hidden="true"
                        className=""
                        width="22"
                        height="22"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"></path>
                        <path d="M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path>
                      </svg>
                    </span>
                    <div style={{ minWidth: "0" }}>
                      <p
                        className="d"
                        style={{
                          fontSize: "13px",
                          fontWeight: "700",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        Studio Vila Nova
                      </p>
                      <p
                        className="mu"
                        style={{
                          fontSize: "12px",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        Proprietária: Marta Lima
                      </p>
                      <span className="chip c-at" style={{ marginTop: "4px" }}>
                        Em configuração
                      </span>
                    </div>
                  </div>
                </div>
                <div className="sweep"></div>
              </div>
            </div>
          </div>
        </div>
      </section>
      <section id="encaixe" style={{ position: "relative", paddingTop: "144px" }}>
        <div className="wrap" style={{ padding: "0 0" }}>
          <div className="sh">
            <h2
              style={{
                marginTop: "0",
                fontSize: "48px",
                lineHeight: "1.1",
                letterSpacing: "-0.03em",
              }}
            >
              Substitui o que está solto.
              <br />
              Conecta com o que você já usa.
            </h2>
          </div>
          <div style={{ marginTop: "64px", display: "flex", flexDirection: "column", gap: "16px" }}>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 56px 1fr",
                alignItems: "center",
                gap: "16px",
              }}
            >
              <div
                style={{
                  borderRadius: "16px",
                  border: "1px solid rgba(255,255,255,.08)",
                  background: "rgba(255,255,255,.025)",
                  padding: "20px 24px",
                  fontSize: "16px",
                  color: "#a9a39b",
                }}
              >
                Planilhas de imóveis e inventário
              </div>
              <span style={{ display: "grid", placeItems: "center", color: "#e97bd6" }}>
                <svg
                  aria-hidden="true"
                  className=""
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M5 12h14"></path>
                  <path d="m12 5 7 7-7 7"></path>
                </svg>
              </span>
              <div
                style={{
                  borderRadius: "16px",
                  border: "1px solid rgba(232,45,174,.35)",
                  background: "linear-gradient(120deg,rgba(124,26,216,.16),rgba(232,45,174,.1))",
                  padding: "20px 24px",
                  fontSize: "16px",
                  fontWeight: "700",
                }}
              >
                Registros e histórico por imóvel
              </div>
            </div>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 56px 1fr",
                alignItems: "center",
                gap: "16px",
              }}
            >
              <div
                style={{
                  borderRadius: "16px",
                  border: "1px solid rgba(255,255,255,.08)",
                  background: "rgba(255,255,255,.025)",
                  padding: "20px 24px",
                  fontSize: "16px",
                  color: "#a9a39b",
                }}
              >
                Grupos de WhatsApp com a equipe
              </div>
              <span style={{ display: "grid", placeItems: "center", color: "#e97bd6" }}>
                <svg
                  aria-hidden="true"
                  className=""
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M5 12h14"></path>
                  <path d="m12 5 7 7-7 7"></path>
                </svg>
              </span>
              <div
                style={{
                  borderRadius: "16px",
                  border: "1px solid rgba(232,45,174,.35)",
                  background: "linear-gradient(120deg,rgba(124,26,216,.16),rgba(232,45,174,.1))",
                  padding: "20px 24px",
                  fontSize: "16px",
                  fontWeight: "700",
                }}
              >
                Tarefas, Kanban e calendário no mesmo fluxo
              </div>
            </div>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 56px 1fr",
                alignItems: "center",
                gap: "16px",
              }}
            >
              <div
                style={{
                  borderRadius: "16px",
                  border: "1px solid rgba(255,255,255,.08)",
                  background: "rgba(255,255,255,.025)",
                  padding: "20px 24px",
                  fontSize: "16px",
                  color: "#a9a39b",
                }}
              >
                Respostas copiadas e coladas ao hóspede
              </div>
              <span style={{ display: "grid", placeItems: "center", color: "#e97bd6" }}>
                <svg
                  aria-hidden="true"
                  className=""
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M5 12h14"></path>
                  <path d="m12 5 7 7-7 7"></path>
                </svg>
              </span>
              <div
                style={{
                  borderRadius: "16px",
                  border: "1px solid rgba(232,45,174,.35)",
                  background: "linear-gradient(120deg,rgba(124,26,216,.16),rgba(232,45,174,.1))",
                  padding: "20px 24px",
                  fontSize: "16px",
                  fontWeight: "700",
                }}
              >
                IA com a base de conhecimento do imóvel
              </div>
            </div>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 56px 1fr",
                alignItems: "center",
                gap: "16px",
              }}
            >
              <div
                style={{
                  borderRadius: "16px",
                  border: "1px solid rgba(255,255,255,.08)",
                  background: "rgba(255,255,255,.025)",
                  padding: "20px 24px",
                  fontSize: "16px",
                  color: "#a9a39b",
                }}
              >
                PDFs e links soltos do guia
              </div>
              <span style={{ display: "grid", placeItems: "center", color: "#e97bd6" }}>
                <svg
                  aria-hidden="true"
                  className=""
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M5 12h14"></path>
                  <path d="m12 5 7 7-7 7"></path>
                </svg>
              </span>
              <div
                style={{
                  borderRadius: "16px",
                  border: "1px solid rgba(232,45,174,.35)",
                  background: "linear-gradient(120deg,rgba(124,26,216,.16),rgba(232,45,174,.1))",
                  padding: "20px 24px",
                  fontSize: "16px",
                  fontWeight: "700",
                }}
              >
                Guia digital com link e QR code próprios
              </div>
            </div>
          </div>
          <div
            className="glass"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "24px",
              padding: "28px 36px",
              marginTop: "32px",
              borderRadius: "24px",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
              <span
                className="icobox"
                style={{ width: "48px", height: "48px", flexShrink: "0", borderRadius: "14px" }}
              >
                <svg
                  aria-hidden="true"
                  className=""
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path>
                  <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path>
                </svg>
              </span>
              <div>
                <p className="d" style={{ fontSize: "19px", fontWeight: "700" }}>
                  Airbnb: importação automática dos anúncios
                </p>
                <p className="mu" style={{ marginTop: "4px", fontSize: "14px" }}>
                  Opcional. Sem Airbnb, você cadastra e edita tudo manualmente.
                </p>
              </div>
            </div>
            <a href="#como" className="pill-in" style={{ flexShrink: "0", height: "44px" }}>
              Ver como conectar
            </a>
          </div>
        </div>
      </section>
      <section id="planos" style={{ position: "relative", paddingTop: "144px" }}>
        <div className="wrap" style={{ padding: "0 0" }}>
          <div className="sh"></div>
          <div
            style={{
              marginTop: "64px",
              display: "grid",
              gridTemplateColumns: "1.05fr 1fr",
              gap: "24px",
              alignItems: "stretch",
            }}
          >
            <div className="ringwrap">
              <div className="ringclip">
                <div className="ring"></div>
              </div>
              <div className="ringin" style={{ padding: "38.5px 30.5px" }}>
                <p
                  style={{
                    fontSize: "12px",
                    fontWeight: "700",
                    textTransform: "uppercase",
                    letterSpacing: "0.22em",
                    color: "#e97bd6",
                  }}
                >
                  ConciergeIA
                </p>
                <p
                  style={{
                    marginTop: "16px",
                    display: "flex",
                    alignItems: "baseline",
                    gap: "6px",
                    flexWrap: "wrap",
                  }}
                >
                  <span
                    className="mu"
                    style={{ fontSize: "15px", display: "block", width: "100%", textAlign: "left" }}
                  >
                    A partir de
                  </span>
                  <span
                    className="d"
                    style={{ fontSize: "44px", fontWeight: "700", letterSpacing: "-0.02em" }}
                  >
                    R$ 88
                  </span>
                  <span className="mu" style={{ fontSize: "15px" }}>
                    /imóvel ativo
                  </span>
                </p>
                <div
                  style={{ margin: "28px 0", height: "1px", background: "rgba(255,255,255,.08)" }}
                ></div>
                <ul
                  style={{
                    display: "flex",
                    flex: "1",
                    flexDirection: "column",
                    gap: "14px",
                    fontSize: "15px",
                    color: "#d9d4ce",
                  }}
                >
                  <li style={{ display: "flex", gap: "10px" }}>
                    <svg
                      aria-hidden="true"
                      className="chk"
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M20 6 9 17l-5-5"></path>
                    </svg>
                    <span>Guias digitais ilimitados em português e inglês</span>
                  </li>
                  <li style={{ display: "flex", gap: "10px" }}>
                    <svg
                      aria-hidden="true"
                      className="chk"
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M20 6 9 17l-5-5"></path>
                    </svg>
                    <span>Importação automática e conexão com o Airbnb</span>
                  </li>
                  <li style={{ display: "flex", gap: "10px" }}>
                    <svg
                      aria-hidden="true"
                      className="chk"
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M20 6 9 17l-5-5"></path>
                    </svg>
                    <span>IA no chat do hóspede e base de conhecimento própria</span>
                  </li>
                  <li style={{ display: "flex", gap: "10px" }}>
                    <svg
                      aria-hidden="true"
                      className="chk"
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M20 6 9 17l-5-5"></path>
                    </svg>
                    <span>Atendimento humano ao vivo, com equipe e permissões</span>
                  </li>
                  <li style={{ display: "flex", gap: "10px" }}>
                    <svg
                      aria-hidden="true"
                      className="chk"
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M20 6 9 17l-5-5"></path>
                    </svg>
                    <span>Captação de hóspedes e validação de documentos</span>
                  </li>
                  <li style={{ display: "flex", gap: "10px" }}>
                    <svg
                      aria-hidden="true"
                      className="chk"
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M20 6 9 17l-5-5"></path>
                    </svg>
                    <span>Operação: limpezas, Kanban, registros e calendário</span>
                  </li>
                  <li style={{ display: "flex", gap: "10px" }}>
                    <svg
                      aria-hidden="true"
                      className="chk"
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M20 6 9 17l-5-5"></path>
                    </svg>
                    <span>Marca própria e integrações com outros sistemas</span>
                  </li>
                </ul>
                <Link
                  to="/auth"
                  search={{ next: "/admin" } as never}
                  className="btn-light"
                  style={{ marginTop: "36px" }}
                >
                  Começar agora
                </Link>
                <a
                  href="#contato"
                  style={{
                    marginTop: "14px",
                    textAlign: "center",
                    fontSize: "14px",
                    fontWeight: "700",
                    color: "#e97bd6",
                  }}
                >
                  Prefere conversar? Agende um diagnóstico técnico.
                </a>
              </div>
            </div>
            <div className="bands" style={{ padding: "40px 32px" }}>
              <p
                className="mu"
                style={{
                  fontSize: "12px",
                  fontWeight: "700",
                  textTransform: "uppercase",
                  letterSpacing: "0.22em",
                }}
              >
                Valor por imóvel ativo
              </p>
              <ul
                style={{ marginTop: "20px", display: "flex", flex: "1", flexDirection: "column" }}
              >
                <li className="band">
                  <div style={{ minWidth: "0", flex: "1" }}>
                    <div style={{ fontSize: "15px", fontWeight: "700", color: "#f6f3ef" }}>
                      1 a 29 imóveis
                    </div>
                    <div className="mu" style={{ marginTop: "2px", fontSize: "13px" }}>
                      Mínimo de 3 imóveis · R$ 477/mês
                    </div>
                  </div>
                  <span className="price">R$ 159</span>
                </li>
                <li className="band">
                  <div style={{ minWidth: "0", flex: "1" }}>
                    <div style={{ fontSize: "15px", fontWeight: "700", color: "#f6f3ef" }}>
                      30 a 39 imóveis
                    </div>
                    <div className="mu" style={{ marginTop: "2px", fontSize: "13px" }}>
                      20% de desconto
                    </div>
                  </div>
                  <span className="price">R$ 127</span>
                </li>
                <li className="band">
                  <div style={{ minWidth: "0", flex: "1" }}>
                    <div style={{ fontSize: "15px", fontWeight: "700", color: "#f6f3ef" }}>
                      40 a 49 imóveis
                    </div>
                    <div className="mu" style={{ marginTop: "2px", fontSize: "13px" }}>
                      18% de desconto
                    </div>
                  </div>
                  <span className="price">R$ 104</span>
                </li>
                <li className="band">
                  <div style={{ minWidth: "0", flex: "1" }}>
                    <div style={{ fontSize: "15px", fontWeight: "700", color: "#f6f3ef" }}>
                      50 imóveis ou mais
                    </div>
                    <div className="mu" style={{ marginTop: "2px", fontSize: "13px" }}>
                      15% de desconto
                    </div>
                  </div>
                  <span className="price">R$ 88</span>
                </li>
              </ul>
              <p
                className="mu"
                style={{ marginTop: "24px", fontSize: "13px", lineHeight: "1.625" }}
              >
                Vencimento todo dia 25. Na contratação você paga só os dias proporcionais até o dia
                25 com garantia de reembolso em até 7 dias. Cartão de crédito obrigatório.
              </p>
            </div>
          </div>
          <div
            style={{
              marginTop: "28px",
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "center",
              gap: "12px",
            }}
          >
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
                borderRadius: "999px",
                border: "1px solid rgba(255,255,255,.1)",
                background: "rgba(255,255,255,.04)",
                padding: "8px 14px",
                fontSize: "13px",
                fontWeight: "600",
                color: "#d9d4ce",
              }}
            >
              <svg
                aria-hidden="true"
                className="chk"
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M20 6 9 17l-5-5"></path>
              </svg>
              Sem fidelidade
            </span>
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
                borderRadius: "999px",
                border: "1px solid rgba(255,255,255,.1)",
                background: "rgba(255,255,255,.04)",
                padding: "8px 14px",
                fontSize: "13px",
                fontWeight: "600",
                color: "#d9d4ce",
              }}
            >
              <svg
                aria-hidden="true"
                className="chk"
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"></path>
                <path d="m9 12 2 2 4-4"></path>
              </svg>
              Garantia de reembolso em até 7 dias
            </span>
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
                borderRadius: "999px",
                border: "1px solid rgba(255,255,255,.1)",
                background: "rgba(255,255,255,.04)",
                padding: "8px 14px",
                fontSize: "13px",
                fontWeight: "600",
                color: "#d9d4ce",
              }}
            >
              <svg
                aria-hidden="true"
                className="chk"
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M20 6 9 17l-5-5"></path>
              </svg>
              Impostos inclusos
            </span>
          </div>
        </div>
      </section>
      <section id="faq" className="faq" style={{ marginTop: "144px", padding: "112px 0" }}>
        <div className="dots"></div>
        <div className="wrap" style={{ padding: "0 0" }}>
          <div className="sh"></div>
          <div
            style={{
              marginTop: "64px",
              display: "grid",
              gridTemplateColumns: "repeat(2, 1fr)",
              alignItems: "start",
              columnGap: "24px",
              rowGap: "16px",
            }}
          >
            <div className="fq open" style={{ borderRadius: "20px", padding: "28px 32px" }}>
              <div className="q" style={{ fontSize: "18px" }}>
                <span>Meus dados e as senhas dos imóveis ficam seguros?</span>
                <svg
                  aria-hidden="true"
                  className=""
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M5 12h14"></path>
                  <path d="M12 5v14"></path>
                </svg>
              </div>
              <p className="mu" style={{ marginTop: "12px", fontSize: "15px", lineHeight: "1.6" }}>
                Sim. Wi-Fi, portão e fechadura só são liberados para quem informa uma reserva ativa
                ou o PIN do imóvel. A sessão bloqueia por inatividade e os dados pessoais são
                protegidos.
              </p>
            </div>
            <div className="fq" style={{ borderRadius: "20px", padding: "28px 32px" }}>
              <div className="q" style={{ fontSize: "18px" }}>
                <span>Quanto tempo leva para começar a usar?</span>
                <svg
                  aria-hidden="true"
                  className=""
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M5 12h14"></path>
                  <path d="M12 5v14"></path>
                </svg>
              </div>
            </div>
            <div className="fq" style={{ borderRadius: "20px", padding: "28px 32px" }}>
              <div className="q" style={{ fontSize: "18px" }}>
                <span>Preciso ter anúncio no Airbnb?</span>
                <svg
                  aria-hidden="true"
                  className=""
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M5 12h14"></path>
                  <path d="M12 5v14"></path>
                </svg>
              </div>
            </div>
            <div className="fq" style={{ borderRadius: "20px", padding: "28px 32px" }}>
              <div className="q" style={{ fontSize: "18px" }}>
                <span>O hóspede precisa baixar um aplicativo?</span>
                <svg
                  aria-hidden="true"
                  className=""
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M5 12h14"></path>
                  <path d="M12 5v14"></path>
                </svg>
              </div>
            </div>
            <div className="fq" style={{ borderRadius: "20px", padding: "28px 32px" }}>
              <div className="q" style={{ fontSize: "18px" }}>
                <span>Existe fidelidade ou multa para cancelar?</span>
                <svg
                  aria-hidden="true"
                  className=""
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M5 12h14"></path>
                  <path d="M12 5v14"></path>
                </svg>
              </div>
            </div>
            <div className="fq" style={{ borderRadius: "20px", padding: "28px 32px" }}>
              <div className="q" style={{ fontSize: "18px" }}>
                <span>Minha equipe consegue usar junto?</span>
                <svg
                  aria-hidden="true"
                  className=""
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M5 12h14"></path>
                  <path d="M12 5v14"></path>
                </svg>
              </div>
            </div>
            <div className="fq" style={{ borderRadius: "20px", padding: "28px 32px" }}>
              <div className="q" style={{ fontSize: "18px" }}>
                <span>A IA atende em outros idiomas?</span>
                <svg
                  aria-hidden="true"
                  className=""
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M5 12h14"></path>
                  <path d="M12 5v14"></path>
                </svg>
              </div>
            </div>
            <div className="fq" style={{ borderRadius: "20px", padding: "28px 32px" }}>
              <div className="q" style={{ fontSize: "18px" }}>
                <span>Tem suporte humano se eu precisar?</span>
                <svg
                  aria-hidden="true"
                  className=""
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M5 12h14"></path>
                  <path d="M12 5v14"></path>
                </svg>
              </div>
            </div>
          </div>
        </div>
      </section>
      <section id="contato" style={{ position: "relative", paddingTop: "112px" }}>
        <div
          className="glow g1"
          style={{
            top: "60px",
            left: "50%",
            marginLeft: "-520px",
            width: "760px",
            height: "520px",
          }}
        ></div>
        <div className="wrap">
          <div className="lead" style={{ gridTemplateColumns: "1fr 1fr", borderRadius: "32px" }}>
            <div className="lead-brand" style={{ padding: "56px" }}>
              <div
                className="circ"
                style={{
                  right: "-120px",
                  bottom: "-140px",
                  width: "420px",
                  height: "420px",
                  background:
                    "radial-gradient(closest-side, rgba(232,45,174,.55), rgba(232,45,174,0))",
                  animation: "lpx-drift 14s ease-in-out infinite",
                }}
              ></div>
              <div
                className="circ"
                style={{
                  top: "-160px",
                  right: "-160px",
                  width: "440px",
                  height: "440px",
                  border: "1px solid rgba(255,255,255,.1)",
                }}
              ></div>
              <div
                className="circ"
                style={{
                  top: "-100px",
                  right: "-100px",
                  width: "320px",
                  height: "320px",
                  border: "1px solid rgba(255,255,255,.07)",
                }}
              ></div>

              <h2
                className="d"
                style={{
                  position: "relative",
                  marginTop: "20px",
                  fontSize: "44px",
                  fontWeight: "700",
                  lineHeight: "1.1",
                  letterSpacing: "-0.03em",
                }}
              >
                Operação organizada. Hóspede conduzido de ponta a ponta.
              </h2>

              <ul
                style={{
                  position: "relative",
                  marginTop: "28px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "16px",
                  fontSize: "16px",
                  color: "#e6dde8",
                }}
              >
                <li style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                  <span className="okdot" style={{ width: "28px", height: "28px" }}>
                    <svg
                      aria-hidden="true"
                      className=""
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M20 6 9 17l-5-5"></path>
                    </svg>
                  </span>
                  Apresentação com a sua operação real
                </li>
                <li style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                  <span className="okdot" style={{ width: "28px", height: "28px" }}>
                    <svg
                      aria-hidden="true"
                      className=""
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M20 6 9 17l-5-5"></path>
                    </svg>
                  </span>
                  Tire dúvidas direto com o time
                </li>
                <li style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                  <span className="okdot" style={{ width: "28px", height: "28px" }}>
                    <svg
                      aria-hidden="true"
                      className=""
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M20 6 9 17l-5-5"></path>
                    </svg>
                  </span>
                  Sem compromisso
                </li>
              </ul>
            </div>
            <div className="lead-form" style={{ padding: "56px" }}>
              <LeadFormFields layout="d" />
            </div>
          </div>
        </div>
      </section>
      <footer className="ft" style={{ marginTop: "112px" }}>
        <div className="wrap" style={{ padding: "40px 0" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <a href="#topo" className="brand">
              <img src={LOGO} alt="ConciergeIA" />
              <span>ConciergeIA</span>
            </a>
            <nav style={{ display: "flex", gap: "28px" }}>
              <Link to="/termos" className="mu" style={{ fontSize: "14px" }}>
                Termos de Serviço
              </Link>
              <Link to="/privacidade" className="mu" style={{ fontSize: "14px" }}>
                Política de Privacidade
              </Link>
              <Link to="/reembolso" className="mu" style={{ fontSize: "14px" }}>
                Política de Reembolso
              </Link>
              <Link to="/confianca" className="mu" style={{ fontSize: "14px" }}>
                Confiança
              </Link>
            </nav>
          </div>
          <div
            className="ftbot"
            style={{
              marginTop: "28px",
              justifyContent: "space-between",
              borderTop: "1px solid rgba(255,255,255,.07)",
              paddingTop: "24px",
              fontSize: "13px",
            }}
          >
            <p>© {new Date().getFullYear()} ConciergeIA. Todos os direitos reservados.</p>
            <p>
              Uma solução{" "}
              <a
                href="https://www.anfitriaosigma.com.br"
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: "#7d776f" }}
              >
                Anfitrião Sigma
              </a>
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
