import { beforeEach, describe, expect, it, vi } from "vitest";
import { inventoryLots, memberships, products, purchaseDocuments, purchaseItems } from "../drizzle/schema";

vi.mock("./db", () => ({ getDb: vi.fn() }));

import { getDb } from "./db";
import { appRouter } from "./routers";

const ctx = { user: { id: 9, openId: "test-user", name: "Teste", email: "teste@example.com", loginMethod: "test", role: "user" as const, createdAt: new Date(), updatedAt: new Date(), lastSignedIn: new Date() }, req: {}, res: {} } as never;

function fakeDb() {
  const state = {
    insertedLots: [] as unknown[],
    updatedLots: [] as unknown[],
    updatedItems: [] as unknown[],
    approved: false,
    doc: { id: 11, organizationId: 1, unitId: 1, status: "review", documentNumber: "NF-11" },
    item: { id: 21, purchaseDocumentId: 11, reviewed: "no", productId: 2, quantityConfirmed: "3", unitCostConfirmed: "10" },
    lot: { id: 31, productId: 2, quantity: "8", averageCost: "9" },
  };
  const select = () => ({
    from: (table: unknown) => {
      if (table === memberships) return { where: async () => [{ role: "gestor", unitId: 1 }] };
      if (table === purchaseDocuments) return { where: () => ({ limit: async () => [state.doc] }) };
      if (table === purchaseItems) return { where: async () => [state.item], innerJoin: () => ({ where: () => ({ limit: async () => [{ item: state.item, document: state.doc }] }) }) };
      if (table === products) return { where: () => ({ limit: async () => [{ id: 2, organizationId: 1 }] }) };
      if (table === inventoryLots) return { innerJoin: () => ({ where: () => ({ limit: async () => [{ inventory_lots: state.lot, products: { organizationId: 1 } }] }) }), where: () => ({ limit: async () => [state.lot] }) };
      return { where: async () => [] };
    },
  });
  const db = {
    select,
    insert: () => ({ values: async (values: unknown) => { state.insertedLots.push(values); return [{ insertId: 90 + state.insertedLots.length }]; } }),
    update: (table: unknown) => ({ set: (values: unknown) => ({ where: async () => { if (table === inventoryLots) state.updatedLots.push(values); else if (table === purchaseItems) state.updatedItems.push(values); else if (table === purchaseDocuments) state.approved = true; } }) }),
    transaction: async (callback: (tx: typeof db) => Promise<unknown>) => callback(db),
    delete: () => ({ where: async () => undefined }),
  } as never;
  return { db, state };
}

describe("effects persistidos dos procedures críticos", () => {
  beforeEach(() => vi.clearAllMocks());

  it("recebe lote e registra a entrada", async () => {
    const { db, state } = fakeDb();
    vi.mocked(getDb).mockResolvedValue(db);
    const result = await appRouter.createCaller(ctx).workspace.receiveInventoryLot({ organizationId: 1, unitId: 1, productId: 2, quantity: 4, averageCost: 12, lotCode: "L-4" });
    expect(result).toEqual({ id: 91 });
    expect(state.insertedLots[0]).toMatchObject({ unitId: 1, productId: 2, quantity: "4", averageCost: "12", lotCode: "L-4" });
  });

  it("baixa uma perda dentro do saldo disponível", async () => {
    const { db, state } = fakeDb();
    vi.mocked(getDb).mockResolvedValue(db);
    const result = await appRouter.createCaller(ctx).workspace.recordInventoryLoss({ organizationId: 1, unitId: 1, lotId: 31, quantity: 2, reason: "Avaria" });
    expect(result).toEqual({ success: true });
    expect(state.updatedLots).toHaveLength(1);
  });

  it("confere item e persiste produto, quantidade e custo", async () => {
    const { db, state } = fakeDb();
    vi.mocked(getDb).mockResolvedValue(db);
    const result = await appRouter.createCaller(ctx).workspace.reviewPurchaseItem({ purchaseItemId: 21, quantityConfirmed: 3, unitCostConfirmed: 10, productId: 2 });
    expect(result).toEqual({ success: true });
    expect(state.updatedItems[0]).toMatchObject({ quantityConfirmed: "3", unitCostConfirmed: "10", productId: 2, reviewed: "yes" });
  });

  it("aprova compra conferida e cria lote de estoque", async () => {
    const { db, state } = fakeDb();
    state.item.reviewed = "yes";
    vi.mocked(getDb).mockResolvedValue(db);
    const result = await appRouter.createCaller(ctx).workspace.approvePurchase({ purchaseId: 11 });
    expect(result).toEqual({ success: true });
    expect(state.insertedLots[0]).toMatchObject({ unitId: 1, productId: 2, quantity: "3", averageCost: "10" });
    expect(state.approved).toBe(true);
  });
});

export {};
