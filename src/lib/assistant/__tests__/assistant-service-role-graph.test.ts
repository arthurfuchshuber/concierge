/**
 * OPS-AUTHORITY-360 G6 (Pilar 3.2/3.3 do GOVERNANCE.md): guarda TRANSITIVA do cliente administrativo.
 *
 * O teste de texto (`assistant-governance.test.ts`) só olha os arquivos do Assistente. Aqui lemos o código pela AST do
 * TypeScript (não por expressão regular) e montamos o grafo de SÍMBOLOS alcançáveis a partir do Assistente
 * (servidor): cada declaração de topo (função, `const x = function`, arrow, classe com seus métodos, objeto com seus
 * métodos, `export default`) é um nó; as arestas vêm de toda forma de importação (nomeada, default, namespace `* as`,
 * `import()` desestruturado ou não, reexportação). Exigimos, em lista fechada:
 *  1. o conjunto de módulos alcançáveis que citam `supabaseAdmin` é exatamente o conhecido (módulo novo quebra);
 *  2. nos módulos de EXCEÇÃO, as declarações que usam o cliente administrativo são exatamente as listadas (função
 *     nova com service role quebra, seja `function`, `const x = function`, arrow, método de classe ou de objeto);
 *  3. o conjunto de símbolos COM service role alcançáveis pelo Assistente, por qualquer caminho (inclusive por
 *     funções auxiliares de módulos intermediários), é exatamente o autorizado;
 *  4. de fora de cada módulo de exceção só se chega pelas portas autorizadas (o Assistente nunca alcança
 *     `writeAuditLog`/`countRecentAuditActions` direto: só a interface estreita das exceções (d)/(e));
 *  5. módulo com service role nunca é importado por namespace, default ou `import()` sem desestruturar;
 *  6. o escritor de serviço da reconciliação de estadias não é alcançável por caminho nenhum, e nenhum código
 *     alcançável passa `viewerId`;
 *  7. a interface estreita (d)/(e) só recebe a identidade do contexto autenticado do servidor (`ctx`, `context`
 *     ou o `p` de `finishTurn`), em lista fechada de pontos de chamada;
 *  8. testes negativos: cada forma de contorno conhecida é pega.
 * Mudar qualquer lista exige decisão do titular registrada no Pilar 3 ANTES do código.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "..", "..", "..", "..");
const rel = (p: string) => path.relative(ROOT, p).split(path.sep).join("/");
const abs = (r: string) => path.join(ROOT, r);

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f);
    if (f === "__tests__") return [];
    return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(f) && !/\.test\.tsx?$/.test(f) ? [p] : [];
  });
}

const ROOTS = [
  ...walk(abs("src/lib/assistant")),
  abs("src/lib/assistant-run.server.ts"),
  abs("src/lib/assistant.functions.ts"),
].map(rel);

const ADMIN_CLIENT = "src/integrations/supabase/client.server.ts";
const TOP = "<topo>"; // efeitos de topo do módulo: rodam ao importar

function resolveSpec(from: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith("@/")) base = abs(`src/${spec.slice(2)}`);
  else if (spec.startsWith(".")) base = path.resolve(path.dirname(abs(from)), spec);
  else return null;
  for (const c of [base, `${base}.ts`, `${base}.tsx`, path.join(base, "index.ts")])
    if (existsSync(c) && statSync(c).isFile()) return rel(c);
  return null;
}

// ─────────────────────────────────────────────────────────────── modelo do módulo (AST)
type Use = { target: string; name: string }; // name "*" = qualquer export do módulo
type Mod = {
  file: string;
  text: string;
  decls: Map<string, ts.Node[]>; // declarações de topo (inclui TOP)
  imports: Map<string, { target: string | null; name: string }>; // nome local → origem ("*" namespace)
  localExports: Map<string, string>; // export { a as b } ⇒ b → a
  reExports: Map<string, Use>; // export { a as b } from "x"
  starExports: string[];
  importForms: Array<{ target: string; form: "namespace" | "default" | "dinamico-sem-desestruturar" }>;
};

function bindingNames(n: ts.BindingName): string[] {
  if (ts.isIdentifier(n)) return [n.text];
  return n.elements.flatMap((e) => (ts.isOmittedExpression(e) ? [] : bindingNames(e.name)));
}

function parse(file: string, text: string): Mod {
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const m: Mod = { file, text, decls: new Map(), imports: new Map(), localExports: new Map(), reExports: new Map(), starExports: [], importForms: [] };
  const add = (name: string, node: ts.Node) => m.decls.set(name, [...(m.decls.get(name) ?? []), node]);
  for (const st of sf.statements) {
    if (ts.isImportDeclaration(st)) {
      const target = ts.isStringLiteral(st.moduleSpecifier) ? resolveSpec(file, st.moduleSpecifier.text) : null;
      const c = st.importClause;
      if (!c || c.isTypeOnly) continue;
      if (c.name) {
        m.imports.set(c.name.text, { target, name: "default" });
        if (target) m.importForms.push({ target, form: "default" });
      }
      const nb = c.namedBindings;
      if (nb && ts.isNamespaceImport(nb)) {
        m.imports.set(nb.name.text, { target, name: "*" });
        if (target) m.importForms.push({ target, form: "namespace" });
      } else if (nb)
        for (const el of nb.elements)
          if (!el.isTypeOnly) m.imports.set(el.name.text, { target, name: (el.propertyName ?? el.name).text });
    } else if (ts.isExportDeclaration(st)) {
      if (st.isTypeOnly) continue;
      const target = st.moduleSpecifier && ts.isStringLiteral(st.moduleSpecifier) ? resolveSpec(file, st.moduleSpecifier.text) : null;
      if (!st.exportClause) {
        if (target) m.starExports.push(target);
      } else if (ts.isNamedExports(st.exportClause)) {
        for (const el of st.exportClause.elements) {
          if (el.isTypeOnly) continue;
          const from = (el.propertyName ?? el.name).text;
          if (st.moduleSpecifier) {
            if (target) m.reExports.set(el.name.text, { target, name: from });
          } else m.localExports.set(el.name.text, from);
        }
      } else if (target) m.reExports.set(st.exportClause.name.text, { target, name: "*" });
    } else if (ts.isFunctionDeclaration(st) || ts.isClassDeclaration(st) || ts.isEnumDeclaration(st)) {
      const isDefault = st.modifiers?.some((x) => x.kind === ts.SyntaxKind.DefaultKeyword);
      if (st.name) add(st.name.text, st);
      if (isDefault) add("default", st);
      if (!st.name && !isDefault) add(TOP, st);
    } else if (ts.isVariableStatement(st)) {
      for (const d of st.declarationList.declarations) for (const n of bindingNames(d.name)) add(n, d);
    } else if (ts.isExportAssignment(st)) {
      add("default", st);
    } else if (ts.isInterfaceDeclaration(st) || ts.isTypeAliasDeclaration(st) || ts.isModuleDeclaration(st)) {
      continue; // só tipos
    } else add(TOP, st);
  }
  return m;
}

// ─────────────────────────────────────────────────────────────── análise (grafo de símbolos)
type Edge = { from: string; to: string; via: string }; // "arquivo#nome"
type Call = { file: string; fn: string; arg0: string; origin: "parametro" | "local" | "expressao" | "desconhecida"; key: string };

/**
 * De onde vem o identificador passado como identidade: parâmetro da função que chama (o contexto autenticado que o
 * servidor entregou) ou variável local (pode ter sido fabricada: `const ctx = { userId: alvo }`). O escopo mais
 * interno vence: bloco/arquivo com declaração local do nome ⇒ "local"; função com parâmetro do nome ⇒ "parametro".
 */
