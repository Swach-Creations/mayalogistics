ALTER TABLE shipments ADD COLUMN IF NOT EXISTS inquiry_id uuid REFERENCES inquiries(id);
ALTER TABLE shipments ADD COLUMN IF NOT EXISTS carrier_scan_at timestamptz;
ALTER TABLE shipments ADD COLUMN IF NOT EXISTS driver_link_digest text;
ALTER TABLE shipments ADD COLUMN IF NOT EXISTS driver_link_expires_at timestamptz;

CREATE INDEX IF NOT EXISTS shipments_inquiry_idx ON shipments(inquiry_id) WHERE inquiry_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS shipments_driver_link_idx ON shipments(driver_link_digest) WHERE driver_link_digest IS NOT NULL;
