ALTER TABLE `presets` ADD `setting_groups_json` text;--> statement-breakpoint
ALTER TABLE `tags` ADD `personal_bests_json` text DEFAULT '{}' NOT NULL;