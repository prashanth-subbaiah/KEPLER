CREATE TABLE `hiring_decisions` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`project_id` text NOT NULL,
	`run_id` text NOT NULL,
	`name` text NOT NULL,
	`currency` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`run_id`) REFERENCES `simulation_runs`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `decisions_by_project` ON `hiring_decisions` (`owner`,`project_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `decision_actuals` (
	`decision_id` text NOT NULL,
	`month` integer NOT NULL,
	`opening_cents` integer NOT NULL,
	`received_cents` integer NOT NULL,
	`paid_cents` integer NOT NULL,
	`closing_cents` integer NOT NULL,
	PRIMARY KEY(`decision_id`, `month`),
	FOREIGN KEY (`decision_id`) REFERENCES `hiring_decisions`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `decision_revisions` (
	`decision_id` text NOT NULL,
	`version` integer NOT NULL,
	`owner` text NOT NULL,
	`request_id` text NOT NULL,
	`fingerprint` text NOT NULL,
	`created_at` text NOT NULL,
	`reason` text NOT NULL,
	`snapshot` text NOT NULL,
	PRIMARY KEY(`decision_id`, `version`),
	FOREIGN KEY (`decision_id`) REFERENCES `hiring_decisions`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `decision_request_replay` ON `decision_revisions` (`owner`,`request_id`);