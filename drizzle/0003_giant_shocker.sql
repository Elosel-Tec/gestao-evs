CREATE TABLE `client_follow_ups` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organizationId` int NOT NULL,
	`unitId` int,
	`clientId` int NOT NULL,
	`lastInteractionAt` timestamp,
	`nextActionAt` timestamp,
	`nextAction` varchar(180) NOT NULL,
	`status` enum('open','done','cancelled') NOT NULL DEFAULT 'open',
	`notes` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `client_follow_ups_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `followups_client_status_idx` ON `client_follow_ups` (`clientId`,`status`);