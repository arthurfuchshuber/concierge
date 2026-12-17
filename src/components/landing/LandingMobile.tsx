import { Link } from "@tanstack/react-router";
import type { CSSProperties } from "react";
import { useState } from "react";
import LOGO from "@/assets/concierge-logo.png";
import { LeadFormFields } from "./LeadForm";
import { MobileMenu } from "./MobileMenu";

/**
 * Landing — visão celular.
 * Estrutura, textos, medidas e cores seguem o mockup aprovado do canvas
 * (Landing-celular); o estilo vem de `landing.css`.
 */
export function LandingMobile() {
  const [menu, setMenu] = useState(false);
  return (
    <div className="lpx-m">
      <header className="hd">
        <div
          className="wrap"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "16px",
            height: "64px",
            padding: "0 20px",
          }}
        >
          <a href="#topo" className="brand">
            <img src={LOGO} alt="ConciergeIA" />
            <span>ConciergeIA</span>
          </a>
          <button
            type="button"
            className="burger"
            aria-label={menu ? "Fechar menu" : "Abrir menu"}
            aria-expanded={menu}
            onClick={() => setMenu((v) => !v)}
          >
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
              <path d="M4 5h16"></path>
              <path d="M4 12h16"></path>
              <path d="M4 19h16"></path>
            </svg>
          </button>
        </div>
        {menu ? <MobileMenu onClose={() => setMenu(false)} /> : null}
      </header>
      <section id="topo" style={{ position: "relative", paddingTop: "44px" }}>
        <div
          className="grid-bg"
          style={{
            height: "620px",
            backgroundSize: "40px 40px",
            WebkitMaskImage:
              "radial-gradient(ellipse 70% 55% at 50% 30%, #000 20%, transparent 75%)",
            maskImage: "radial-gradient(ellipse 70% 55% at 50% 30%, #000 20%, transparent 75%)",
          }}
        ></div>
        <div
          className="glow g1"
          style={{
            top: "-160px",
            left: "50%",
            marginLeft: "-300px",
            height: "380px",
            width: "420px",
          }}
        ></div>
        <div
          className="glow g2"
          style={{
            top: "-128px",
            left: "50%",
            marginLeft: "-60px",
            height: "340px",
            width: "380px",
          }}
        ></div>
        <div
          className="wrap"
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            padding: "0 20px",
            textAlign: "center",
          }}
        >
          <h1
            className="d"
            style={{
              marginTop: "0",
              fontSize: "34px",
              lineHeight: "1.1",
              fontWeight: "800",
              letterSpacing: "-0.03em",
            }}
          >
            Sua operação organizada e seus hóspedes{" "}
            <span className="shim">conduzidos de ponta a ponta.</span>
          </h1>
          <p
            style={{ marginTop: "14px", fontSize: "15.5px", lineHeight: "1.55", color: "#b7b1a9" }}
          >
            A IA atende o hóspede com o histórico real de cada imóvel, e sua equipe segue tudo no
            mesmo fluxo.
          </p>
          <div
            style={{
              marginTop: "22px",
              display: "flex",
              width: "100%",
              flexDirection: "column",
              gap: "10px",
            }}
          >
            <Link to="/auth" search={{ next: "/admin" } as never} className="cta">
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
            <a href="#contato" className="cta2">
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
          <p className="mu" style={{ marginTop: "12px", fontSize: "12.5px", lineHeight: "1.5" }}>
            Cadastre o cartão sem ser cobrado. Garantia de reembolso em até 7 dias.
          </p>
          <div style={{ position: "relative", width: "350px", margin: "40px auto 0" }}>
            <div
              className="glow g1"
              style={{ top: "-60px", left: "-80px", width: "300px", height: "260px" }}
            ></div>
            <div className="win">
              <div className="bar">
                <i></i>
                <i></i>
                <i></i>
                <span
                  className="mu"
                  style={{ marginLeft: "8px", fontSize: "12px", fontWeight: "600" }}
                >
                  Operação do dia
                </span>
              </div>
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "10px",
                  padding: "14px 14px 64px",
                }}
              >
                <div className="kc">
                  <p className="d" style={{ fontSize: "13px", fontWeight: "700" }}>
                    Casa da Praia 02
                  </p>
                  <p className="mu" style={{ fontSize: "12px" }}>
                    Check-in hoje · 14:00
                  </p>
                  <span className="chip c-ok">Confirmado</span>
                </div>
              </div>
              <div className="sweep"></div>
            </div>
            <div
              className="glass float"
              style={{
                position: "relative",
                textAlign: "left",
                margin: "-52px 0 0 30px",
                width: "304px",
                borderRadius: "22px",
                padding: "12px",
                boxShadow: "0 30px 70px -30px rgba(0,0,0,.8)",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  paddingBottom: "8px",
                  borderBottom: "1px solid rgba(255,255,255,.08)",
                }}
              >
                <span
                  className="icobox"
                  style={{ width: "26px", height: "26px", borderRadius: "9px" }}
                >
                  <svg
                    aria-hidden="true"
                    className=""
                    width="13"
                    height="13"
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
                <p className="d" style={{ fontSize: "13px", fontWeight: "700" }}>
                  Guia · IA conduz o hóspede
                </p>
              </div>
              <div
                style={{ display: "flex", flexDirection: "column", gap: "8px", paddingTop: "10px" }}
              >
                <div className="bub b-g">Qual é a senha do Wi-Fi?</div>
                <div className="bub b-a">
                  O Wi-Fi e o código do portão já estão liberados no seu guia, na aba Acesso.
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
      <div className="wrap" style={{ marginTop: "56px", padding: "0 20px" }}>
        <div className="strip" style={{ gridTemplateColumns: "1fr 1fr" }}>
          <div className="line"></div>
          <div className="bb" style={{ padding: "18px 8px" }}>
            <p className="d" style={{ fontSize: "16px", fontWeight: "700" }}>
              Guia por imóvel
            </p>
            <p className="mu" style={{ marginTop: "3px", fontSize: "12px" }}>
              Link e QR code próprios
            </p>
          </div>
          <div className="bl bb" style={{ padding: "18px 8px" }}>
            <p className="d" style={{ fontSize: "16px", fontWeight: "700" }}>
              PT + EN
            </p>
            <p className="mu" style={{ marginTop: "3px", fontSize: "12px" }}>
              Guia e IA bilíngues
            </p>
          </div>
          <div className="" style={{ padding: "18px 8px" }}>
            <p className="d" style={{ fontSize: "16px", fontWeight: "700" }}>
              Airbnb
            </p>
            <p className="mu" style={{ marginTop: "3px", fontSize: "12px" }}>
              Importação automática dos anúncios
            </p>
          </div>
          <div className="bl" style={{ padding: "18px 8px" }}>
            <p className="d" style={{ fontSize: "16px", fontWeight: "700" }}>
              Equipe junta
            </p>
            <p className="mu" style={{ marginTop: "3px", fontSize: "12px" }}>
              Limpeza, manutenção e atendimento
            </p>
          </div>
        </div>
      </div>
      <section id="gargalo" style={{ position: "relative", paddingTop: "72px" }}>
        <div className="wrap" style={{ padding: "0 20px" }}>
          <div className="sh">
            <h2
              style={{
                marginTop: "0",
                fontSize: "32px",
                lineHeight: "1.12",
                letterSpacing: "-0.025em",
              }}
            >
              Do improviso a uma operação que roda sozinha.
            </h2>
          </div>
          <div style={{ display: "grid", gap: "12px", marginTop: "28px" }}>
            <div
              style={{
                borderRadius: "20px",
                border: "1px solid rgba(255,255,255,.08)",
                background: "rgba(255,255,255,.025)",
                padding: "20px",
              }}
            >
              <p className="lbl-up" style={{ color: "#c98c8c" }}>
                Antes
              </p>
              <p className="d" style={{ marginTop: "6px", fontSize: "18px", fontWeight: "700" }}>
                Operação no improviso
              </p>
              <ul
                style={{ marginTop: "16px", display: "flex", flexDirection: "column", gap: "12px" }}
              >
                <li style={{ display: "flex", gap: "12px", alignItems: "flex-start" }}>
                  <span
                    style={{
                      display: "grid",
                      placeItems: "center",
                      flexShrink: "0",
                      width: "24px",
                      height: "24px",
                      borderRadius: "999px",
                      background: "rgba(201,140,140,.12)",
                      color: "#c98c8c",
                    }}
                  >
                    <svg
                      aria-hidden="true"
                      className=""
                      width="13"
                      height="13"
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
                  <span style={{ fontSize: "14px", lineHeight: "1.45", color: "#a9a39b" }}>
                    Perguntas repetidas conduzidas uma a uma, a qualquer hora
                  </span>
                </li>
                <li style={{ display: "flex", gap: "12px", alignItems: "flex-start" }}>
                  <span
                    style={{
                      display: "grid",
                      placeItems: "center",
                      flexShrink: "0",
                      width: "24px",
                      height: "24px",
                      borderRadius: "999px",
                      background: "rgba(201,140,140,.12)",
                      color: "#c98c8c",
                    }}
                  >
                    <svg
                      aria-hidden="true"
                      className=""
                      width="13"
                      height="13"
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
                  <span style={{ fontSize: "14px", lineHeight: "1.45", color: "#a9a39b" }}>
                    A equipe pergunta no grupo o que fazer em cada imóvel
                  </span>
                </li>
                <li style={{ display: "flex", gap: "12px", alignItems: "flex-start" }}>
                  <span
                    style={{
                      display: "grid",
                      placeItems: "center",
                      flexShrink: "0",
                      width: "24px",
                      height: "24px",
                      borderRadius: "999px",
                      background: "rgba(201,140,140,.12)",
                      color: "#c98c8c",
                    }}
                  >
                    <svg
                      aria-hidden="true"
                      className=""
                      width="13"
                      height="13"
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
                  <span style={{ fontSize: "14px", lineHeight: "1.45", color: "#a9a39b" }}>
                    Inventário, fornecedores e ocorrências espalhados em planilhas
                  </span>
                </li>
              </ul>
            </div>
            <div className="ringwrap">
              <div className="ringclip">
                <div className="ring"></div>
              </div>
              <div className="ringin" style={{ padding: "20px", borderRadius: "22.5px" }}>
                <p className="lbl-up" style={{ color: "#e97bd6" }}>
                  Depois
                </p>
                <p className="d" style={{ marginTop: "6px", fontSize: "18px", fontWeight: "700" }}>
                  Operação com o ConciergeIA
                </p>
                <ul
                  style={{
                    marginTop: "16px",
                    display: "flex",
                    flexDirection: "column",
                    gap: "12px",
                  }}
                >
                  <li style={{ display: "flex", gap: "12px", alignItems: "flex-start" }}>
                    <span
                      style={{
                        display: "grid",
                        placeItems: "center",
                        flexShrink: "0",
                        width: "24px",
                        height: "24px",
                        borderRadius: "999px",
                        background: "rgba(226,79,201,.14)",
                        color: "#e97bd6",
                      }}
                    >
                      <svg
                        aria-hidden="true"
                        className=""
                        width="13"
                        height="13"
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
                    <span style={{ fontSize: "14px", lineHeight: "1.45", color: "#f6f3ef" }}>
                      A IA conduz o hóspede na hora, em português e inglês
                    </span>
                  </li>
                  <li style={{ display: "flex", gap: "12px", alignItems: "flex-start" }}>
                    <span
                      style={{
                        display: "grid",
                        placeItems: "center",
                        flexShrink: "0",
                        width: "24px",
                        height: "24px",
                        borderRadius: "999px",
                        background: "rgba(226,79,201,.14)",
                        color: "#e97bd6",
                      }}
                    >
                      <svg
                        aria-hidden="true"
                        className=""
                        width="13"
                        height="13"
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
                    <span style={{ fontSize: "14px", lineHeight: "1.45", color: "#f6f3ef" }}>
                      Cada pessoa vê o que precisa fazer em cada imóvel, e quando
                    </span>
                  </li>
                  <li style={{ display: "flex", gap: "12px", alignItems: "flex-start" }}>
                    <span
                      style={{
                        display: "grid",
                        placeItems: "center",
                        flexShrink: "0",
                        width: "24px",
                        height: "24px",
                        borderRadius: "999px",
                        background: "rgba(226,79,201,.14)",
                        color: "#e97bd6",
                      }}
                    >
                      <svg
                        aria-hidden="true"
                        className=""
                        width="13"
                        height="13"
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
                    <span style={{ fontSize: "14px", lineHeight: "1.45", color: "#f6f3ef" }}>
                      Histórico de cada imóvel em um só registro, sempre atualizado
                    </span>
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      </section>
      <section id="como" style={{ position: "relative", paddingTop: "72px" }}>
        <div className="wrap" style={{ padding: "0 20px" }}>
          <div className="sh">
            <h2
              style={{
                marginTop: "0",
                fontSize: "32px",
                lineHeight: "1.12",
                letterSpacing: "-0.025em",
              }}
            >
              Três passos, sem projeto de implantação.
            </h2>
          </div>
          <div
            style={{
              position: "relative",
              marginTop: "28px",
              display: "flex",
              flexDirection: "column",
              gap: "10px",
            }}
          >
            <div
              style={{
                pointerEvents: "none",
                position: "absolute",
                top: "36px",
                bottom: "56px",
                left: "36px",
                zIndex: "1",
                width: "1px",
                background: "linear-gradient(180deg, rgba(139,43,226,.6), rgba(232,45,174,.6))",
              }}
            >
              <span
                className="travel"
                style={{
                  left: "-3px",
                  marginTop: "-45px",
                  height: "90px",
                  width: "7px",
                  animation: "lpx-travel-y 4.5s cubic-bezier(.6,0,.4,1) infinite",
                }}
              ></span>
            </div>
            <div className="card" style={{ display: "flex", gap: "14px", padding: "16px" }}>
              <span style={{ position: "relative", zIndex: "2" }}>
                <span className="num o" style={{ width: "40px", height: "40px", fontSize: "14px" }}>
                  01
                </span>
              </span>
              <div style={{ minWidth: "0" }}>
                <h3 className="d" style={{ fontSize: "17px", fontWeight: "700" }}>
                  Conecte
                </h3>
                <p
                  className="mu"
                  style={{ marginTop: "4px", fontSize: "13.5px", lineHeight: "1.5" }}
                >
                  Importe os anúncios do Airbnb automaticamente, ou cadastre os imóveis à mão. A
                  importação é opcional.
                </p>
              </div>
            </div>
            <div className="card" style={{ display: "flex", gap: "14px", padding: "16px" }}>
              <span style={{ position: "relative", zIndex: "2" }}>
                <span className="num o" style={{ width: "40px", height: "40px", fontSize: "14px" }}>
                  02
                </span>
              </span>
              <div style={{ minWidth: "0" }}>
                <h3 className="d" style={{ fontSize: "17px", fontWeight: "700" }}>
                  Configure
                </h3>
                <p
                  className="mu"
                  style={{ marginTop: "4px", fontSize: "13.5px", lineHeight: "1.5" }}
                >
                  Preencha o guia de cada imóvel, convide a equipe e defina o que cada pessoa pode
                  ver e fazer.
                </p>
              </div>
            </div>
            <div className="card" style={{ display: "flex", gap: "14px", padding: "16px" }}>
              <span style={{ position: "relative", zIndex: "2" }}>
                <span className="num l" style={{ width: "40px", height: "40px", fontSize: "14px" }}>
                  03
                </span>
              </span>
              <div style={{ minWidth: "0" }}>
                <h3 className="d" style={{ fontSize: "17px", fontWeight: "700" }}>
                  Automatize
                </h3>
                <p
                  className="mu"
                  style={{ marginTop: "4px", fontSize: "13.5px", lineHeight: "1.5" }}
                >
                  A IA atende o hóspede com o histórico do imóvel, e a equipe segue as tarefas no
                  mesmo fluxo.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>
      <section id="recursos" style={{ position: "relative", paddingTop: "72px" }}>
        <div className="wrap" style={{ padding: "0 20px" }}>
          <div className="sh">
            <h2
              style={{
                marginTop: "0",
                fontSize: "32px",
                lineHeight: "1.12",
                letterSpacing: "-0.025em",
              }}
            >
              Cada recurso resolve uma parte do seu dia.
            </h2>
          </div>
          <div className="card" style={{ marginTop: "28px", padding: "20px" }}>
            <h3
              className="d"
              style={{
                marginTop: "0",
                fontSize: "21px",
                fontWeight: "700",
                lineHeight: "1.15",
                letterSpacing: "-0.02em",
              }}
            >
              Hóspede conduzido de ponta a ponta, sem plantão.
            </h3>
            <p className="mu" style={{ marginTop: "8px", fontSize: "14px", lineHeight: "1.5" }}>
              A IA conhece cada imóvel e atende em português e inglês, a qualquer hora.
            </p>
            <ul style={{ marginTop: "14px", display: "flex", flexDirection: "column", gap: "9px" }}>
              <li style={{ display: "flex", gap: "10px", alignItems: "center" }}>
                <span
                  className="icobox"
                  style={{ width: "28px", height: "28px", flexShrink: "0", borderRadius: "9px" }}
                >
                  <svg
                    aria-hidden="true"
                    className=""
                    width="14"
                    height="14"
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
                <span style={{ fontSize: "13.5px", color: "#d9d4ce" }}>
                  Guia digital por imóvel, com link e QR code
                </span>
              </li>
              <li style={{ display: "flex", gap: "10px", alignItems: "center" }}>
                <span
                  className="icobox"
                  style={{ width: "28px", height: "28px", flexShrink: "0", borderRadius: "9px" }}
                >
                  <svg
                    aria-hidden="true"
                    className=""
                    width="14"
                    height="14"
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
                <span style={{ fontSize: "13.5px", color: "#d9d4ce" }}>
                  Wi-Fi, portão e fechadura protegidos
                </span>
              </li>
              <li style={{ display: "flex", gap: "10px", alignItems: "center" }}>
                <span
                  className="icobox"
                  style={{ width: "28px", height: "28px", flexShrink: "0", borderRadius: "9px" }}
                >
                  <svg
                    aria-hidden="true"
                    className=""
                    width="14"
                    height="14"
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
                <span style={{ fontSize: "13.5px", color: "#d9d4ce" }}>
                  Dicas da cidade perto de cada imóvel
                </span>
              </li>
            </ul>
          </div>
          <div className="card" style={{ marginTop: "12px", padding: "20px" }}>
            <h3
              className="d"
              style={{
                marginTop: "0",
                fontSize: "21px",
                fontWeight: "700",
                lineHeight: "1.15",
                letterSpacing: "-0.02em",
              }}
            >
              Equipe alinhada, sem grupos de WhatsApp.
            </h3>
            <p className="mu" style={{ marginTop: "8px", fontSize: "14px", lineHeight: "1.5" }}>
              Limpeza, manutenção e atendimento no mesmo fluxo, com tarefas por pessoa.
            </p>
            <ul style={{ marginTop: "14px", display: "flex", flexDirection: "column", gap: "9px" }}>
              <li style={{ display: "flex", gap: "10px", alignItems: "center" }}>
                <span
                  className="icobox"
                  style={{ width: "28px", height: "28px", flexShrink: "0", borderRadius: "9px" }}
                >
                  <svg
                    aria-hidden="true"
                    className=""
                    width="14"
                    height="14"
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
                <span style={{ fontSize: "13.5px", color: "#d9d4ce" }}>
                  Kanban e calendário da operação
                </span>
              </li>
              <li style={{ display: "flex", gap: "10px", alignItems: "center" }}>
                <span
                  className="icobox"
                  style={{ width: "28px", height: "28px", flexShrink: "0", borderRadius: "9px" }}
                >
                  <svg
                    aria-hidden="true"
                    className=""
                    width="14"
                    height="14"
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
                <span style={{ fontSize: "13.5px", color: "#d9d4ce" }}>
                  Limpezas com etapas e aprovação
                </span>
              </li>
              <li style={{ display: "flex", gap: "10px", alignItems: "center" }}>
                <span
                  className="icobox"
                  style={{ width: "28px", height: "28px", flexShrink: "0", borderRadius: "9px" }}
                >
                  <svg
                    aria-hidden="true"
                    className=""
                    width="14"
                    height="14"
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
                <span style={{ fontSize: "13.5px", color: "#d9d4ce" }}>
                  Equipe com permissões por pessoa
                </span>
              </li>
            </ul>
          </div>
          <div className="card" style={{ marginTop: "12px", padding: "20px" }}>
            <h3
              className="d"
              style={{
                marginTop: "0",
                fontSize: "21px",
                fontWeight: "700",
                lineHeight: "1.15",
                letterSpacing: "-0.02em",
              }}
            >
              Imóveis e proprietários em um só lugar.
            </h3>
            <p className="mu" style={{ marginTop: "8px", fontSize: "14px", lineHeight: "1.5" }}>
              Importe do Airbnb ou cadastre à mão e acompanhe cada unidade.
            </p>
            <ul style={{ marginTop: "14px", display: "flex", flexDirection: "column", gap: "9px" }}>
              <li style={{ display: "flex", gap: "10px", alignItems: "center" }}>
                <span
                  className="icobox"
                  style={{ width: "28px", height: "28px", flexShrink: "0", borderRadius: "9px" }}
                >
                  <svg
                    aria-hidden="true"
                    className=""
                    width="14"
                    height="14"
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
                <span style={{ fontSize: "13.5px", color: "#d9d4ce" }}>
                  Vários imóveis e proprietários, visão completa
                </span>
              </li>
              <li style={{ display: "flex", gap: "10px", alignItems: "center" }}>
                <span
                  className="icobox"
                  style={{ width: "28px", height: "28px", flexShrink: "0", borderRadius: "9px" }}
                >
                  <svg
                    aria-hidden="true"
                    className=""
                    width="14"
                    height="14"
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
                <span style={{ fontSize: "13.5px", color: "#d9d4ce" }}>
                  Importação automática do Airbnb (opcional)
                </span>
              </li>
              <li style={{ display: "flex", gap: "10px", alignItems: "center" }}>
                <span
                  className="icobox"
                  style={{ width: "28px", height: "28px", flexShrink: "0", borderRadius: "9px" }}
                >
                  <svg
                    aria-hidden="true"
                    className=""
                    width="14"
                    height="14"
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
                <span style={{ fontSize: "13.5px", color: "#d9d4ce" }}>
                  Histórico e inventário sempre atualizados
                </span>
              </li>
            </ul>
          </div>
        </div>
      </section>
      <section id="encaixe" style={{ position: "relative", paddingTop: "72px" }}>
        <div className="wrap" style={{ padding: "0 20px" }}>
          <div className="sh">
            <h2
              style={{
                marginTop: "0",
                fontSize: "32px",
                lineHeight: "1.12",
                letterSpacing: "-0.025em",
              }}
            >
              Substitui o que está solto.
            </h2>
          </div>
          <div style={{ marginTop: "28px", display: "flex", flexDirection: "column", gap: "10px" }}>
            <div className="card" style={{ padding: "14px 16px" }}>
              <p
                className="mu"
                style={{
                  fontSize: "13px",
                  textDecoration: "line-through",
                  textDecorationColor: "rgba(201,140,140,.5)",
                }}
              >
                Planilhas de imóveis e inventário
              </p>
              <p
                style={{
                  marginTop: "6px",
                  display: "flex",
                  gap: "8px",
                  alignItems: "center",
                  fontSize: "14.5px",
                  fontWeight: "700",
                }}
              >
                <span style={{ color: "#e97bd6", display: "inline-flex" }}>
                  <svg
                    aria-hidden="true"
                    className=""
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M5 12h14"></path>
                    <path d="m12 5 7 7-7 7"></path>
                  </svg>
                </span>
                Registros e histórico por imóvel
              </p>
            </div>
            <div className="card" style={{ padding: "14px 16px" }}>
              <p
                className="mu"
                style={{
                  fontSize: "13px",
                  textDecoration: "line-through",
                  textDecorationColor: "rgba(201,140,140,.5)",
                }}
              >
                Grupos de WhatsApp com a equipe
              </p>
              <p
                style={{
                  marginTop: "6px",
                  display: "flex",
                  gap: "8px",
                  alignItems: "center",
                  fontSize: "14.5px",
                  fontWeight: "700",
                }}
              >
                <span style={{ color: "#e97bd6", display: "inline-flex" }}>
                  <svg
                    aria-hidden="true"
                    className=""
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M5 12h14"></path>
                    <path d="m12 5 7 7-7 7"></path>
                  </svg>
                </span>
                Tarefas, Kanban e calendário no mesmo fluxo
              </p>
            </div>
            <div className="card" style={{ padding: "14px 16px" }}>
              <p
                className="mu"
                style={{
                  fontSize: "13px",
                  textDecoration: "line-through",
                  textDecorationColor: "rgba(201,140,140,.5)",
                }}
              >
                Respostas copiadas e coladas ao hóspede
              </p>
              <p
                style={{
                  marginTop: "6px",
                  display: "flex",
                  gap: "8px",
                  alignItems: "center",
                  fontSize: "14.5px",
                  fontWeight: "700",
                }}
              >
                <span style={{ color: "#e97bd6", display: "inline-flex" }}>
                  <svg
                    aria-hidden="true"
                    className=""
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M5 12h14"></path>
                    <path d="m12 5 7 7-7 7"></path>
                  </svg>
                </span>
                IA com a base de conhecimento do imóvel
              </p>
            </div>
            <div className="card" style={{ padding: "14px 16px" }}>
              <p
                className="mu"
                style={{
                  fontSize: "13px",
                  textDecoration: "line-through",
                  textDecorationColor: "rgba(201,140,140,.5)",
                }}
              >
                PDFs e links soltos do guia
              </p>
              <p
                style={{
                  marginTop: "6px",
                  display: "flex",
                  gap: "8px",
                  alignItems: "center",
                  fontSize: "14.5px",
                  fontWeight: "700",
                }}
              >
                <span style={{ color: "#e97bd6", display: "inline-flex" }}>
                  <svg
                    aria-hidden="true"
                    className=""
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M5 12h14"></path>
                    <path d="m12 5 7 7-7 7"></path>
                  </svg>
                </span>
                Guia digital com link e QR code próprios
              </p>
            </div>
            <div
              className="glass"
              style={{
                display: "flex",
                alignItems: "center",
                gap: "12px",
                borderRadius: "20px",
                padding: "16px",
              }}
            >
              <span
                className="icobox"
                style={{ width: "40px", height: "40px", flexShrink: "0", borderRadius: "12px" }}
              >
                <svg
                  aria-hidden="true"
                  className=""
                  width="19"
                  height="19"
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
                <p className="d" style={{ fontSize: "15px", fontWeight: "700" }}>
                  Airbnb: importação automática
                </p>
                <p
                  className="mu"
                  style={{ marginTop: "2px", fontSize: "12.5px", lineHeight: "1.4" }}
                >
                  Opcional. Sem Airbnb, cadastre tudo à mão.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>
      <section id="planos" style={{ position: "relative", paddingTop: "72px" }}>
        <div className="wrap" style={{ padding: "0 20px" }}>
          <div className="sh">
            <h2
              style={{
                marginTop: "0",
                fontSize: "32px",
                lineHeight: "1.12",
                letterSpacing: "-0.025em",
              }}
            >
              Um plano, tudo incluso.
            </h2>
            <p className="ds" style={{ marginTop: "14px", fontSize: "15px" }}>
              Quanto mais imóveis, menor o valor de cada um.
            </p>
          </div>
          <div style={{ marginTop: "28px", display: "grid", gap: "14px" }}>
            <div className="ringwrap">
              <div className="ringclip">
                <div className="ring"></div>
              </div>
              <div className="ringin" style={{ padding: "24px 20px" }}>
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
                    marginTop: "10px",
                    display: "flex",
                    alignItems: "baseline",
                    gap: "6px",
                    flexWrap: "wrap",
                  }}
                >
                  <span
                    className="mu"
                    style={{ fontSize: "14px", display: "block", width: "100%", textAlign: "left" }}
                  >
                    A partir de
                  </span>
                  <span
                    className="d"
                    style={{ fontSize: "38px", fontWeight: "700", letterSpacing: "-0.02em" }}
                  >
                    R$ 88
                  </span>
                  <span className="mu" style={{ fontSize: "14px" }}>
                    /imóvel ativo
                  </span>
                </p>
                <p className="mu" style={{ marginTop: "6px", fontSize: "13px", lineHeight: "1.5" }}>
                  Você cadastra o cartão sem ser cobrado. A cobrança começa quando o seu primeiro
                  imóvel é ativado.
                </p>
                <div
                  style={{ margin: "16px 0", height: "1px", background: "rgba(255,255,255,.08)" }}
                ></div>
                <ul
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "9px",
                    fontSize: "13.5px",
                    color: "#d9d4ce",
                  }}
                >
                  <li style={{ display: "flex", gap: "10px" }}>
                    <svg
                      aria-hidden="true"
                      className="chk"
                      width="17"
                      height="17"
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
                      width="17"
                      height="17"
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
                      width="17"
                      height="17"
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
                      width="17"
                      height="17"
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
                      width="17"
                      height="17"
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
                      width="17"
                      height="17"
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
                      width="17"
                      height="17"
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
                  style={{ marginTop: "20px" }}
                >
                  Começar agora
                </Link>
                <a
                  href="#contato"
                  style={{
                    marginTop: "12px",
                    textAlign: "center",
                    fontSize: "13.5px",
                    fontWeight: "700",
                    color: "#e97bd6",
                  }}
                >
                  Prefere conversar? Agendar diagnóstico
                </a>
              </div>
            </div>
            <div className="bands" style={{ padding: "20px" }}>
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
              <ul style={{ marginTop: "8px", display: "flex", flexDirection: "column" }}>
                <li className="band" style={{ padding: "11px 0" }}>
                  <div style={{ minWidth: "0", flex: "1" }}>
                    <div style={{ fontSize: "14px", fontWeight: "700", color: "#f6f3ef" }}>
                      1 a 29 imóveis
                    </div>
                    <div className="mu" style={{ marginTop: "1px", fontSize: "12px" }}>
                      Mínimo de 3 imóveis · R$ 477/mês
                    </div>
                  </div>
                  <span className="price" style={{ fontSize: "20px" }}>
                    R$ 159
                  </span>
                </li>
                <li className="band" style={{ padding: "11px 0" }}>
                  <div style={{ minWidth: "0", flex: "1" }}>
                    <div style={{ fontSize: "14px", fontWeight: "700", color: "#f6f3ef" }}>
                      30 a 39 imóveis
                    </div>
                    <div className="mu" style={{ marginTop: "1px", fontSize: "12px" }}>
                      20% de desconto
                    </div>
                  </div>
                  <span className="price" style={{ fontSize: "20px" }}>
                    R$ 127
                  </span>
                </li>
                <li className="band" style={{ padding: "11px 0" }}>
                  <div style={{ minWidth: "0", flex: "1" }}>
                    <div style={{ fontSize: "14px", fontWeight: "700", color: "#f6f3ef" }}>
                      40 a 49 imóveis
                    </div>
                    <div className="mu" style={{ marginTop: "1px", fontSize: "12px" }}>
                      18% de desconto
                    </div>
                  </div>
                  <span className="price" style={{ fontSize: "20px" }}>
                    R$ 104
                  </span>
                </li>
                <li className="band" style={{ padding: "11px 0" }}>
                  <div style={{ minWidth: "0", flex: "1" }}>
                    <div style={{ fontSize: "14px", fontWeight: "700", color: "#f6f3ef" }}>
                      50 imóveis ou mais
                    </div>
                    <div className="mu" style={{ marginTop: "1px", fontSize: "12px" }}>
                      15% de desconto
                    </div>
                  </div>
                  <span className="price" style={{ fontSize: "20px" }}>
                    R$ 88
                  </span>
                </li>
              </ul>
              <p className="mu" style={{ marginTop: "10px", fontSize: "12px", lineHeight: "1.5" }}>
                Vencimento todo dia 25. Na contratação você paga só os dias até o dia 25. Cartão de
                crédito obrigatório no cadastro.
              </p>
            </div>
          </div>
          <div
            style={{
              marginTop: "16px",
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "center",
              gap: "8px",
            }}
          >
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                borderRadius: "999px",
                border: "1px solid rgba(255,255,255,.1)",
                background: "rgba(255,255,255,.04)",
                padding: "6px 11px",
                fontSize: "12px",
                fontWeight: "600",
                color: "#d9d4ce",
              }}
            >
              <svg
                aria-hidden="true"
                className="chk"
                width="13"
                height="13"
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
                gap: "6px",
                borderRadius: "999px",
                border: "1px solid rgba(255,255,255,.1)",
                background: "rgba(255,255,255,.04)",
                padding: "6px 11px",
                fontSize: "12px",
                fontWeight: "600",
                color: "#d9d4ce",
              }}
            >
              <svg
                aria-hidden="true"
                className="chk"
                width="13"
                height="13"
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
              Reembolso em até 7 dias
            </span>
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                borderRadius: "999px",
                border: "1px solid rgba(255,255,255,.1)",
                background: "rgba(255,255,255,.04)",
                padding: "6px 11px",
                fontSize: "12px",
                fontWeight: "600",
                color: "#d9d4ce",
              }}
            >
              <svg
                aria-hidden="true"
                className="chk"
                width="13"
                height="13"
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
      <section id="faq" className="faq" style={{ marginTop: "72px", padding: "48px 0" }}>
        <div className="dots"></div>
        <div className="wrap" style={{ padding: "0 20px" }}>
          <div className="sh">
            <h2
              style={{
                marginTop: "0",
                fontSize: "32px",
                lineHeight: "1.12",
                letterSpacing: "-0.025em",
              }}
            >
              Perguntas frequentes
            </h2>
          </div>
          <div style={{ marginTop: "24px", display: "grid", gap: "8px" }}>
            <div className="fq open" style={{ borderRadius: "14px", padding: "16px 18px" }}>
              <div className="q" style={{ fontSize: "15px" }}>
                <span>Os dados são seguros?</span>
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
              <p className="mu" style={{ marginTop: "8px", fontSize: "13.5px", lineHeight: "1.5" }}>
                Sim. Wi-Fi, portão e fechadura só são liberados para quem informa uma reserva ativa
                ou o PIN do imóvel. A sessão bloqueia por inatividade e os dados pessoais são
                protegidos.
              </p>
            </div>
            <div className="fq" style={{ borderRadius: "14px", padding: "16px 18px" }}>
              <div className="q" style={{ fontSize: "15px" }}>
                <span>Quanto tempo leva para começar?</span>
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
            <div className="fq" style={{ borderRadius: "14px", padding: "16px 18px" }}>
              <div className="q" style={{ fontSize: "15px" }}>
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
            <div className="fq" style={{ borderRadius: "14px", padding: "16px 18px" }}>
              <div className="q" style={{ fontSize: "15px" }}>
                <span>O hóspede precisa baixar um app?</span>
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
            <div className="fq" style={{ borderRadius: "14px", padding: "16px 18px" }}>
              <div className="q" style={{ fontSize: "15px" }}>
                <span>Existe fidelidade?</span>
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
            <div className="fq" style={{ borderRadius: "14px", padding: "16px 18px" }}>
              <div className="q" style={{ fontSize: "15px" }}>
                <span>Minha equipe usa junto?</span>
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
      <section id="contato" style={{ position: "relative", paddingTop: "72px" }}>
        <div className="wrap" style={{ padding: "0 20px" }}>
          <div className="lead" style={{ gridTemplateColumns: "1fr", borderRadius: "28px" }}>
            <div className="lead-brand" style={{ padding: "26px 22px" }}>
              <div
                className="circ"
                style={{
                  right: "-100px",
                  bottom: "-120px",
                  width: "260px",
                  height: "260px",
                  background:
                    "radial-gradient(closest-side, rgba(232,45,174,.55), rgba(232,45,174,0))",
                  animation: "lpx-drift 14s ease-in-out infinite",
                }}
              ></div>
              <div
                className="circ"
                style={{
                  top: "-90px",
                  right: "-90px",
                  width: "220px",
                  height: "220px",
                  border: "1px solid rgba(255,255,255,.1)",
                }}
              ></div>
              <p
                style={{
                  position: "relative",
                  fontSize: "11px",
                  fontWeight: "700",
                  textTransform: "uppercase",
                  letterSpacing: "0.24em",
                  color: "#f0a6e4",
                }}
              >
                Próximo passo
              </p>
              <h2
                className="d"
                style={{
                  position: "relative",
                  marginTop: "10px",
                  fontSize: "26px",
                  fontWeight: "700",
                  lineHeight: "1.12",
                  letterSpacing: "-0.025em",
                }}
              >
                Operação organizada e hóspede conduzido de ponta a ponta.
              </h2>
              <ul
                style={{
                  position: "relative",
                  marginTop: "14px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "8px",
                  fontSize: "13.5px",
                  color: "#e6dde8",
                }}
              >
                <li style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                  <span className="okdot" style={{ width: "22px", height: "22px" }}>
                    <svg
                      aria-hidden="true"
                      className=""
                      width="12"
                      height="12"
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
                <li style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                  <span className="okdot" style={{ width: "22px", height: "22px" }}>
                    <svg
                      aria-hidden="true"
                      className=""
                      width="12"
                      height="12"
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
                <li style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                  <span className="okdot" style={{ width: "22px", height: "22px" }}>
                    <svg
                      aria-hidden="true"
                      className=""
                      width="12"
                      height="12"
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
            <div className="lead-form" style={{ padding: "22px 20px 24px" }}>
              <LeadFormFields layout="c" />
            </div>
          </div>
        </div>
      </section>
      <footer className="ft" style={{ marginTop: "72px" }}>
        <div className="wrap" style={{ padding: "28px 20px 24px" }}>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: "14px",
              textAlign: "center",
            }}
          >
            <a href="#topo" className="brand">
              <img src={LOGO} alt="ConciergeIA" />
              <span>ConciergeIA</span>
            </a>
            <nav style={{ display: "grid", width: "100%", rowGap: "9px" }}>
              <Link to="/termos" className="mu" style={{ fontSize: "13.5px" }}>
                Termos de Serviço
              </Link>
              <Link to="/privacidade" className="mu" style={{ fontSize: "13.5px" }}>
                Política de Privacidade
              </Link>
              <Link to="/reembolso" className="mu" style={{ fontSize: "13.5px" }}>
                Política de Reembolso
              </Link>
              <Link to="/confianca" className="mu" style={{ fontSize: "13.5px" }}>
                Confiança
              </Link>
            </nav>
          </div>
          <div
            className="ftbot"
            style={{
              marginTop: "16px",
              flexDirection: "column",
              alignItems: "center",
              gap: "2px",
              textAlign: "center",
              fontSize: "12px",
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
