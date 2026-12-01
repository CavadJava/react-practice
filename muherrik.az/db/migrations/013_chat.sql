-- İstifadəçilər arası yazışma (cədvəllər schema.sql-də var): sürətli siyahı və oxunmamış sayı üçün
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS last_message_at TIMESTAMPTZ NOT NULL DEFAULT now();
CREATE INDEX IF NOT EXISTS idx_conv_buyer  ON conversations (buyer_id,  last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_conv_seller ON conversations (seller_id, last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_msg_conv    ON messages (conversation_id, id);
CREATE INDEX IF NOT EXISTS idx_msg_unread  ON messages (conversation_id) WHERE read_at IS NULL;
