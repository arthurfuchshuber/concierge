#!/usr/bin/env node
// H5.2 — executor determinístico de mutantes do resolvedor de imagens (ORACULO-H5-2.md rev 2, seção 2).
// Regras: cada troca exige ocorrência ÚNICA do trecho original (0 ou >1 aborta a rodada; mutante não
// aplicado nunca conta como morto); um mutante por vez sobre o arquivo limpo; só a suíte do resolvedor;
// morte só por falha de asserção (erro de compilação/carga é registrado como ERRO, não como morte);
// restauração conferida por sha256; ao fim, `git status` do alvo tem de estar limpo.
// Uso: node tools/h5/mutantes-h5-2.mjs [saida.tsv]
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const ALVO = "src/lib/images/property-image-resolver.server.ts";
const SUITE = "src/lib/images/__tests__/property-image-resolver.test.ts";
const sha = (s) => createHash("sha256").update(s).digest("hex");

/** [id, descrição, [[original, mutado], ...]] */
const MUTANTES = [
  [
    "MH-01",
    "remove a autorização",
    [["if (!(await authorizations.get(req.propertyId)!)) continue;", "if (false) continue;"]],
  ],
  [
    "MH-02",
    "assina antes de autorizar",
    [
      [
        "      if (!(await authorizations.get(req.propertyId)!)) continue;",
        "      await ports.createSignedUrls([String(req.propertyId)], ttl);\n      if (!(await authorizations.get(req.propertyId)!)) continue;",
      ],
    ],
  ],
  [
    "MH-03",
    "aceita contexto não criado pelo servidor",
    [
      [
        "const identity = trustedIdentity(caller);",
        "const identity = trustedIdentity(caller) ?? (caller as unknown as CallerData);",
      ],
    ],
  ],
  [
    "MH-04",
    "admin exige vínculo com o imóvel",
    [
      [
        "return (await ports.hasAdminRole(caller.userId)) === true;",
        "return (await ports.hasAdminRole(caller.userId)) === true && (await ports.userCanAccessProperty(caller.userId, property.id)) === true;",
      ],
    ],
  ],
  [
    "MH-05",
    "papel de admin em cache entre chamadas",
    [
      [
        "return (await ports.hasAdminRole(caller.userId)) === true;",
        "const g = globalThis as { __adm?: Set<string> }; g.__adm ??= new Set(); if (g.__adm.has(caller.userId)) return true; const ok = (await ports.hasAdminRole(caller.userId)) === true; if (ok) g.__adm.add(caller.userId); return ok;",
      ],
    ],
  ],
  [
    "MH-06",
    "admin passa nas telas da equipe",
    [
      [
        "if (property.owner_id === caller.userId) return true;",
        "if (property.owner_id === caller.userId || (await ports.hasAdminRole(caller.userId))) return true;",
      ],
    ],
  ],
  [
    "MH-07",
    "erro de RPC vira autorizado",
    [
      [
        "authorizations.set(req.propertyId, authorize(audience, identity, property, ports));",
        "authorizations.set(req.propertyId, authorize(audience, identity, property, ports).catch(() => true));",
      ],
    ],
  ],
  ["MH-08", "aceita guia não publicado", [["        property.published === true &&\n", ""]]],
  [
    "MH-09",
    "origem por sufixo em vez de igualdade",
    [
      [
        "if (url.origin === supabaseOrigin) {",
        "if (url.hostname.endsWith(new URL(supabaseOrigin).hostname)) {",
      ],
    ],
  ],
  [
    "MH-10",
    "aceita outro bucket na URL antiga",
    [
      [
        "if (!storageMatch || storageMatch[1] !== IMAGE_BUCKET) return null;",
        "if (!storageMatch) return null;",
      ],
    ],
  ],
  [
    "MH-11",
    "aceita outro prefixo de rota",
    [["const STORAGE_PATH_RE = /^\\/storage", "const STORAGE_PATH_RE = /\\/storage"]],
  ],
  [
    "MH-12",
    "não recusa . e ..",
    [
      [
        'if (segments.some((s) => s === "" || s === "." || s === "..")) return null;',
        'if (segments.some((s) => s === "")) return null;',
      ],
    ],
  ],
  [
    "MH-13",
    "não recusa % restante (dupla codificação)",
    [['if (decoded.includes("%") || decoded.includes("\\\\")', 'if (decoded.includes("\\\\")']],
  ],
  [
    "MH-14",
    "reaproveita a URL sign antiga com o token",
    [
      [
        'return path ? { kind: "storage", path } : null;\n  }\n  // Host',
        'return path ? (url.searchParams.has("token") ? { kind: "external", url: value } : { kind: "storage", path }) : null;\n  }\n  // Host',
      ],
    ],
  ],
  [
    "MH-15",
    "esquece o prefixo (dono ou membro ativo)",
    [['if (!owners.has(parsed.path.split("/")[0])) continue;', ""]],
  ],
  [
    "MH-16",
    "só prefixo, sem exigir a referência nas colunas",
    [["if (!referenceBelongsToProperty(parsed, property, ports.supabaseOrigin)) continue;", ""]],
  ],
  [
    "MH-17",
    "deduplica caminho entre imóveis",
    [["pending.map((p) => p.path),", "[...new Set(pending.map((p) => p.path))],"]],
  ],
  [
    "MH-18",
    "falha de um item derruba o lote",
    [
      [
        "  pending.forEach((p, i) => {",
        "  if (signed.some((x) => !x.signedUrl)) return results;\n  pending.forEach((p, i) => {",
      ],
    ],
  ],
  [
    "MH-19",
    "erro do storage devolve a URL crua",
    [
      [
        "    return results; // storage fora do ar",
        '    pending.forEach((p) => { results[p.index] = { url: String(requests[p.index].imageReference), expiresAt: null, kind: "external" }; });\n    return results; // storage fora do ar',
      ],
    ],
  ],
  ["MH-20", "TTL de 1 h para admin", [["  admin_panel: 900,", "  admin_panel: 3600,"]]],
  ["MH-21", "TTL de 60 s para equipe", [["  team: 900,", "  team: 60,"]]],
  [
    "MH-22",
    "staleTime sem folga (≥ validade − 0)",
    [
      [
        "const left = Date.parse(image.expiresAt) - now - CACHE_SAFETY_MS;",
        "const left = Date.parse(image.expiresAt) - now;",
      ],
    ],
  ],
  [
    "MH-23",
    "assina URL externa",
    [
      [
        "results[index] = { url: parsed.url, expiresAt: null, kind: parsed.kind };",
        "pending.push({ index, path: parsed.url });",
      ],
    ],
  ],
  [
    "MH-24",
    "aceita http:/javascript:/data: como externa",
    [['if (url.protocol !== "https:") return null;', 'if (url.protocol === "ftp:") return null;']],
  ],
  [
    "MH-25",
    "aceita og_image (como guia)",
    [
      ['  "integration",\n]);', '  "integration",\n  "og_image",\n]);'],
      ['    case "public_guide": {', '    case "og_image":\n    case "public_guide": {'],
    ],
  ],
  [
    "MH-26",
    "aceita contexto mcp montado pelo chamador",
    [
      [
        "return trustedCallers.get(caller) ?? null;",
        'return trustedCallers.get(caller) ?? ((caller as CallerData).kind === "mcp" ? (caller as CallerData) : null);',
      ],
    ],
  ],
  [
    "MH-27",
    "integration sem credencial validada",
    [
      [
        'if (typeof credentialUserId !== "string" || credentialUserId.length === 0) return null;\n  return trust({ kind: "mcp"',
        'return trust({ kind: "mcp"',
      ],
    ],
  ],
  [
    "MH-28",
    "relógio real em vez do injetado",
    [["const issuedAt = ports.now();", "const issuedAt = Date.now();"]],
  ],
  [
    "MH-31",
    "reaproveita a lista de pastas do 1º imóvel para os demais do lote",
    [
      [
        "        if (!ownersByProperty.has(property.id))",
        "        if (ownersByProperty.size === 0)",
      ],
      [
        "const owners = await ownersByProperty.get(property.id)!;",
        "const owners = await [...ownersByProperty.values()][0];",
      ],
    ],
  ],
  [
    "MH-32",
    "erro da porta vira permissão para o prefixo pedido",
    [
      [
        "const owners = await ownersByProperty.get(property.id)!;",
        'const owners = await ownersByProperty.get(property.id)!.catch(() => new Set([parsed.path.split("/")[0]]));',
      ],
    ],
  ],
  [
    "MH-33",
    "aceita resposta inválida da porta",
    [
      [
        'if (!Array.isArray(members) || members.some((m) => typeof m !== "string" || m.length === 0))',
        "if (false)",
      ],
    ],
  ],
  [
    "MH-34",
    "volta à regra só do dono (ignora membros ativos)",
    [
      [
        "return new Set<string>([property.owner_id, ...members]);",
        "return new Set<string>([property.owner_id]);",
      ],
    ],
  ],
  [
    "MH-35",
    "dono não somado (depende só da porta)",
    [
      [
        "return new Set<string>([property.owner_id, ...members]);",
        "return new Set<string>([...members]);",
      ],
    ],
  ],
  [
    "MH-29",
    "volta ao congelamento raso e à leitura do objeto entregue (comportamento anterior)",
    [
      [
        'onBehalfOf: Object.freeze({ kind: "user", userId: data.onBehalfOf.userId }),',
        'onBehalfOf: { kind: "user", userId: data.onBehalfOf.userId },',
      ],
      [
        "return trustedCallers.get(caller) ?? null;",
        "return trustedCallers.has(caller) ? (caller as CallerData) : null;",
      ],
    ],
  ],
  [
    "MH-30",
    "congelamento raso do onBehalfOf (identidade registrada continua protegida)",
    [
      [
        'onBehalfOf: Object.freeze({ kind: "user", userId: data.onBehalfOf.userId }),',
        'onBehalfOf: { kind: "user", userId: data.onBehalfOf.userId },',
      ],
    ],
  ],
];

