import { beforeEach, describe, expect, it, vi } from "vitest";
import { bioimpedanceAssessmentVersions, bioimpedanceAssessments, clients, memberships } from "../drizzle/schema";

vi.mock("./db", () => ({ getDb: vi.fn(), getRequiredDb: vi.fn() }));

import { getRequiredDb } from "./db";
import { appRouter } from "./routers";

const ctx = { user: { id: 9, openId: "bio-user", name: "Consultor", email: "bio@example.com", loginMethod: "test", role: "user" as const, createdAt: new Date(), updatedAt: new Date(), lastSignedIn: new Date() }, req: {}, res: {} } as never;

function fakeDb(hasMembership = true) {
  const inserted: unknown[] = [];
  const versionRows: Array<Record<string, unknown>> = [];
  const allHistory = [
    { id: 2, organizationId: 1, unitId: 1, clientId: 7, measuredBy: 9, measuredAt: new Date("2026-08-20"), weightKg: "78.00", bodyFatPct: "22.00", muscleMassKg: "31.00", visceralFatLevel: "8.00", bmi: "25.00", waterPct: "55.00", basalMetabolicRate: "1600.00", waistCm: "88.00", notes: null, createdAt: new Date("2026-08-20") },
    { id: 1, organizationId: 1, unitId: 1, clientId: 7, measuredBy: 9, measuredAt: new Date("2026-08-01"), weightKg: "80.00", bodyFatPct: "24.00", muscleMassKg: "30.00", visceralFatLevel: "9.00", bmi: "25.60", waterPct: "53.00", basalMetabolicRate: "1580.00", waistCm: "91.00", notes: null, createdAt: new Date("2026-08-01") },
    { id: 88, organizationId: 1, unitId: 1, clientId: 88, measuredBy: 9, measuredAt: new Date("2026-08-21"), weightKg: "100.00", bodyFatPct: "35.00", muscleMassKg: "28.00", visceralFatLevel: "12.00", bmi: "31.00", waterPct: "45.00", basalMetabolicRate: "1800.00", waistCm: "110.00", notes: "Outro cliente", createdAt: new Date("2026-08-21") },
    { id: 99, organizationId: 2, unitId: 9, clientId: 7, measuredBy: 9, measuredAt: new Date("2026-08-21"), weightKg: "60.00", bodyFatPct: "18.00", muscleMassKg: "32.00", visceralFatLevel: "5.00", bmi: "21.00", waterPct: "60.00", basalMetabolicRate: "1400.00", waistCm: "70.00", notes: "Outra unidade", createdAt: new Date("2026-08-21") },
  ];
  const db = {
    select: () => ({ from: (table: unknown) => {
      if (table === memberships) return { where: async () => hasMembership ? [{ role: "consultor", unitId: 1 }] : [] };
      if (table === clients) return { where: () => ({ limit: async () => [{ id: 7, name: "Cliente Teste" }] }) };
      if (table === bioimpedanceAssessments) return { where: () => { const scopedHistory = allHistory.filter(row => row.organizationId === 1 && row.unitId === 1 && row.clientId === 7); return { limit: async () => [scopedHistory[0]], orderBy: () => ({ limit: async () => scopedHistory, then: (resolve: (value: unknown) => unknown, reject: (error: unknown) => unknown) => Promise.resolve(scopedHistory).then(resolve, reject) }), then: (resolve: (value: unknown) => unknown, reject: (error: unknown) => unknown) => Promise.resolve(scopedHistory).then(resolve, reject) }; } };
      if (table === bioimpedanceAssessmentVersions) return { where: () => ({ orderBy: () => ({ limit: async () => versionRows }), then: (resolve: (value: unknown) => unknown, reject: (error: unknown) => unknown) => Promise.resolve(versionRows).then(resolve, reject) }) };
      return { where: () => ({ limit: async () => [] }) };
    } }),
    insert: () => ({ values: async (value: unknown) => { inserted.push(value); if (value && typeof value === "object" && "assessmentId" in value) versionRows.push({ ...(value as Record<string, unknown>), id: versionRows.length + 1 }); return [{ insertId: 55 }]; } }),
    update: () => ({ set: (value: unknown) => ({ where: async () => { inserted.push({ update: value }); return { affectedRows: 1 }; } }) }),
  } as never;
  return { db, inserted };
}