function originOf(arg: ts.Expression): Call["origin"] {
  if (!ts.isIdentifier(arg)) return "expressao";
  const name = arg.text;
  const declares = (b: ts.BindingName): boolean => bindingNames(b).includes(name);
  for (let n: ts.Node | undefined = arg.parent; n; n = n.parent) {
    if (ts.isBlock(n) || ts.isSourceFile(n) || ts.isModuleBlock(n) || ts.isCaseClause(n) || ts.isDefaultClause(n)) {
      const stmts = (n as ts.Block).statements ?? [];
      for (const st of stmts) {
        if (ts.isVariableStatement(st) && st.declarationList.declarations.some((d) => declares(d.name))) return "local";
        if ((ts.isFunctionDeclaration(st) || ts.isClassDeclaration(st)) && st.name?.text === name) return "local";
      }
    }
    if ((ts.isForOfStatement(n) || ts.isForInStatement(n) || ts.isForStatement(n)) && n.initializer && ts.isVariableDeclarationList(n.initializer))
      if (n.initializer.declarations.some((d) => declares(d.name))) return "local";
    if (ts.isCatchClause(n) && n.variableDeclaration && declares(n.variableDeclaration.name)) return "local";
    if (ts.isFunctionLike(n) && (n as ts.SignatureDeclaration).parameters.some((p) => declares(p.name))) return "parametro";
  }
  return "desconhecida";
}

