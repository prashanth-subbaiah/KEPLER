CREATE TABLE `activities` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`project_id` text,
	`action` text NOT NULL,
	`entity_id` text NOT NULL,
	`summary` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `activity_owner_created` ON `activities` (`owner`,`created_at`);--> statement-breakpoint
CREATE TABLE `profiles` (
	`owner` text PRIMARY KEY NOT NULL,
	`display_name` text NOT NULL,
	`currency` text DEFAULT 'USD' NOT NULL,
	`horizon` integer DEFAULT 24 NOT NULL,
	`onboarding_complete` integer DEFAULT 0 NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `projects` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`name` text NOT NULL,
	`currency` text DEFAULT 'USD' NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`archived` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `projects_owner` ON `projects` (`owner`,`archived`);--> statement-breakpoint
ALTER TABLE `simulation_runs` ADD `project_id` text REFERENCES projects(id);--> statement-breakpoint
ALTER TABLE `simulation_runs` ADD `currency` text DEFAULT 'USD' NOT NULL;--> statement-breakpoint
ALTER TABLE `simulation_runs` ADD `engine_version` text DEFAULT '2.0' NOT NULL;--> statement-breakpoint
ALTER TABLE `simulation_runs` ADD `request_key` text;--> statement-breakpoint
ALTER TABLE `simulation_runs` ADD `archived` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX `runs_project_created` ON `simulation_runs` (`owner`,`project_id`,`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `runs_idempotency` ON `simulation_runs` (`owner`,`request_key`);--> statement-breakpoint
ALTER TABLE `scenarios` ADD `project_id` text REFERENCES projects(id);--> statement-breakpoint
ALTER TABLE `scenarios` ADD `currency` text DEFAULT 'USD' NOT NULL;--> statement-breakpoint
ALTER TABLE `scenarios` ADD `notes` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `scenarios` ADD `version` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `scenarios` ADD `updated_at` text;