function count(hay, needle) {
  if (!needle) return 0;
  let n = 0,
    i = 0;
  while ((i = hay.indexOf(needle, i)) !== -1) {
    n++;
    i += needle.length;
  }
  return n;
}

const original = readFileSync(ALVO, "utf8");
const hashOriginal = sha(original);
const work = mkdtempSync(path.join(tmpdir(), "mut-h5-"));
const linhas = ["id\tdescricao\tocorrencias\tresultado\ttestes_que_falharam"];
let abortar = null;

// Pré-checagem: todas as trocas com ocorrência única ANTES de rodar qualquer mutante.
for (const [id, , trocas] of MUTANTES) {
  for (const [orig] of trocas) {
    const n = count(original, orig);
    if (n !== 1) abortar = `${id}: trecho original com ${n} ocorrências (exige 1)`;
  }
}
if (abortar) {
  console.error(`ABORTADO: ${abortar}`);
  process.exit(2);
}

let vivos = 0,
  erros = 0;
try {
  for (const [id, desc, trocas] of MUTANTES) {
    let mutado = original;
    for (const [orig, novo] of trocas) mutado = mutado.replace(orig, () => novo);
    if (mutado === original) throw new Error(`${id}: troca não alterou o arquivo`);
    writeFileSync(ALVO, mutado);
    const out = path.join(work, `${id}.json`);
    spawnSync("npx", ["vitest", "run", SUITE, "--reporter=json", `--outputFile=${out}`], {
      stdio: "ignore",
      env: { ...process.env, CI: "1" },
    });
    writeFileSync(ALVO, original);
    if (sha(readFileSync(ALVO, "utf8")) !== hashOriginal)
      throw new Error(`${id}: restauração falhou`);
    let res = "ERRO",
      falhas = "";
    try {
      const j = JSON.parse(readFileSync(out, "utf8"));
      const asserts = j.testResults.flatMap((f) => f.assertionResults ?? []);
      const falhou = asserts.filter((a) => a.status === "failed");
      const cargaFalhou = j.testResults.some(
        (f) => f.status === "failed" && (f.assertionResults ?? []).length === 0,
      );
      if (cargaFalhou) res = "ERRO";
      else if (falhou.length > 0) {
        res = "MORTO";
        falhas = falhou
          .map((a) => (a.title.match(/^O-[A-Z]+-\d+(?:\.\.\d+)?/) ?? [a.title])[0])
          .join(",");
      } else res = "VIVO";
    } catch {
      res = "ERRO";
    }
    if (res === "VIVO") vivos++;
    if (res === "ERRO") erros++;
    linhas.push(
      [id, desc, trocas.map(([o]) => count(original, o)).join("+"), res, falhas].join("\t"),
    );
    console.log(`${id}\t${res}\t${falhas}`);
  }
} finally {
  writeFileSync(ALVO, original);
  rmSync(work, { recursive: true, force: true });
}
const sujo = execFileSync("git", ["status", "--porcelain", "--", ALVO], {
  encoding: "utf8",
}).trim();
if (sujo) {
  console.error(`árvore suja após a rodada: ${sujo}`);
  process.exit(3);
}
const tsv = linhas.join("\n") + "\n";
if (process.argv[2]) writeFileSync(process.argv[2], tsv);
console.log(
  `\nmortos ${MUTANTES.length - vivos - erros}/${MUTANTES.length}, vivos ${vivos}, erros ${erros}`,
);
process.exit(vivos + erros === 0 ? 0 : 1);
