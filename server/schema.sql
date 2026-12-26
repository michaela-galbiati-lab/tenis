CREATE TABLE IF NOT EXISTS solea_demo_orders (
 id uuid PRIMARY KEY,
 session_hash text NOT NULL,
 request_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 payload jsonb NOT NULL,
 UNIQUE(session_hash,request_id)
);
CREATE INDEX IF NOT EXISTS solea_demo_orders_session ON solea_demo_orders(session_hash,created_at DESC);
CREATE INDEX IF NOT EXISTS solea_demo_orders_time ON solea_demo_orders(created_at);