function analyze(overrides: Record<string, string> = {}) {
  const mods = new Map<string, Mod>();
  const mod = (file: string): Mod | null => {
    if (!mods.has(file)) {
      const text = overrides[file] ?? (existsSync(abs(file)) ? readFileSync(abs(file), "utf8") : null);
      if (text === null) return null;
      mods.set(file, parse(file, text));
    }
    return mods.get(file)!;
  };

  /** Resolve um nome exportado até as declarações reais ("arquivo#nome"). "*" = todas. */
  function resolveExport(file: string, name: string, seen = new Set<string>()): string[] {
    const k = `${file}#${name}`;
    if (seen.has(k)) return [];
    seen.add(k);
    const m = mod(file);
    if (!m) return [];
    if (file === ADMIN_CLIENT) return [`${file}#${name === "*" ? "supabaseAdmin" : name}`];
    if (name === "*") {
      const names = new Set([...m.decls.keys(), ...m.localExports.keys(), ...m.reExports.keys()]);
      return [...names].flatMap((n) => resolveExport(file, n, seen)).concat(m.starExports.flatMap((t) => resolveExport(t, "*", seen)));
    }
    if (m.decls.has(name)) return [k];
    if (m.localExports.has(name)) return resolveExport(file, m.localExports.get(name)!, seen);
    if (m.reExports.has(name)) {
      const r = m.reExports.get(name)!;
      return resolveExport(r.target, r.name, seen);
    }
    if (m.imports.has(name)) {
      const i = m.imports.get(name)!;
      return i.target ? resolveExport(i.target, i.name, seen) : [];
    }
    return m.starExports.flatMap((t) => resolveExport(t, name, seen));
  }

  const isAdminDirect = new Map<string, boolean>();
  const outEdges = new Map<string, Edge[]>();
  const calls: Call[] = [];
  const viewerIdHits: string[] = [];
  const WATCHED_CALLS = new Set(["writeAssistantAudit", "countOwnGeneratedImagesLast24h"]);

  function scan(key: string): Edge[] {
    if (outEdges.has(key)) return outEdges.get(key)!;
    const [file, name] = [key.slice(0, key.lastIndexOf("#")), key.slice(key.lastIndexOf("#") + 1)];
    const edges: Edge[] = [];
    outEdges.set(key, edges);
    const m = mod(file);
    if (!m || file === ADMIN_CLIENT) return edges;
    let direct = false;
    const push = (targets: string[], via: string) => {
      for (const t of targets) {
        if (t.startsWith(`${ADMIN_CLIENT}#`)) direct = true;
        edges.push({ from: key, to: t, via });
      }
    };
    const visit = (n: ts.Node) => {
      if (ts.isIdentifier(n)) {
        const p = n.parent;
        const isPropName =
          (ts.isPropertyAccessExpression(p) && p.name === n) ||
          (ts.isPropertyAssignment(p) && p.name === n) ||
          (ts.isMethodDeclaration(p) && p.name === n) ||
          (ts.isPropertyDeclaration(p) && p.name === n) ||
          (ts.isBindingElement(p) && p.propertyName === n);
        if (n.text === "supabaseAdmin") direct = true;
        if (!isPropName) {
          if (n.text !== name && m.decls.has(n.text)) push([`${file}#${n.text}`], "local");
          else if (m.imports.has(n.text)) {
            const imp = m.imports.get(n.text)!;
            if (imp.target) {
              const member = imp.name === "*" && ts.isPropertyAccessExpression(p) && p.expression === n ? p.name.text : imp.name;
              push(resolveExport(imp.target, member), `import ${n.text}`);
            }
          }
        }
      }
      if ((ts.isPropertyAssignment(n) || ts.isShorthandPropertyAssignment(n)) && ts.isIdentifier(n.name) && n.name.text === "viewerId")
        viewerIdHits.push(key);
      if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword) {
        const a = n.arguments[0];
        const target = a && ts.isStringLiteral(a) ? resolveSpec(file, a.text) : null;
        if (target) {
          let p: ts.Node = n.parent;
          if (ts.isAwaitExpression(p)) p = p.parent;
          while (ts.isParenthesizedExpression(p)) p = p.parent;
          if (ts.isVariableDeclaration(p) && ts.isObjectBindingPattern(p.name)) {
            for (const el of p.name.elements) {
              const imported = el.propertyName && ts.isIdentifier(el.propertyName) ? el.propertyName.text : ts.isIdentifier(el.name) ? el.name.text : "*";
              push(resolveExport(target, imported), "import()");
            }
          } else if (ts.isPropertyAccessExpression(p)) push(resolveExport(target, p.name.text), "import()");
          else {
            m.importForms.push({ target, form: "dinamico-sem-desestruturar" });
            push(resolveExport(target, "*"), "import()");
          }
        }
      }
      if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && WATCHED_CALLS.has(n.expression.text)) {
        const a0 = n.arguments[0];
        calls.push({ file, fn: n.expression.text, arg0: a0 ? a0.getText() : "", origin: a0 ? originOf(a0) : "expressao", key });
      }
      ts.forEachChild(n, visit);
    };
    for (const d of m.decls.get(name) ?? []) visit(d);
    isAdminDirect.set(key, direct);
    return edges;
  }

  // alcance a partir de TODAS as declarações dos arquivos do Assistente (e efeitos de topo de todo módulo alcançado)
  const reached = new Set<string>();
  const parent = new Map<string, string>();
  const queue: string[] = [];
  const enqueue = (k: string, from?: string) => {
    if (!reached.has(k)) {
      reached.add(k);
      if (from) parent.set(k, from);
      queue.push(k);
    }
  };
  for (const f of ROOTS) for (const n of mod(f)!.decls.keys()) enqueue(`${f}#${n}`);
  const filesReached = new Set<string>();
  while (queue.length) {
    const k = queue.shift()!;
    const f = k.slice(0, k.lastIndexOf("#"));
    if (!filesReached.has(f)) {
      filesReached.add(f);
      if (mod(f)?.decls.has(TOP)) enqueue(`${f}#${TOP}`, k);
    }
    for (const e of scan(k)) enqueue(e.to, k);
  }


  /** Declarações de topo de UM módulo que usam o cliente administrativo (fecho dentro do arquivo). */
  function adminDeclsOf(file: string): string[] {
    const m = mod(file)!;
    const keys = [...m.decls.keys()].map((n) => `${file}#${n}`);
    keys.forEach(scan);
    const out = new Set(keys.filter((k) => isAdminDirect.get(k)));
    for (let changed = true; changed; ) {
      changed = false;
      for (const k of keys)
        if (!out.has(k) && (outEdges.get(k) ?? []).some((e) => e.via === "local" && out.has(e.to))) {
          out.add(k);
          changed = true;
        }
    }
    return [...out].map((k) => k.slice(file.length + 1)).sort();
  }

  /** Caminho do Assistente até o símbolo (para a mensagem de erro). */
  const pathTo = (k: string): string[] => {
    const out = [k];
    while (parent.has(out[0])) out.unshift(parent.get(out[0])!);
    return out;
  };
  const edgesReached = [...reached].flatMap((k) => outEdges.get(k) ?? []);
  return {
    filesReached,
    pathTo,
    mods,
    reached,
    /** Símbolos alcançáveis que tocam o cliente administrativo DIRETAMENTE (quem os chama é provado pela regra 4). */
    adminReached: [...reached].filter((k) => isAdminDirect.get(k)).sort(),
    adminDeclsOf,
    edgesReached,
    calls: calls.filter((c) => reached.has(c.key)),
    viewerIdHits: [...new Set(viewerIdHits.filter((k) => reached.has(k)))],
  };
}

