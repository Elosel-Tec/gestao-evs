CREATE TABLE `bioimpedance_assessment_versions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`assessmentId` int NOT NULL,
	`organizationId` int NOT NULL,
	`unitId` int NOT NULL,
	`clientId` int NOT NULL,
	`versionNumber` int NOT NULL,
	`changedBy` int NOT NULL,
	`changedAt` timestamp NOT NULL DEFAULT (now()),
	`changeReason` varchar(240) NOT NULL,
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
	CONSTRAINT `bioimpedance_assessment_versions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `bioimpedance_versions_assessment_idx` ON `bioimpedance_assessment_versions` (`assessmentId`,`versionNumber`);