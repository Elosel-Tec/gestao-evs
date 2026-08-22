import { beforeEach, describe, expect, it, vi } from "vitest";
import { bioimpedanceAssessments, clients, memberships } from "../drizzle/schema";

vi.mock("./db", () => ({ getDb: vi.fn(), getRequiredDb: vi.fn() }));

import { getRequiredDb } from "./db";
import { appRouter } from "./routers";

const ctx = { user: { id: 9, openId: "bio-user", name: "Consultor", email: "bio@example.com", loginMethod: "test", role: "user" as const, createdAt: new Date(), updatedAt: new Date(), lastSignedIn: new Date() }, req: {}, res: {} } as never;

function fakeDb(hasMembership = true) {
  const inserted: unknown[] = [];
  const history = [
    { id: 2, organizationId: 1, unitId: 1, clientId: 7, measuredBy: 9, measuredAt: new Date("2026-08-20"), weightKg: "78.00", bodyFatPct: "22.00", muscleMassKg: "31.00", visceralFatLevel: "8.00", bmi: "25.00", waterPct: "55.00", basalMetabolicRate: "1600.00", waistCm: "88.00", notes: null, createdAt: new Date("2026-08-20") },
    { id: 1, organizationId: 1, unitId: 1, clientId: 7, measuredBy: 9, measuredAt: new Date("2026-08-01"), weightKg: "80.00", bodyFatPct: "24.00", muscleMassKg: "30.00", visceralFatLevel: "9.00", bmi: "25.60", waterPct: "53.00", basalMetabolicRate: "1580.00", waistCm: "91.00", notes: null, createdAt: new Date("2026-08-01") },
  ];
  const db = {
    select: () => ({ from: (table: unknown) => {
      if (table === memberships) return { where: async () => hasMembership ? [{ role: "consultor", unitId: 1 }] : [] };
      if (table === clients) return { where: () => ({ limit: async () => [{ id: 7 }] }) };
      if (table === bioimpedanceAssessments) return { where: () => ({ orderBy: () => ({ limit: async () => history }) }) };
      return { where: () => ({ limit: async () => [] }) };
    } }),
    insert: () => ({ values: async (value: unknown) => { inserted.push(value); return [{ insertId: 55 }]; } }),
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
});

export {};
