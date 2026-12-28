CREATE TABLE conversations (
  id UUID PRIMARY KEY,
  scene_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  ask_price INTEGER NOT NULL CHECK (ask_price > 0),
  deal_price INTEGER CHECK (deal_price IS NULL OR deal_price > 0),
  turn_number INTEGER NOT NULL DEFAULT 0 CHECK (turn_number >= 0),
  status TEXT NOT NULL CHECK (status IN ('active', 'finished')),
  end_reason TEXT CHECK (end_reason IS NULL OR end_reason IN ('deal', 'walk_away', 'turn_limit')),
  next_message_number INTEGER NOT NULL DEFAULT 2 CHECK (next_message_number >= 2),
  turns JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(turns) = 'array'),
  busy_token UUID,
  busy_until TIMESTAMPTZ
);

CREATE INDEX conversations_expiration_idx ON conversations (expires_at);
CREATE INDEX conversations_oldest_idx ON conversations (created_at, id);

CREATE TABLE messages (
  conversation_id UUID NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  sequence INTEGER NOT NULL CHECK (sequence > 0),
  role TEXT NOT NULL CHECK (role IN ('player', 'shopkeeper')),
  content JSONB NOT NULL CHECK (jsonb_typeof(content) = 'object'),
  created_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (conversation_id, id),
  UNIQUE (conversation_id, sequence)
);
