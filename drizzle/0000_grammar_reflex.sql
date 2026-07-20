CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`display_name` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_unique` ON `users` (`email`);
--> statement-breakpoint
CREATE TABLE `profiles` (
	`user_id` text PRIMARY KEY NOT NULL,
	`preferred_name` text DEFAULT '' NOT NULL,
	`level` text DEFAULT 'N5' NOT NULL,
	`goals_json` text DEFAULT '[]' NOT NULL,
	`interests_json` text DEFAULT '[]' NOT NULL,
	`politeness` text DEFAULT 'polite' NOT NULL,
	`onboarding_step` integer DEFAULT 0 NOT NULL,
	`onboarding_complete` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `profile_facts` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`kind` text NOT NULL,
	`value` text NOT NULL,
	`enabled` integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `topic_preferences` (
	`user_id` text NOT NULL,
	`topic` text NOT NULL,
	`weight` real DEFAULT 0.5 NOT NULL,
	`excluded` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`user_id`, `topic`)
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`user_id` text PRIMARY KEY NOT NULL,
	`theme` text DEFAULT 'system' NOT NULL,
	`text_size` text DEFAULT 'standard' NOT NULL,
	`furigana` integer DEFAULT 1 NOT NULL,
	`romaji` integer DEFAULT 0 NOT NULL,
	`translations` integer DEFAULT 1 NOT NULL,
	`reduced_motion` integer DEFAULT 0 NOT NULL,
	`feedback_detail` text DEFAULT 'brief' NOT NULL
);
--> statement-breakpoint
CREATE TABLE `grammar_points` (
	`id` text PRIMARY KEY NOT NULL,
	`level` text NOT NULL,
	`title` text NOT NULL,
	`structure` text NOT NULL,
	`intention` text NOT NULL,
	`construction` text NOT NULL,
	`constraints_json` text NOT NULL,
	`examples_json` text NOT NULL,
	`search_terms_json` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `learner_grammar_state` (
	`user_id` text NOT NULL,
	`grammar_id` text NOT NULL,
	`studied` integer DEFAULT 0 NOT NULL,
	`mastery_score` real DEFAULT 2 NOT NULL,
	`target_score` real DEFAULT 2 NOT NULL,
	`recall_score` real DEFAULT 2 NOT NULL,
	`independence_score` real DEFAULT 2 NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`hint_count` integer DEFAULT 0 NOT NULL,
	`strong_streak` integer DEFAULT 0 NOT NULL,
	`next_due_at` text,
	`last_practiced_at` text,
	PRIMARY KEY(`user_id`, `grammar_id`)
);
--> statement-breakpoint
CREATE TABLE `practice_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`mode` text NOT NULL,
	`target_grammar_id` text,
	`desired_count` integer NOT NULL,
	`answered_count` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	`last_active_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `scenarios` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`run_id` text NOT NULL,
	`grammar_id` text NOT NULL,
	`difficulty` integer DEFAULT 2 NOT NULL,
	`situation` text NOT NULL,
	`goal` text NOT NULL,
	`semantic_requirements_json` text NOT NULL,
	`hints_json` text NOT NULL,
	`reference_answers_json` text NOT NULL,
	`topic_tags_json` text NOT NULL,
	`fact_ids_json` text NOT NULL,
	`signature` text NOT NULL,
	`model` text NOT NULL,
	`prompt_version` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `scenarios_user_created_idx` ON `scenarios` (`user_id`, `created_at`);
--> statement-breakpoint
CREATE TABLE `attempts` (
	`id` text PRIMARY KEY NOT NULL,
	`client_attempt_id` text NOT NULL,
	`user_id` text NOT NULL,
	`scenario_id` text NOT NULL,
	`response_text` text NOT NULL,
	`outcome` text NOT NULL,
	`target_success` integer NOT NULL,
	`assessment_json` text NOT NULL,
	`started_at_ms` integer NOT NULL,
	`first_input_at_ms` integer,
	`submitted_at_ms` integer NOT NULL,
	`pause_count` integer NOT NULL,
	`edit_count` integer NOT NULL,
	`large_rewrite_count` integer NOT NULL,
	`hint_level` integer NOT NULL,
	`pending` integer DEFAULT 0 NOT NULL,
	`model` text NOT NULL,
	`prompt_version` text NOT NULL,
	`latency_ms` integer NOT NULL,
	`confidence` real NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `attempts_user_created_idx` ON `attempts` (`user_id`, `created_at`);
--> statement-breakpoint
CREATE INDEX `attempts_scenario_idx` ON `attempts` (`scenario_id`);
--> statement-breakpoint
CREATE UNIQUE INDEX `attempts_user_client_idx` ON `attempts` (`user_id`, `client_attempt_id`);
--> statement-breakpoint
CREATE TABLE `attempt_scores` (
	`attempt_id` text NOT NULL,
	`dimension` text NOT NULL,
	`score` real NOT NULL,
	PRIMARY KEY(`attempt_id`, `dimension`)
);
--> statement-breakpoint
CREATE TABLE `hint_events` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`scenario_id` text NOT NULL,
	`level` integer NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `issue_reports` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`scenario_id` text NOT NULL,
	`reason` text NOT NULL,
	`details` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL
);
