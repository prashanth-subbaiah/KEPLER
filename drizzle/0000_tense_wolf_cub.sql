CREATE TABLE `simulation_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`name` text NOT NULL,
	`created_at` text NOT NULL,
	`params` text NOT NULL,
	`result` text NOT NULL,
	`survival` text NOT NULL,
	`runway` integer NOT NULL,
	`horizon` integer NOT NULL,
	`trials` integer NOT NULL,
	`duration_ms` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `runs_owner_created` ON `simulation_runs` (`owner`,`created_at`);--> statement-breakpoint
CREATE TABLE `scenarios` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`name` text NOT NULL,
	`created_at` text NOT NULL,
	`params` text NOT NULL,
	`archived` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE INDEX `scenarios_owner_created` ON `scenarios` (`owner`,`created_at`);