// ─────────────────────────────────────────────────────────────── listas fechadas (Pilar 3.2)
/** Exceções do Pilar 3.2 e as declarações com service role que cada módulo pode ter. */
const EXCEPTIONS: Record<string, { pilar: string; adminFunctions: string[]; entry: string[] }> = {
  "src/lib/ai-cost/tenant.server.ts": { pilar: "a", adminFunctions: ["tenantOfUser", "userCostContext"], entry: ["tenantOfUser", "userCostContext"] },
  "src/lib/ai-cost/ledger.server.ts": { pilar: "b", adminFunctions: ["getAiCostLedger"], entry: ["getAiCostLedger"] },
  "src/lib/assistant/budget.server.ts": {
    pilar: "b",
    adminFunctions: ["defaults", "readAssistantBudget", "recordAssistantTurnCost"],
    entry: ["defaults", "readAssistantBudget", "recordAssistantTurnCost"],
  },
  "src/lib/app-user-connections.server.ts": {
    pilar: "c",
    adminFunctions: ["deleteConnectionForUser", "getConnectionKeyForUser", "saveConnectionKeyForUser"],
    entry: ["getConnectionKeyForUser"],
  },
  "src/lib/audit-log.server.ts": {
    pilar: "d/e",
    adminFunctions: ["countOwnGeneratedImagesLast24h", "countRecentAuditActions", "writeAssistantAudit", "writeAuditLog"],
    // interface estreita: identidade do contexto, ações do Assistente, só a contagem de imagens da própria pessoa
    entry: ["countOwnGeneratedImagesLast24h", "writeAssistantAudit"],
  },
  "src/lib/permissions/permission.resolve.server.ts": {
    pilar: "f",
    adminFunctions: ["admin", "resolveEffectivePermissions", "resolvePlan", "resolveSubjectSnapshot", "resolveSystemRoles", "resolveTenantOf"],
    entry: ["resolveEffectivePermissions", "resolvePlan", "resolveSubjectSnapshot", "resolveSystemRoles", "resolveTenantOf"],
  },
};

