import { decimal, index, int, mysqlEnum, mysqlTable, text, timestamp, uniqueIndex, varchar } from "drizzle-orm/mysql-core";

export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export const organizations = mysqlTable("organizations", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 160 }).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const units = mysqlTable("units", {
  id: int("id").autoincrement().primaryKey(),
  organizationId: int("organizationId").notNull(),
  name: varchar("name", { length: 160 }).notNull(),
  city: varchar("city", { length: 120 }),
  status: mysqlEnum("status", ["active", "inactive"]).default("active").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => ({ organizationIdx: index("units_org_idx").on(table.organizationId) }));

export const memberships = mysqlTable("memberships", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  organizationId: int("organizationId").notNull(),
  unitId: int("unitId"),
  role: mysqlEnum("role", ["gestor", "atendente", "distribuidor", "consultor"]).notNull(),
  status: mysqlEnum("status", ["active", "inactive", "invited"]).default("active").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => ({ membershipIdx: uniqueIndex("membership_unique_idx").on(table.userId, table.organizationId, table.unitId) }));

export const suppliers = mysqlTable("suppliers", {
  id: int("id").autoincrement().primaryKey(),
  organizationId: int("organizationId").notNull(),
  name: varchar("name", { length: 160 }).notNull(),
  document: varchar("document", { length: 32 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const products = mysqlTable("products", {
  id: int("id").autoincrement().primaryKey(),
  organizationId: int("organizationId").notNull(),
  name: varchar("name", { length: 180 }).notNull(),
  sku: varchar("sku", { length: 64 }).notNull(),
  category: varchar("category", { length: 100 }),
  unit: varchar("unit", { length: 24 }).default("un").notNull(),
  salePrice: decimal("salePrice", { precision: 12, scale: 2 }).default("0").notNull(),
  averageCost: decimal("averageCost", { precision: 12, scale: 2 }).default("0").notNull(),
  minimumStock: decimal("minimumStock", { precision: 12, scale: 3 }).default("0").notNull(),
  volumePoints: decimal("volumePoints", { precision: 12, scale: 3 }),
  active: mysqlEnum("active", ["yes", "no"]).default("yes").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => ({ productSkuIdx: uniqueIndex("products_org_sku_idx").on(table.organizationId, table.sku) }));

export const inventoryLots = mysqlTable("inventory_lots", {
  id: int("id").autoincrement().primaryKey(),
  unitId: int("unitId").notNull(),
  productId: int("productId").notNull(),
  lotCode: varchar("lotCode", { length: 80 }),
  expiresAt: timestamp("expiresAt"),
  quantity: decimal("quantity", { precision: 12, scale: 3 }).default("0").notNull(),
  averageCost: decimal("averageCost", { precision: 12, scale: 2 }).default("0").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => ({ inventoryIdx: index("inventory_unit_product_idx").on(table.unitId, table.productId) }));

export const clients = mysqlTable("clients", {
  id: int("id").autoincrement().primaryKey(),
  organizationId: int("organizationId").notNull(),
  unitId: int("unitId"),
  name: varchar("name", { length: 160 }).notNull(),
  phone: varchar("phone", { length: 32 }),
  email: varchar("email", { length: 320 }),
  category: mysqlEnum("category", ["cliente_externo", "membro_consumo", "afiliado", "lead"]).notNull(),
  status: mysqlEnum("status", ["active", "at_risk", "inactive"]).default("active").notNull(),
  lastPurchaseAt: timestamp("lastPurchaseAt"),
  purchaseCount: int("purchaseCount").default(0).notNull(),
  averagePurchaseIntervalDays: decimal("averagePurchaseIntervalDays", { precision: 10, scale: 2 }),
  consentMarketing: mysqlEnum("consentMarketing", ["yes", "no"]).default("no").notNull(),
  notes: text("notes"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => ({ clientIdx: index("clients_org_status_idx").on(table.organizationId, table.status) }));

export const clientFollowUps = mysqlTable("client_follow_ups", {
  id: int("id").autoincrement().primaryKey(),
  organizationId: int("organizationId").notNull(),
  unitId: int("unitId"),
  clientId: int("clientId").notNull(),
  lastInteractionAt: timestamp("lastInteractionAt"),
  nextActionAt: timestamp("nextActionAt"),
  nextAction: varchar("nextAction", { length: 180 }).notNull(),
  status: mysqlEnum("status", ["open", "done", "cancelled"]).default("open").notNull(),
  notes: text("notes"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => ({ followUpIdx: index("followups_client_status_idx").on(table.clientId, table.status) }));

export const bioimpedanceAssessments = mysqlTable("bioimpedance_assessments", {
  id: int("id").autoincrement().primaryKey(),
  organizationId: int("organizationId").notNull(),
  unitId: int("unitId").notNull(),
  clientId: int("clientId").notNull(),
  measuredBy: int("measuredBy").notNull(),
  measuredAt: timestamp("measuredAt").notNull(),
  weightKg: decimal("weightKg", { precision: 7, scale: 2 }).notNull(),
  bodyFatPct: decimal("bodyFatPct", { precision: 5, scale: 2 }),
  muscleMassKg: decimal("muscleMassKg", { precision: 7, scale: 2 }),
  visceralFatLevel: decimal("visceralFatLevel", { precision: 5, scale: 2 }),
  bmi: decimal("bmi", { precision: 5, scale: 2 }),
  waterPct: decimal("waterPct", { precision: 5, scale: 2 }),
  basalMetabolicRate: decimal("basalMetabolicRate", { precision: 8, scale: 2 }),
  waistCm: decimal("waistCm", { precision: 6, scale: 2 }),
  notes: text("notes"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => ({ assessmentClientIdx: index("bioimpedance_client_date_idx").on(table.clientId, table.measuredAt), assessmentUnitIdx: index("bioimpedance_unit_date_idx").on(table.unitId, table.measuredAt) }));

export const bioimpedanceAssessmentVersions = mysqlTable("bioimpedance_assessment_versions", {
  id: int("id").autoincrement().primaryKey(),
  assessmentId: int("assessmentId").notNull(),
  organizationId: int("organizationId").notNull(),
  unitId: int("unitId").notNull(),
  clientId: int("clientId").notNull(),
  versionNumber: int("versionNumber").notNull(),
  changedBy: int("changedBy").notNull(),
  changedAt: timestamp("changedAt").defaultNow().notNull(),
  changeReason: varchar("changeReason", { length: 240 }).notNull(),
  measuredAt: timestamp("measuredAt").notNull(),
  weightKg: decimal("weightKg", { precision: 7, scale: 2 }).notNull(),
  bodyFatPct: decimal("bodyFatPct", { precision: 5, scale: 2 }),
  muscleMassKg: decimal("muscleMassKg", { precision: 7, scale: 2 }),
  visceralFatLevel: decimal("visceralFatLevel", { precision: 5, scale: 2 }),
  bmi: decimal("bmi", { precision: 5, scale: 2 }),
  waterPct: decimal("waterPct", { precision: 5, scale: 2 }),
  basalMetabolicRate: decimal("basalMetabolicRate", { precision: 8, scale: 2 }),
  waistCm: decimal("waistCm", { precision: 6, scale: 2 }),
  notes: text("notes"),
}, table => ({ versionAssessmentIdx: index("bioimpedance_versions_assessment_idx").on(table.assessmentId, table.versionNumber) }));

export const sales = mysqlTable("sales", {
  id: int("id").autoincrement().primaryKey(),
  organizationId: int("organizationId").notNull(),
  unitId: int("unitId").notNull(),
  clientId: int("clientId"),
  sellerId: int("sellerId").notNull(),
  subtotal: decimal("subtotal", { precision: 12, scale: 2 }).notNull(),
  discount: decimal("discount", { precision: 12, scale: 2 }).default("0").notNull(),
  total: decimal("total", { precision: 12, scale: 2 }).notNull(),
  paymentMethod: mysqlEnum("paymentMethod", ["pix", "card", "cash", "other"]).notNull(),
  status: mysqlEnum("status", ["paid", "cancelled", "pending"]).default("paid").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => ({ salesIdx: index("sales_unit_created_idx").on(table.unitId, table.createdAt) }));

export const saleItems = mysqlTable("sale_items", {
  id: int("id").autoincrement().primaryKey(),
  saleId: int("saleId").notNull(),
  productId: int("productId").notNull(),
  quantity: decimal("quantity", { precision: 12, scale: 3 }).notNull(),
  unitPrice: decimal("unitPrice", { precision: 12, scale: 2 }).notNull(),
  unitCost: decimal("unitCost", { precision: 12, scale: 2 }).notNull(),
});

export const purchaseDocuments = mysqlTable("purchase_documents", {
  id: int("id").autoincrement().primaryKey(),
  organizationId: int("organizationId").notNull(),
  unitId: int("unitId").notNull(),
  supplierId: int("supplierId"),
  documentNumber: varchar("documentNumber", { length: 80 }),
  sourceKey: varchar("sourceKey", { length: 512 }),
  status: mysqlEnum("status", ["draft", "review", "approved", "rejected"]).default("review").notNull(),
  extractedConfidence: decimal("extractedConfidence", { precision: 5, scale: 2 }),
  reviewedBy: int("reviewedBy"),
  reviewedAt: timestamp("reviewedAt"),
  total: decimal("total", { precision: 12, scale: 2 }).default("0").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const purchaseItems = mysqlTable("purchase_items", {
  id: int("id").autoincrement().primaryKey(),
  purchaseDocumentId: int("purchaseDocumentId").notNull(),
  productId: int("productId"),
  description: varchar("description", { length: 180 }).notNull(),
  quantityExtracted: decimal("quantityExtracted", { precision: 12, scale: 3 }).default("0").notNull(),
  quantityConfirmed: decimal("quantityConfirmed", { precision: 12, scale: 3 }),
  unitCostExtracted: decimal("unitCostExtracted", { precision: 12, scale: 2 }).default("0").notNull(),
  unitCostConfirmed: decimal("unitCostConfirmed", { precision: 12, scale: 2 }),
  reviewed: mysqlEnum("reviewed", ["yes", "no"]).default("no").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const expenses = mysqlTable("expenses", {
  id: int("id").autoincrement().primaryKey(),
  organizationId: int("organizationId").notNull(),
  unitId: int("unitId").notNull(),
  category: varchar("category", { length: 80 }).notNull(),
  description: varchar("description", { length: 180 }).notNull(),
  amount: decimal("amount", { precision: 12, scale: 2 }).notNull(),
  dueAt: timestamp("dueAt"),
  paidAt: timestamp("paidAt"),
  status: mysqlEnum("status", ["planned", "paid", "overdue"]).default("planned").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const auditLogs = mysqlTable("audit_logs", {
  id: int("id").autoincrement().primaryKey(),
  organizationId: int("organizationId").notNull(),
  unitId: int("unitId"),
  userId: int("userId").notNull(),
  action: varchar("action", { length: 80 }).notNull(),
  entity: varchar("entity", { length: 80 }).notNull(),
  entityId: int("entityId"),
  metadata: text("metadata"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;
