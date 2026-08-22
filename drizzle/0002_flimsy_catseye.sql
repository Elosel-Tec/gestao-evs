CREATE TABLE `purchase_items` (
	`id` int AUTO_INCREMENT NOT NULL,
	`purchaseDocumentId` int NOT NULL,
	`productId` int,
	`description` varchar(180) NOT NULL,
	`quantityExtracted` decimal(12,3) NOT NULL DEFAULT '0',
	`quantityConfirmed` decimal(12,3),
	`unitCostExtracted` decimal(12,2) NOT NULL DEFAULT '0',
	`unitCostConfirmed` decimal(12,2),
	`reviewed` enum('yes','no') NOT NULL DEFAULT 'no',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `purchase_items_id` PRIMARY KEY(`id`)
);
