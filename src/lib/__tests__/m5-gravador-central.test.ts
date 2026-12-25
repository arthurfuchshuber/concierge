import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { toAuditLogInsert, writeAuditLog } from "@/lib/audit-log.server";

// M5.2: toda gravação em `audit_logs` passa pelo gravador central, que confere a recusa do banco.
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return f === "__tests__" ? [] : files(p);
    return /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) ? [p] : [];
  });

describe("gravador central da trilha", () => {
  it("nenhum outro arquivo grava direto em audit_logs", () => {
    const direct = /["']audit_logs["']\s*\)\s*\.(insert|upsert|update)\(/;
    const PENDING = "src/lib/guest-ai-learning/dossier.server.ts"; // trocado no PR 647
    const found = files("src").filter((p) => direct.test(readFileSync(p, "utf8")));
    expect(found.filter((p) => p !== PENDING)).toEqual(["src/lib/audit-log.server.ts"]);
  });

  it("guarda o e-mail do administrador quando informado e omite quando não há", () => {
    const row = { action: "a", user_id: "u", table_name: "profiles", record_id: "r", metadata: { x: 1 } };
    expect(toAuditLogInsert({ ...row, user_email: "adm@exemplo.test" })).toEqual({
      action: "a", user_id: "u", user_email: "adm@exemplo.test", entity_type: "profiles", entity_id: "r", metadata: { x: 1 },
    });
    expect(toAuditLogInsert({ ...row, user_email: null })).not.toHaveProperty("user_email");
  });

  it("recusa do banco vira aviso e a ação segue", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const ok = await writeAuditLog("t", { action: "a", user_id: "u" }, { from: () => ({ insert: async () => ({ error: { message: "recusado" } }) }) });
    expect(ok).toBe(false);
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });
});