/**
 * Módulos que citam o cliente administrativo, alcançados pelo Assistente, mas que NÃO são exceção do Pilar 3.2: o
 * Assistente só alcança deles símbolos sem service role (a regra 3 prova símbolo a símbolo).
 */
const TRANSIT = [
  "src/generated/system-knowledge.ts", // só texto que cita o nome
  "src/lib/dashboard.functions.ts", // só `accessiblePropertyIds` (sessão + exceção f)
  "src/lib/permissions/permission.repository.server.ts", // catálogo de nós lido pelo motor de permissões (f)
  "src/lib/plan-guard.server.ts", // plano da conta, lido pelo motor de permissões (f)
  "src/lib/stay-reconciliation.server.ts", // reconciliação pela sessão; `reconciliationWriter` inalcançável (regra 6)
];

/** Símbolos com service role que o Assistente alcança, por qualquer caminho. Lista fechada. */
const ALLOWED_ADMIN_REACHED: string[] = [
  "src/lib/ai-cost/tenant.server.ts#tenantOfUser", // (a)
  "src/lib/app-user-connections.server.ts#getConnectionKeyForUser", // (c)
  "src/lib/assistant/budget.server.ts#defaults", // (b)
  "src/lib/audit-log.server.ts#countRecentAuditActions", // (e), só pela interface estreita (regra 4)
  "src/lib/audit-log.server.ts#writeAuditLog", // (d), só pela interface estreita (regra 4)
  "src/lib/permissions/permission.resolve.server.ts#admin", // (f)
  "src/lib/permissions/permission.repository.server.ts#admin", // (f): catálogo de nós de permissão
  "src/lib/plan-guard.server.ts#resolveOwnerPlanAdmin", // (f): plano da conta
];

