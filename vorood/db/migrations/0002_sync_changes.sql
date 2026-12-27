-- The ids of the last few changes applied to a row. A device that never got the
-- answer sends its change again; knowing the id keeps that late copy from
-- overwriting a newer change made on another device in between.
ALTER TABLE diary_entries ADD COLUMN recent_changes text[] NOT NULL DEFAULT '{}';
ALTER TABLE profiles ADD COLUMN recent_changes text[] NOT NULL DEFAULT '{}';

-- Changed after restoring an older backup, so devices notice that the server
-- lost data and send what they still have. Revision numbers alone cannot tell.
ALTER TABLE users ADD COLUMN data_epoch uuid NOT NULL DEFAULT gen_random_uuid();
