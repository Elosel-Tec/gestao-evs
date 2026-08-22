CREATE TABLE `audit_logs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int NOT NULL,
	`unitId` int,
	`userId` int NOT NULL,
	`action` varchar(80) NOT NULL,
	`entity` varchar(80) NOT NULL,
	`entityId` int,
	`metadata` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `audit_logs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `clients` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int NOT NULL,
	`unitId` int,
	`name` varchar(160) NOT NULL,
	`phone` varchar(32),
	`email` varchar(320),
	`category` enum('cliente_externo','membro_consumo','afiliado','lead') NOT NULL,
	`status` enum('active','at_risk','inactive') NOT NULL DEFAULT 'active',
	`lastPurchaseAt` timestamp,
	`consentMarketing` enum('yes','no') NOT NULL DEFAULT 'no',
	`notes` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `clients_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `expenses` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int NOT NULL,
	`unitId` int NOT NULL,
	`category` varchar(80) NOT NULL,
	`description` varchar(180) NOT NULL,
	`amount` decimal(12,2) NOT NULL,
	`dueAt` timestamp,
	`paidAt` timestamp,
	`status` enum('planned','paid','overdue') NOT NULL DEFAULT 'planned',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `expenses_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `inventory_lots` (
	`id` int AUTO_INCREMENT NOT NULL,
	`unitId` int NOT NULL,
	`productId` int NOT NULL,
	`lotCode` varchar(80),
	`expiresAt` timestamp,
	`quantity` decimal(12,3) NOT NULL DEFAULT '0',
	`averageCost` decimal(12,2) NOT NULL DEFAULT '0',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `inventory_lots_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `memberships` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`organizationId` int NOT NULL,
	`unitId` int,
	`role` enum('gestor','atendente','distribuidor','consultor') NOT NULL,
	`status` enum('active','inactive','invited') NOT NULL DEFAULT 'active',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `memberships_id` PRIMARY KEY(`id`),
	CONSTRAINT `membership_unique_idx` UNIQUE(`userId`,`organizationId`,`unitId`)
);
--> statement-breakpoint
CREATE TABLE `organizations` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(160) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `organizations_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `products` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int NOT NULL,
	`name` varchar(180) NOT NULL,
	`sku` varchar(64) NOT NULL,
	`category` varchar(100),
	`unit` varchar(24) NOT NULL DEFAULT 'un',
	`salePrice` decimal(12,2) NOT NULL DEFAULT '0',
	`averageCost` decimal(12,2) NOT NULL DEFAULT '0',
	`minimumStock` decimal(12,3) NOT NULL DEFAULT '0',
	`volumePoints` decimal(12,3),
	`active` enum('yes','no') NOT NULL DEFAULT 'yes',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `products_id` PRIMARY KEY(`id`),
	CONSTRAINT `products_org_sku_idx` UNIQUE(`organizationId`,`sku`)
);
--> statement-breakpoint
CREATE TABLE `purchase_documents` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int NOT NULL,
	`unitId` int NOT NULL,
	`supplierId` int,
	`documentNumber` varchar(80),
	`sourceKey` varchar(512),
	`status` enum('draft','review','approved','rejected') NOT NULL DEFAULT 'review',
	`extractedConfidence` decimal(5,2),
	`reviewedBy` int,
	`reviewedAt` timestamp,
	`total` decimal(12,2) NOT NULL DEFAULT '0',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `purchase_documents_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `sale_items` (
	`id` int AUTO_INCREMENT NOT NULL,
	`saleId` int NOT NULL,
	`productId` int NOT NULL,
	`quantity` decimal(12,3) NOT NULL,
	`unitPrice` decimal(12,2) NOT NULL,
	`unitCost` decimal(12,2) NOT NULL,
	CONSTRAINT `sale_items_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `sales` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int NOT NULL,
	`unitId` int NOT NULL,
	`clientId` int,
	`sellerId` int NOT NULL,
	`subtotal` decimal(12,2) NOT NULL,
	`discount` decimal(12,2) NOT NULL DEFAULT '0',
	`total` decimal(12,2) NOT NULL,
	`paymentMethod` enum('pix','card','cash','other') NOT NULL,
	`status` enum('paid','cancelled','pending') NOT NULL DEFAULT 'paid',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `sales_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `suppliers` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int NOT NULL,
	`name` varchar(160) NOT NULL,
	`document` varchar(32),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `suppliers_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `units` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int NOT NULL,
	`name` varchar(160) NOT NULL,
	`city` varchar(120),
	`status` enum('active','inactive') NOT NULL DEFAULT 'active',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `units_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `clients_org_status_idx` ON `clients` (`organizationId`,`status`);--> statement-breakpoint
CREATE INDEX `inventory_unit_product_idx` ON `inventory_lots` (`unitId`,`productId`);--> statement-breakpoint
CREATE INDEX `sales_unit_created_idx` ON `sales` (`unitId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `units_org_idx` ON `units` (`organizationId`);