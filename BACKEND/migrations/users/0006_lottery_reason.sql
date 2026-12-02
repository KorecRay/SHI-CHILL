-- Why an entry did not win: 'conflict' = skipped because it overlaps a course the student already holds or won.
-- `won` stays for existing readers; reason = 'won' exactly when won = 1.
ALTER TABLE lottery_results ADD COLUMN reason TEXT CHECK (reason IN ('won', 'lost', 'conflict'));
UPDATE lottery_results SET reason = CASE won WHEN 1 THEN 'won' ELSE 'lost' END WHERE reason IS NULL;
