CREATE TABLE `ingestion_runs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`source_key` text NOT NULL,
	`status` text NOT NULL,
	`started_at` integer DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`finished_at` integer,
	`seen_count` integer DEFAULT 0,
	`inserted_count` integer DEFAULT 0,
	`updated_count` integer DEFAULT 0,
	`skipped_count` integer DEFAULT 0,
	`error_message` text
);
--> statement-breakpoint
CREATE TABLE `news_items` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`source_key` text NOT NULL,
	`source_type` text NOT NULL,
	`source_name` text NOT NULL,
	`external_id` text NOT NULL,
	`canonical_url` text NOT NULL,
	`canonical_url_hash` text NOT NULL,
	`title` text NOT NULL,
	`normalized_title` text NOT NULL,
	`title_hash` text NOT NULL,
	`excerpt` text,
	`raw_content` text,
	`summary` text,
	`summary_input_hash` text,
	`published_at` integer,
	`authors_json` text,
	`metadata_json` text,
	`created_at` integer DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` integer DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`last_summarized_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `canonical_url_hash_idx` ON `news_items` (`canonical_url_hash`);--> statement-breakpoint
CREATE INDEX `title_hash_idx` ON `news_items` (`title_hash`);--> statement-breakpoint
CREATE INDEX `published_at_idx` ON `news_items` (`published_at`);--> statement-breakpoint
CREATE INDEX `source_key_idx` ON `news_items` (`source_key`);--> statement-breakpoint
CREATE TABLE `source_cursors` (
	`source_key` text PRIMARY KEY NOT NULL,
	`last_success_at` integer,
	`last_seen_published_at` integer,
	`etag` text,
	`last_modified` text,
	`updated_at` integer DEFAULT CURRENT_TIMESTAMP NOT NULL
);
