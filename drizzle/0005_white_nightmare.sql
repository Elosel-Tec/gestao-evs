CREATE TABLE `bioimpedance_assessments` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int NOT NULL,
	`unitId` int NOT NULL,
	`clientId` int NOT NULL,
	`measuredBy` int NOT NULL,
	`measuredAt` timestamp NOT NULL,
	`weightKg` decimal(7,2) NOT NULL,
	`bodyFatPct` decimal(5,2),
	`muscleMassKg` decimal(7,2),
	`visceralFatLevel` decimal(5,2),
	`bmi` decimal(5,2),
	`waterPct` decimal(5,2),
	`basalMetabolicRate` decimal(8,2),
	`waistCm` decimal(6,2),
	`notes` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `bioimpedance_assessments_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `bioimpedance_client_date_idx` ON `bioimpedance_assessments` (`clientId`,`measuredAt`);--> statement-breakpoint
CREATE INDEX `bioimpedance_unit_date_idx` ON `bioimpedance_assessments` (`unitId`,`measuredAt`);