/** Pontos de chamada da interface estreita (d)/(e) e o contexto autenticado que cada um passa. */
/** Pontos de chamada da interface estreita: o identificador e a sua origem (sempre PARÂMETRO, nunca local). */
const IDENTITY_CALL_SITES: Array<[file: string, fn: string, arg0: string, origin: Call["origin"]]> = [
  ["src/lib/assistant-run.server.ts", "writeAssistantAudit", "p", "parametro"], // finishTurn(p): p.userId = params.userId do turno
  ["src/lib/assistant-run.server.ts", "writeAssistantAudit", "params", "parametro"], // consulta de senha (M5.7): params.userId do turno
  ["src/lib/assistant.functions.ts", "writeAssistantAudit", "context", "parametro"], // handler({ data, context })
  ["src/lib/assistant/tools-image.server.ts", "countOwnGeneratedImagesLast24h", "ctx", "parametro"], // buildImageAssistantTools(ctx)
  ["src/lib/assistant/tools-image.server.ts", "writeAssistantAudit", "ctx", "parametro"],
  ["src/lib/assistant/tools-write.server.ts", "writeAssistantAudit", "ctx", "parametro"], // storeExport(ctx, …)
];

/** Módulos que citam o cliente administrativo (texto ou import), além do próprio cliente. */
const citesAdmin = (text: string) => /supabaseAdmin|integrations\/supabase\/client\.server/.test(text);

function violations(a: ReturnType<typeof analyze>) {
  const out: string[] = [];
  // 3
  const extraAdmin = a.adminReached.filter((k) => !ALLOWED_ADMIN_REACHED.includes(k));
  for (const k of extraAdmin) out.push(`3:${k}`);
  // 4
  for (const e of a.edgesReached) {
    const [tf, tn] = [e.to.slice(0, e.to.lastIndexOf("#")), e.to.slice(e.to.lastIndexOf("#") + 1)];
    const ff = e.from.slice(0, e.from.lastIndexOf("#"));
    if (EXCEPTIONS[tf] && ff !== tf && !EXCEPTIONS[tf].entry.includes(tn)) out.push(`4:${e.from}→${e.to}`);
  }
  // 5 — RESTRITO = cliente administrativo + todo módulo alcançado que o cita (exceções E trânsito, derivado do grafo)
  const restricted = new Set([ADMIN_CLIENT, ...Object.keys(EXCEPTIONS), ...TRANSIT]);
  for (const f of a.filesReached) if (citesAdmin(a.mods.get(f)?.text ?? "")) restricted.add(f);
  for (const f of a.filesReached)
    for (const i of a.mods.get(f)?.importForms ?? []) if (restricted.has(i.target)) out.push(`5:${f}→${i.target}:${i.form}`);
  // 6
  if (a.reached.has("src/lib/stay-reconciliation.server.ts#reconciliationWriter")) out.push("6:reconciliationWriter");
  for (const k of a.viewerIdHits) out.push(`6:viewerId@${k}`);
  // 7
  const sites = a.calls.map((c) => `${c.file}|${c.fn}|${c.arg0}|${c.origin}`).sort();
  const allowedSites = IDENTITY_CALL_SITES.map((s) => s.join("|")).sort();
  for (const s of sites) if (!allowedSites.includes(s)) out.push(`7:${s}`);
  return [...new Set(out)].sort();
}

// ─────────────────────────────────────────────────────────────── testes
describe("Pilar 3: service role alcançável pelo Assistente (guarda transitiva G6, AST)", () => {
  const a = analyze();

  it("1. só módulos conhecidos com service role são alcançáveis", () => {
    const adminModules = [...a.filesReached]
      .filter((f) => f !== ADMIN_CLIENT && citesAdmin(a.mods.get(f)!.text))
      .sort();
    expect(adminModules.filter((f) => !EXCEPTIONS[f])).toEqual([...TRANSIT].sort());
  });

  it.each(Object.entries(EXCEPTIONS))("2. %s: declarações com service role em lista fechada", (file, exp) => {
    expect(a.adminDeclsOf(file)).toEqual([...exp.adminFunctions].sort());
  });

  it("3. símbolos com service role alcançáveis pelo Assistente (qualquer caminho) = lista autorizada", () => {
    expect(a.adminReached).toEqual([...ALLOWED_ADMIN_REACHED].sort());
  });

  it("4–7. portas de entrada, formas de importação, reconciliação e identidade", () => {
    expect(violations(a)).toEqual([]);
  });

  it("7. todos os pontos de chamada da interface estreita existem (lista fechada, sem sobra)", () => {
    const sites = [...new Set(a.calls.map((c) => `${c.file}|${c.fn}|${c.arg0}|${c.origin}`))].sort();
    expect(sites).toEqual(IDENTITY_CALL_SITES.map((s) => s.join("|")).sort());
  });
});

