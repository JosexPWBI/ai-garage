-- Store the advisor's answer with each saved build.
-- Nullable text, so existing rows stay valid and the add does not rewrite the table.
-- The table name stays quoted because public."Builds" already uses that casing.
alter table public."Builds"
  add column if not exists ai_advice text;
