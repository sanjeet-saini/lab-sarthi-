-- Optional stable identifier for service-created laboratories, including smoke fixtures.
ALTER TABLE labs ADD COLUMN IF NOT EXISTS slug text;
CREATE UNIQUE INDEX IF NOT EXISTS lab_slug_unique ON labs(slug) WHERE slug IS NOT NULL;