describe("8. testes negativos: cada forma de contorno é pega", () => {
  const ROOT_FILE = "src/lib/assistant/scope.ts";
  const base = readFileSync(abs(ROOT_FILE), "utf8");
  const auditBase = readFileSync(abs("src/lib/audit-log.server.ts"), "utf8");
  const dashBase = readFileSync(abs("src/lib/dashboard.functions.ts"), "utf8");
  const withRoot = (code: string, extra: Record<string, string> = {}) => violations(analyze({ [ROOT_FILE]: `${base}\n${code}\n`, ...extra }));

  it("G6.1 importação por namespace de módulo permitido", () => {
    const v = withRoot(`import * as A from "@/lib/audit-log.server";\nexport const x = () => A.writeAuditLog("t", {} as never);`);
    expect(v).toEqual(expect.arrayContaining([expect.stringMatching(/^5:.*namespace/), expect.stringMatching(/^4:.*#writeAuditLog$/)]));
  });
  it("G6.1 importação default", () => {
    expect(withRoot(`import A from "@/lib/audit-log.server";\nexport const x = () => A;`)).toEqual(
      expect.arrayContaining([expect.stringMatching(/^5:.*default/)]),
    );
  });
  it("G6.1 import() recebido como objeto, sem desestruturar", () => {
    const v = withRoot(`export async function x() { const m = await import("@/lib/audit-log.server"); return m.writeAuditLog; }`);
    expect(v).toEqual(expect.arrayContaining([expect.stringMatching(/^5:.*dinamico-sem-desestruturar/)]));
  });
  it("G6.1 import() desestruturado de nome proibido", () => {
    const v = withRoot(`export async function x() { const { countRecentAuditActions: c } = await import("@/lib/audit-log.server"); return c("u", "a", 1); }`);
    expect(v).toEqual(expect.arrayContaining([expect.stringMatching(/^4:.*#countRecentAuditActions$/)]));
  });
  it("G6.2 `const x = function` com service role num módulo de exceção", () => {
    const a = analyze({ "src/lib/audit-log.server.ts": `${auditBase}\nexport const apagar = function () { return import("@/integrations/supabase/client.server").then((m) => m.supabaseAdmin); };\n` });
    expect(a.adminDeclsOf("src/lib/audit-log.server.ts")).toContain("apagar");
  });
  it("G6.2 método de classe com service role", () => {
    const a = analyze({ "src/lib/audit-log.server.ts": `${auditBase}\nexport class Apagador { async run() { const { supabaseAdmin } = await import("@/integrations/supabase/client.server"); return supabaseAdmin; } }\n` });
    expect(a.adminDeclsOf("src/lib/audit-log.server.ts")).toContain("Apagador");
  });
  it("G6.2 método de objeto com service role", () => {
    const a = analyze({ "src/lib/audit-log.server.ts": `${auditBase}\nexport const util = { async apagar() { const { supabaseAdmin } = await import("@/integrations/supabase/client.server"); return supabaseAdmin; } };\n` });
    expect(a.adminDeclsOf("src/lib/audit-log.server.ts")).toContain("util");
  });
  it("G6.3 escritor da reconciliação ligado por função auxiliar de módulo intermediário", () => {
    const helper = `\nexport async function ajudanteRecon() { const { reconciliationWriter } = await import("@/lib/stay-reconciliation.server"); return reconciliationWriter(); }\n`;
    const v = withRoot(`import { ajudanteRecon } from "@/lib/dashboard.functions";\nexport const x = () => ajudanteRecon();`, {
      "src/lib/dashboard.functions.ts": `${dashBase}${helper}`,
    });
    expect(v).toEqual(expect.arrayContaining(["6:reconciliationWriter", expect.stringMatching(/^3:.*reconciliationWriter$/)]));
  });
  it("G6.3 viewerId passado por código alcançável", () => {
    const v = withRoot(`import { reconcileSupersededStays } from "@/lib/stay-reconciliation.server";\nexport const x = (db: never, w: never) => reconcileSupersededStays(db, { writer: w, viewerId: "outro" } as never);`);
    expect(v).toEqual(expect.arrayContaining([expect.stringMatching(/^6:viewerId@src\/lib\/assistant\/scope\.ts#x$/)]));
  });
  it("G6.4 interface estreita chamada com identidade fabricada", () => {
    const v = withRoot(`import { writeAssistantAudit } from "@/lib/audit-log.server";\nexport const x = (alvo: string) => writeAssistantAudit({ userId: alvo }, "t", { action: "data.export", table_name: "x", record_id: null });`);
    expect(v).toEqual(expect.arrayContaining([expect.stringMatching(/^7:src\/lib\/assistant\/scope\.ts\|writeAssistantAudit\|\{ userId: alvo \}\|expressao$/)]));
  });
  it("G6.4 identidade fabricada numa variável local com o nome esperado (`const ctx = { userId: alvo }`)", () => {
    const v = withRoot(`import { writeAssistantAudit } from "@/lib/audit-log.server";\nexport function x(alvo: string) { const ctx = { userId: alvo }; return writeAssistantAudit(ctx, "t", { action: "data.export", table_name: "x", record_id: null }); }`);
    expect(v).toEqual(expect.arrayContaining([expect.stringMatching(/^7:src\/lib\/assistant\/scope\.ts\|writeAssistantAudit\|ctx\|local$/)]));
  });
  it("G6.4 identidade fabricada em bloco interno, sombreando o parâmetro", () => {
    const v = withRoot(`import { countOwnGeneratedImagesLast24h } from "@/lib/audit-log.server";\nexport function x(ctx: { userId: string }, alvo: string) { if (alvo) { const ctx = { userId: alvo }; return countOwnGeneratedImagesLast24h(ctx); } return null; }`);
    expect(v).toEqual(expect.arrayContaining([expect.stringMatching(/\|countOwnGeneratedImagesLast24h\|ctx\|local$/)]));
  });
  it("G6.1 namespace de módulo de TRÂNSITO com service role", () => {
    const v = withRoot(`import * as R from "@/lib/stay-reconciliation.server";\nexport const x = () => R.reconcileSupersededStays;`);
    expect(v).toEqual(expect.arrayContaining([expect.stringMatching(/^5:src\/lib\/assistant\/scope\.ts→src\/lib\/stay-reconciliation\.server\.ts:namespace$/)]));
  });
  it("G6.1 import() sem desestruturar de módulo de TRÂNSITO", () => {
    const v = withRoot(`export async function x() { const m = await import("@/lib/plan-guard.server"); return m; }`);
    expect(v).toEqual(expect.arrayContaining([expect.stringMatching(/plan-guard\.server\.ts:dinamico-sem-desestruturar$/)]));
  });
  it("G6.4 gravador genérico alcançado por auxiliar fora do Assistente", () => {
    const helper = `\nexport async function gravaQualquer(u: string) { const { writeAuditLog } = await import("@/lib/audit-log.server"); return writeAuditLog("x", { action: "a", user_id: u }); }\n`;
    const v = withRoot(`import { gravaQualquer } from "@/lib/dashboard.functions";\nexport const x = () => gravaQualquer("outro");`, {
      "src/lib/dashboard.functions.ts": `${dashBase}${helper}`,
    });
    expect(v).toEqual(expect.arrayContaining([expect.stringMatching(/^4:src\/lib\/dashboard\.functions\.ts#gravaQualquer→.*#writeAuditLog$/)]));
  });
  it("sem injeção, nenhuma violação (controle)", () => {
    expect(withRoot("")).toEqual([]);
  });
});
