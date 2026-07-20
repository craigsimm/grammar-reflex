CREATE TABLE `library_meta` (`user_id` text PRIMARY KEY NOT NULL,`seed_version` text NOT NULL,`collection_ids_json` text DEFAULT '[]' NOT NULL,`difficulties_json` text DEFAULT '["N5","N4","N3","N2"]' NOT NULL,`session_size` integer DEFAULT 10 NOT NULL,`created_at` text NOT NULL,`updated_at` text NOT NULL);
--> statement-breakpoint
CREATE TABLE `collections` (`user_id` text NOT NULL,`id` text NOT NULL,`name` text NOT NULL,`position` integer DEFAULT 0 NOT NULL,`deleted_at` text,`created_at` text NOT NULL,`updated_at` text NOT NULL,PRIMARY KEY(`user_id`,`id`));
--> statement-breakpoint
CREATE TABLE `collection_phrases` (`user_id` text NOT NULL,`id` text NOT NULL,`collection_id` text NOT NULL,`english` text NOT NULL,`japanese` text NOT NULL,`normalized_japanese` text NOT NULL,`romaji` text NOT NULL,`difficulty` text NOT NULL,`position` integer DEFAULT 0 NOT NULL,`revision` integer DEFAULT 1 NOT NULL,`deleted_at` text,`created_at` text NOT NULL,`updated_at` text NOT NULL,PRIMARY KEY(`user_id`,`id`));
--> statement-breakpoint
CREATE TABLE `phrase_states` (`user_id` text NOT NULL,`canonical_key` text NOT NULL,`mastery_percent` integer DEFAULT 0 NOT NULL,`correct_streak` integer DEFAULT 0 NOT NULL,`next_due_at` text,`last_attempt_at` text,`last_recall_band` text,`attempt_count` integer DEFAULT 0 NOT NULL,PRIMARY KEY(`user_id`,`canonical_key`));
--> statement-breakpoint
CREATE TABLE `study_sessions` (`id` text PRIMARY KEY NOT NULL,`user_id` text NOT NULL,`desired_count` integer,`answered_count` integer DEFAULT 0 NOT NULL,`difficulties_json` text NOT NULL,`status` text DEFAULT 'active' NOT NULL,`created_at` text NOT NULL,`last_active_at` text NOT NULL);
--> statement-breakpoint
CREATE TABLE `study_session_collections` (`session_id` text NOT NULL,`user_id` text NOT NULL,`collection_id` text NOT NULL,PRIMARY KEY(`session_id`,`collection_id`));
--> statement-breakpoint
CREATE TABLE `phrase_attempts` (`id` text PRIMARY KEY NOT NULL,`client_attempt_id` text NOT NULL,`user_id` text NOT NULL,`session_id` text NOT NULL,`phrase_id` text NOT NULL,`canonical_key` text NOT NULL,`english_snapshot` text NOT NULL,`expected_snapshot` text NOT NULL,`response_text` text NOT NULL,`normalized_response` text NOT NULL,`is_correct` integer NOT NULL,`elapsed_ms` integer NOT NULL,`recall_band` text NOT NULL,`result_json` text DEFAULT '{}' NOT NULL,`created_at` text NOT NULL);
--> statement-breakpoint
CREATE TABLE `phrase_errors` (`id` text PRIMARY KEY NOT NULL,`attempt_id` text NOT NULL UNIQUE,`user_id` text NOT NULL,`phrase_id` text NOT NULL,`canonical_key` text NOT NULL,`fingerprint` text NOT NULL,`diff_json` text NOT NULL,`classification_json` text DEFAULT '{}' NOT NULL,`status` text DEFAULT 'pending' NOT NULL,`model` text DEFAULT '' NOT NULL,`prompt_version` text DEFAULT '' NOT NULL,`latency_ms` integer DEFAULT 0 NOT NULL,`confidence` real DEFAULT 0 NOT NULL,`created_at` text NOT NULL,`updated_at` text NOT NULL);
--> statement-breakpoint
CREATE TABLE `phrase_helpers` (`id` text PRIMARY KEY NOT NULL,`user_id` text NOT NULL,`canonical_key` text NOT NULL,`content_hash` text NOT NULL,`kind` text NOT NULL,`content_json` text NOT NULL,`status` text NOT NULL,`model` text NOT NULL,`prompt_version` text NOT NULL,`latency_ms` integer NOT NULL,`created_at` text NOT NULL,`updated_at` text NOT NULL);
--> statement-breakpoint
CREATE INDEX `collections_user_active_idx` ON `collections` (`user_id`,`deleted_at`);
--> statement-breakpoint
CREATE INDEX `phrases_collection_active_idx` ON `collection_phrases` (`user_id`,`collection_id`,`deleted_at`);
--> statement-breakpoint
CREATE INDEX `phrases_canonical_idx` ON `collection_phrases` (`user_id`,`normalized_japanese`);
--> statement-breakpoint
CREATE INDEX `phrase_states_due_idx` ON `phrase_states` (`user_id`,`next_due_at`);
--> statement-breakpoint
CREATE INDEX `study_sessions_user_idx` ON `study_sessions` (`user_id`,`last_active_at`);
--> statement-breakpoint
CREATE UNIQUE INDEX `phrase_attempts_user_client_idx` ON `phrase_attempts` (`user_id`,`client_attempt_id`);
--> statement-breakpoint
CREATE INDEX `phrase_attempts_canonical_idx` ON `phrase_attempts` (`user_id`,`canonical_key`,`created_at`);
--> statement-breakpoint
CREATE INDEX `phrase_attempts_session_idx` ON `phrase_attempts` (`session_id`,`created_at`);
--> statement-breakpoint
CREATE INDEX `phrase_errors_fingerprint_idx` ON `phrase_errors` (`user_id`,`canonical_key`,`fingerprint`);
--> statement-breakpoint
CREATE UNIQUE INDEX `phrase_helpers_cache_idx` ON `phrase_helpers` (`user_id`,`canonical_key`,`content_hash`,`kind`);
--> statement-breakpoint
DROP TABLE `profiles`;
--> statement-breakpoint
DROP TABLE `profile_facts`;
--> statement-breakpoint
DROP TABLE `topic_preferences`;
--> statement-breakpoint
DROP TABLE `grammar_points`;
--> statement-breakpoint
DROP TABLE `learner_grammar_state`;
--> statement-breakpoint
DROP TABLE `practice_runs`;
--> statement-breakpoint
DROP TABLE `scenarios`;
--> statement-breakpoint
DROP TABLE `attempts`;
--> statement-breakpoint
DROP TABLE `attempt_scores`;
--> statement-breakpoint
DROP TABLE `hint_events`;
--> statement-breakpoint
DROP TABLE `issue_reports`;
