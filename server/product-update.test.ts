import { beforeEach, describe, expect, it, vi } from "vitest";
import { memberships, products } from "../drizzle/schema";

vi.mock("./db", () => ({ getDb: vi.fn() }));

import { getDb } from "./db";
import { appRouter } from "./routers";

const user = { id: 9, openId: "test-user", name: "Usuário de teste", email: "teste@example.com", loginMethod: "test", role: "user" as const, createdAt: new Date(), updatedAt: new Date(), lastSignedIn: new Date() };
const ctx = { user, req: {}, res: {} } as never;

function fakeDb(membership: { role: "gestor" | "atendente"; organizationId: number } | null) {
  return {
    select: () => ({
      from: (table: unknown) => table === memberships
        ? { where: async () => membership ? [{ role: membership.role, unitId: null }] : [] }
        : { where: () => ({ limit: async () => membership ? [{ id: 2, organizationId: membership.organizationId }] : [] }) },
    }),
    update: () => ({ set: () => ({ where: async () => undefined }) }),
    insert: () => ({ values: async () => [{ insertId: 1 }] }),
  } as never;
}

describe("updateProduct", () => {
  beforeEach(() => vi.clearAllMocks());

  it("atualiza produto quando o Gestor pertence à organização", async () => {
    vi.mocked(getDb).mockResolvedValue(fakeDb({ role: "gestor", organizationId: 1 }));
    const result = await appRouter.createCaller(ctx).workspace.updateProduct({ organizationId: 1, productId: 2, name: "Produto atualizado", sku: "SKU-2", salePrice: 20, averageCost: 10, minimumStock: 2 });
    expect(result).toEqual({ success: true });
  });

  it("bloqueia produto de outra organização", async () => {
    vi.mocked(getDb).mockResolvedValue(fakeDb(null));
    await expect(appRouter.createCaller(ctx).workspace.updateProduct({ organizationId: 2, productId: 2, name: "Produto", sku: "SKU-2", salePrice: 20, averageCost: 10, minimumStock: 2 })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

export {};

