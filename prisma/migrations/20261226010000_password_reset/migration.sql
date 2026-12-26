ALTER TABLE "action_tokens" DROP CONSTRAINT "action_tokens_purpose_target_check";
ALTER TABLE "action_tokens" ADD CONSTRAINT "action_tokens_purpose_target_check" CHECK ((("purpose" IN ('verify_email', 'reset_password')) AND "user_id" IS NOT NULL AND "inquiry_id" IS NULL) OR ("purpose" = 'claim_inquiry' AND "user_id" IS NULL AND "inquiry_id" IS NOT NULL));

INSERT INTO "roles" ("id", "name") VALUES (1, 'customer'), (2, 'provider'), (3, 'admin') ON CONFLICT DO NOTHING;