describe("bioimpedance assessments", () => {
  beforeEach(() => vi.clearAllMocks());

  it("cadastra uma avaliação e audita a operação", async () => {
    const { db, inserted } = fakeDb();
    vi.mocked(getRequiredDb).mockResolvedValue(db);
    const result = await appRouter.createCaller(ctx).workspace.createBioimpedance({ organizationId: 1, unitId: 1, clientId: 7, measuredAt: new Date("2026-08-22"), weightKg: 78, bodyFatPct: 22, muscleMassKg: 31, waterPct: 55 });
    expect(result).toEqual({ id: 55 });
    expect(inserted[0]).toMatchObject({ clientId: 7, weightKg: "78.00", bodyFatPct: "22.00" });
    expect(inserted[1]).toMatchObject({ organizationId: 1, unitId: 1, action: "create", entity: "bioimpedance_assessment", entityId: 55 });
    expect(String((inserted[1] as { metadata?: string }).metadata)).toContain("clientId");
  });

  it("retorna histórico com deltas de evolução", async () => {
    const { db } = fakeDb();
    vi.mocked(getRequiredDb).mockResolvedValue(db);
    const result = await appRouter.createCaller(ctx).workspace.bioimpedanceHistory({ organizationId: 1, unitId: 1, clientId: 7 });
    expect(result[0]).toMatchObject({ deltaWeightKg: -2, deltaBodyFatPct: -2, deltaMuscleMassKg: 1 });
  });

  it("rejeita gordura corporal fora da faixa válida", async () => {
    const { db } = fakeDb();
    vi.mocked(getRequiredDb).mockResolvedValue(db);
    await expect(appRouter.createCaller(ctx).workspace.createBioimpedance({ organizationId: 1, unitId: 1, clientId: 7, weightKg: 78, bodyFatPct: 101 })).rejects.toThrow();
  });

  it("bloqueia cadastro sem membership na unidade", async () => {
    const { db } = fakeDb(false);
    vi.mocked(getRequiredDb).mockResolvedValue(db);
    await expect(appRouter.createCaller(ctx).workspace.createBioimpedance({ organizationId: 1, unitId: 1, clientId: 7, weightKg: 78 })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("exige justificativa para corrigir uma avaliação", async () => {
    const { db } = fakeDb();
    vi.mocked(getRequiredDb).mockResolvedValue(db);
    await expect(appRouter.createCaller(ctx).workspace.updateBioimpedance({ organizationId: 1, unitId: 1, assessmentId: 2, measuredAt: new Date("2026-08-22"), weightKg: 77 })).rejects.toThrow();
  });

  it("corrige uma avaliação salvando snapshot e auditoria", async () => {
    const { db, inserted } = fakeDb();
    vi.mocked(getRequiredDb).mockResolvedValue(db);
    const result = await appRouter.createCaller(ctx).workspace.updateBioimpedance({ organizationId: 1, unitId: 1, assessmentId: 2, measuredAt: new Date("2026-08-22"), weightKg: 77, changeReason: "Correção de leitura" });
    expect(result).toEqual({ success: true });
    expect(inserted.find(value => typeof value === "object" && value !== null && "assessmentId" in value)).toMatchObject({ assessmentId: 2, versionNumber: 1, weightKg: "78.00" });
    expect(inserted.find(value => typeof value === "object" && value !== null && "action" in value)).toMatchObject({ action: "update", entity: "bioimpedance_assessment", entityId: 2 });
  });

  it("gera PDF completo para o cliente autorizado", async () => {
    const { db } = fakeDb();
    vi.mocked(getRequiredDb).mockResolvedValue(db);
    const result = await appRouter.createCaller(ctx).workspace.exportBioimpedancePdf({ organizationId: 1, unitId: 1, clientId: 7 });
    expect(result.filename).toContain("bioimpedancia-cliente-teste");
    expect(result.assessmentCount).toBe(2);
    expect(Buffer.from(result.contentBase64, "base64").subarray(0, 5).toString()).toBe("%PDF-");
    const pdfText = Buffer.from(result.contentBase64, "base64").toString("latin1");
    expect(pdfText).not.toContain("Outro cliente");
    expect(pdfText).not.toContain("Outra unidade");
  });

  it("bloqueia exportação PDF sem membership na unidade", async () => {
    const { db } = fakeDb(false);
    vi.mocked(getRequiredDb).mockResolvedValue(db);
    await expect(appRouter.createCaller(ctx).workspace.exportBioimpedancePdf({ organizationId: 1, unitId: 1, clientId: 7 })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

export {};
