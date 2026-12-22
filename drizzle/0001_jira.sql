CREATE TABLE "jira_connection" (
	"lead_id" text PRIMARY KEY NOT NULL,
	"site" text NOT NULL,
	"cloud_id" text,
	"email" text NOT NULL,
	"token" text NOT NULL,
	"token_expires_on" date,
	"boards" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"board_id" integer,
	"project_key" text,
	"points_field" text,
	"columns" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"people" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"ticket_types" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"counted_types" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"work_days" jsonb DEFAULT '[0,1,2,3,4]'::jsonb NOT NULL,
	"warn_days" real DEFAULT 2 NOT NULL,
	"time_zone" text DEFAULT 'UTC' NOT NULL,
	"ready_at" timestamp with time zone,
	"sync_started_at" timestamp with time zone,
	"synced_at" timestamp with time zone,
	"sync_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "jira_sprint" (
	"lead_id" text NOT NULL,
	"id" integer NOT NULL,
	"name" text NOT NULL,
	"active" boolean NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"final_at" timestamp with time zone,
	CONSTRAINT "jira_sprint_lead_id_id_pk" PRIMARY KEY("lead_id","id")
);
--> statement-breakpoint
CREATE TABLE "jira_sprint_ticket" (
	"lead_id" text NOT NULL,
	"sprint_id" integer NOT NULL,
	"ticket_id" text NOT NULL,
	CONSTRAINT "jira_sprint_ticket_lead_id_sprint_id_ticket_id_pk" PRIMARY KEY("lead_id","sprint_id","ticket_id")
);
--> statement-breakpoint
CREATE TABLE "jira_ticket" (
	"lead_id" text NOT NULL,
	"id" text NOT NULL,
	"key" text NOT NULL,
	"title" text NOT NULL,
	"type" text NOT NULL,
	"status_id" text NOT NULL,
	"status_name" text NOT NULL,
	"assignee_id" text,
	"points" real,
	"opened_at" timestamp with time zone NOT NULL,
	"changes" jsonb NOT NULL,
	"work_logs" jsonb NOT NULL,
	CONSTRAINT "jira_ticket_lead_id_id_pk" PRIMARY KEY("lead_id","id")
);
--> statement-breakpoint
ALTER TABLE "member" ADD COLUMN "jira_account_id" text;--> statement-breakpoint
ALTER TABLE "jira_connection" ADD CONSTRAINT "jira_connection_lead_id_user_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jira_sprint" ADD CONSTRAINT "jira_sprint_lead_id_jira_connection_lead_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."jira_connection"("lead_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jira_sprint_ticket" ADD CONSTRAINT "jira_sprint_ticket_lead_id_jira_connection_lead_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."jira_connection"("lead_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jira_ticket" ADD CONSTRAINT "jira_ticket_lead_id_jira_connection_lead_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."jira_connection"("lead_id") ON DELETE cascade ON UPDATE no action;