-- Add a private room marker without rebuilding the parent table and its child rows.
-- The paired manager ID remains stable even if the account is removed.
ALTER TABLE chat_rooms ADD COLUMN direct_manager_id TEXT
  CHECK (direct_manager_id IS NULL OR kind = 'support');
CREATE UNIQUE INDEX chat_rooms_direct_pair_idx ON chat_rooms(client_id, direct_manager_id)
  WHERE direct_manager_id IS NOT NULL;
