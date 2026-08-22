ALTER TABLE `clients` ADD `purchaseCount` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `clients` ADD `averagePurchaseIntervalDays` decimal(10,2);