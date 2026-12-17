/**
 * OPS-AUTHORITY-360 G6 (Pilar 3.2/3.3 do GOVERNANCE.md): guarda TRANSITIVA do cliente administrativo.
 *
 * O teste de texto (`assistant-governance.test.ts`) só olha os arquivos do Assistente. Aqui percorremos o grafo de
 * importações a partir do Assistente (servidor) e exigimos, em lista fechada:
 *  1. o conjunto de módulos alcançáveis que usam `supabaseAdmin` é exatamente o conhecido (módulo novo quebra);
 *  2. nos módulos de EXCEÇÃO, as funções que usam o cliente administrativo são exatamente as listadas (função nova
 *     com service role quebra, mesmo dentro de um módulo já permitido);
 *  3. o Assistente só IMPORTA desses módulos os nomes permitidos (o resto do módulo é alcançável, nunca chamado);
 *  4. o escritor de serviço da reconciliação de estadias nunca é ligado pelo Assistente (sem `viewerId`).
 * Mudar qualquer lista exige decisão do titular registrada no Pilar 3 ANTES do código.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "..", "..", "..", "..");
const rel = (p: string) => path.relative(ROOT, p).split(path.sep).join("/");

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f);
    if (f === "__tests__") return [];
    return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(f) && !/\.test\.tsx?$/.test(f) ? [p] : [];
  });
}

const ROOTS = [
  ...walk(path.join(ROOT, "src/lib/assistant")),
  path.join(ROOT, "src/lib/assistant-run.server.ts"),
  path.join(ROOT, "src/lib/assistant.functions.ts"),
];

const IMPORT_RE =
  /(?:import|export)[^'"]*?from\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g;
const NAMED_RE =
  /import\s*\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]|const\s*\{([^}]*)\}\s*=\s*await\s+import\(\s*['"]([^'"]+)['"]\s*\)/g;

function resolveSpec(from: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith("@/")) base = path.join(ROOT, "src", spec.slice(2));
  else if (spec.startsWith(".")) base = path.resolve(path.dirname(from), spec);
  else return null;
  for (const c of [base, `${base}.ts`, `${base}.tsx`, path.join(base, "index.ts")])
    if (existsSync(c) && statSync(c).isFile()) return c;
  return null;
}

const src = new Map<string, string>();
const read = (f: string) => {
  if (!src.has(f)) src.set(f, readFileSync(f, "utf8"));
  return src.get(f)!;
};

function reachable(): Set<string> {
  const seen = new Set<string>(ROOTS);
  const queue = [...ROOTS];
  while (queue.length) {
    const f = queue.shift()!;
    for (const m of read(f).matchAll(IMPORT_RE)) {
      const r = resolveSpec(f, m[1] ?? m[2]);
      if (r && !seen.has(r)) {
        seen.add(r);
        queue.push(r);
      }
    }
  }
  return seen;
}

/** Funções de topo do arquivo que tocam `supabaseAdmin`, direta ou indiretamente (fecho dentro do arquivo). */
function adminFunctions(file: string): string[] {
  const t = read(file);
  const re = /^(?:export\s+)?(?:async\s+)?function\s+(\w+)|^(?:export\s+)?const\s+(\w+)\s*=\s*(?:async\s*)?\(/gm;
  const marks = [...t.matchAll(re)];
  const bodies = new Map<string, string>();
  marks.forEach((m, i) => bodies.set(m[1] ?? m[2], t.slice(m.index!, marks[i + 1]?.index ?? t.length)));
  const admin = new Set([...bodies].filter(([, b]) => b.includes("supabaseAdmin")).map(([n]) => n));
  for (let changed = true; changed; ) {
    changed = false;
    for (const [n, b] of bodies)
      if (!admin.has(n) && [...admin].some((a) => new RegExp(`\\b${a}\\s*\\(`).test(b))) {
        admin.add(n);
        changed = true;
      }
  }
  return [...admin].sort();
}

/** Exceções do Pilar 3.2 e as funções com service role que cada módulo pode ter (lista fechada). */
const EXCEPTIONS: Record<string, { pilar: string; adminFunctions: string[] }> = {
  "src/lib/ai-cost/tenant.server.ts": { pilar: "a", adminFunctions: ["tenantOfUser", "userCostContext"] },
  "src/lib/ai-cost/ledger.server.ts": { pilar: "b", adminFunctions: ["getAiCostLedger"] },
  "src/lib/assistant/budget.server.ts": {
    pilar: "b",
    adminFunctions: ["defaults", "readAssistantBudget", "recordAssistantTurnCost"],
  },
  "src/lib/app-user-connections.server.ts": {
    pilar: "c",
    adminFunctions: ["deleteConnectionForUser", "getConnectionKeyForUser", "saveConnectionKeyForUser"],
  },
  "src/lib/audit-log.server.ts": { pilar: "d/e", adminFunctions: ["countRecentAuditActions", "writeAuditLog"] },
  "src/lib/permissions/permission.resolve.server.ts": {
    pilar: "f",
    adminFunctions: [
      "admin",
      "resolveEffectivePermissions",
      "resolvePlan",
      "resolveSubjectSnapshot",
      "resolveSystemRoles",
      "resolveTenantOf",
    ],
  },
};

/**
 * Alcançáveis pelo grafo, mas sem chamada do Assistente que use o cliente administrativo: dependências do motor de
 * permissões da exceção (f) e módulos do painel importados por causa de UMA função sem service role.
 */
const TRANSIT = [
  "src/generated/system-knowledge.ts", // só texto que cita o nome
  "src/lib/admin-users.server.ts",
  "src/lib/auto-checkout.server.ts",
  "src/lib/dashboard.functions.ts", // só `accessiblePropertyIds` (sessão + exceção f)
  "src/lib/done-by-scope.server.ts",
  "src/lib/guest-push.server.ts",
  "src/lib/host-milestone/standby.server.ts",
  "src/lib/member-permissions.functions.ts",
  "src/lib/member-permissions.server.ts",
  "src/lib/permissions/permission.migration.server.ts",
  "src/lib/permissions/permission.repository.server.ts", // leitura do motor de permissões (f)
  "src/lib/plan-guard.server.ts", // plano da conta, lido pelo motor de permissões (f)
  "src/lib/stay-reconciliation.server.ts", // `reconciliationWriter` só com viewerId (ver teste 4)
];

/** O que o Assistente pode importar de cada módulo com service role. */
const ALLOWED_IMPORTS: Record<string, string[]> = {
  "src/generated/system-knowledge.ts": ["SYSTEM_KNOWLEDGE"],
  "src/lib/ai-cost/tenant.server.ts": ["tenantOfUser", "userCostContext"],
  "src/lib/app-user-connections.server.ts": ["getConnectionKeyForUser"],
  "src/lib/assistant/budget.server.ts": ["readAssistantBudget", "recordAssistantTurnCost"],
  "src/lib/audit-log.server.ts": ["countRecentAuditActions", "writeAuditLog"],
  "src/lib/dashboard.functions.ts": ["accessiblePropertyIds"],
};

describe("Pilar 3: service role alcançável pelo Assistente (guarda transitiva G6)", () => {
  const graph = reachable();
  const adminModules = [...graph]
    .filter((f) => !f.endsWith("client.server.ts") && read(f).includes("supabaseAdmin"))
    .map(rel)
    .sort();

  it("1. só módulos conhecidos com service role são alcançáveis", () => {
    expect(adminModules).toEqual([...Object.keys(EXCEPTIONS), ...TRANSIT].sort());
  });

  it.each(Object.entries(EXCEPTIONS))("2. %s: funções com service role em lista fechada", (file, exp) => {
    expect(adminFunctions(path.join(ROOT, file))).toEqual([...exp.adminFunctions].sort());
  });

  it("3. o Assistente só importa nomes permitidos dos módulos com service role", () => {
    const admin = new Set(adminModules);
    const extra: string[] = [];
    for (const f of ROOTS) {
      for (const m of read(f).matchAll(NAMED_RE)) {
        const target = resolveSpec(f, m[2] ?? m[4]);
        if (!target || !admin.has(rel(target))) continue;
        for (const raw of (m[1] ?? m[3]).split(",")) {
          const name = raw.replace(/\btype\b/, "").split(/\s+as\s+|:/)[0].trim();
          if (name && !(ALLOWED_IMPORTS[rel(target)] ?? []).includes(name))
            extra.push(`${rel(f)} → ${rel(target)}#${name}`);
        }
      }
    }
    expect(extra).toEqual([]);
  });

  it("4. o Assistente nunca liga o escritor de serviço da reconciliação", () => {
    const hits = ROOTS.filter((f) => /reconciliationWriter|viewerId\s*:/.test(read(f))).map(rel);
    expect(hits).toEqual([]);
  });

  it("5. a guarda pega uma função nova com service role num módulo de exceção (teste negativo)", () => {
    const file = path.join(ROOT, "src/lib/audit-log.server.ts");
    const original = read(file);
    src.set(
      file,
      `${original}\nexport async function apagarTudo() {\n  const { supabaseAdmin } = await import("x");\n  return supabaseAdmin;\n}\n`,
    );
    try {
      expect(adminFunctions(file)).toContain("apagarTudo");
      expect(adminFunctions(file)).not.toEqual(EXCEPTIONS["src/lib/audit-log.server.ts"].adminFunctions);
    } finally {
      src.set(file, original);
    }
  });
});
