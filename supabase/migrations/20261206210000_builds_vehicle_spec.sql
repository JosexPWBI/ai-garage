-- Optional trim, body style, and engine for a saved garage car.
-- Nullable text, so existing rows stay valid.
-- The table name stays quoted because public."Builds" already uses that casing.
alter table public."Builds"
  add column if not exists trim text,
  add column if not exists body_style text,
  add column if not exists engine text;
