CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY, username VARCHAR(50) UNIQUE NOT NULL, full_name VARCHAR(100) NOT NULL,
  role VARCHAR(20) NOT NULL, password_hash VARCHAR(200) NOT NULL, active BOOLEAN NOT NULL DEFAULT TRUE,
  token_version INT NOT NULL DEFAULT 0);
ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version INT NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS registrations (
  id SERIAL PRIMARY KEY, username VARCHAR(50) NOT NULL UNIQUE, business_type VARCHAR(30) NOT NULL,
  company_name VARCHAR(150) NOT NULL, nib VARCHAR(30) NOT NULL, npwp VARCHAR(16) NOT NULL, api_type VARCHAR(20) NOT NULL,
  province VARCHAR(80) NOT NULL, city VARCHAR(100) NOT NULL, company_address TEXT NOT NULL, postal_code VARCHAR(10) NOT NULL,
  company_email TEXT NOT NULL, company_phone VARCHAR(40) NOT NULL, fax VARCHAR(40) NOT NULL,
  pic_name VARCHAR(100) NOT NULL, pic_id VARCHAR(16), pic_email VARCHAR(254) NOT NULL, pic_phone VARCHAR(40) NOT NULL,
  agreement_accepted BOOLEAN NOT NULL DEFAULT FALSE, status VARCHAR(30) NOT NULL DEFAULT 'Menunggu Verifikasi',
  reviewed_by VARCHAR(50), reviewed_at TIMESTAMPTZ, review_note TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS ix_registrations_status ON registrations(status,created_at DESC);
CREATE TABLE IF NOT EXISTS registration_documents (
  id SERIAL PRIMARY KEY, registration_id INT NOT NULL REFERENCES registrations(id) ON DELETE CASCADE,
  kind VARCHAR(20) NOT NULL, filename VARCHAR(180) NOT NULL, stored_name VARCHAR(100) NOT NULL,
  size INT NOT NULL, mime_type VARCHAR(80) NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS pi (
  id SERIAL PRIMARY KEY, pi_number VARCHAR(30) UNIQUE NOT NULL, customer VARCHAR(100) NOT NULL, commodity VARCHAR(100) NOT NULL);
CREATE TABLE IF NOT EXISTS ls (
  id SERIAL PRIMARY KEY, ls_number VARCHAR(30) UNIQUE NOT NULL, pi_id INT NOT NULL REFERENCES pi(id),
  stage VARCHAR(30) NOT NULL, prev_stage VARCHAR(30), officer VARCHAR(100),
  submitted_at TIMESTAMPTZ NOT NULL, due_at TIMESTAMPTZ NOT NULL, issued_at TIMESTAMPTZ, stage_entered_at TIMESTAMPTZ,
  weight_kg INT NOT NULL DEFAULT 0, destination VARCHAR(100) NOT NULL DEFAULT '', version INT NOT NULL DEFAULT 1);
CREATE INDEX IF NOT EXISTS ix_ls_stage ON ls(stage);
CREATE TABLE IF NOT EXISTS documents (
  id SERIAL PRIMARY KEY, ls_id INT NOT NULL REFERENCES ls(id) ON DELETE CASCADE, name VARCHAR(100) NOT NULL,
  status VARCHAR(20) NOT NULL, note TEXT, verified_by VARCHAR(50), verified_at TIMESTAMPTZ);
CREATE TABLE IF NOT EXISTS inspections (
  id SERIAL PRIMARY KEY, ls_id INT NOT NULL REFERENCES ls(id) ON DELETE CASCADE, kind VARCHAR(30) NOT NULL,
  inspector VARCHAR(100), inspected_at TIMESTAMPTZ, result VARCHAR(30), notes TEXT);
CREATE TABLE IF NOT EXISTS revisions (
  id SERIAL PRIMARY KEY, ls_id INT NOT NULL REFERENCES ls(id) ON DELETE CASCADE, field VARCHAR(50) NOT NULL,
  old_value VARCHAR(100), new_value VARCHAR(100), reason TEXT, status VARCHAR(20) NOT NULL,
  requested_by VARCHAR(50), requested_at TIMESTAMPTZ DEFAULT now(), decided_by VARCHAR(50), decided_at TIMESTAMPTZ, decision_note TEXT);
CREATE TABLE IF NOT EXISTS stage_history (
  id SERIAL PRIMARY KEY, ls_id INT NOT NULL REFERENCES ls(id) ON DELETE CASCADE, from_stage VARCHAR(30),
  to_stage VARCHAR(30) NOT NULL, by_user VARCHAR(50), note TEXT, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS ls_versions (
  id SERIAL PRIMARY KEY, ls_id INT NOT NULL REFERENCES ls(id) ON DELETE CASCADE, version INT NOT NULL,
  snapshot JSONB NOT NULL, changed_by VARCHAR(50), reason TEXT, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS attachments (
  id SERIAL PRIMARY KEY, ls_id INT NOT NULL REFERENCES ls(id) ON DELETE CASCADE, kind VARCHAR(50),
  filename VARCHAR(200) NOT NULL, stored_name VARCHAR(100) NOT NULL, size INT, uploaded_by VARCHAR(50),
  uploaded_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS notifications (
  id SERIAL PRIMARY KEY, target_role VARCHAR(20), target_user VARCHAR(50), message TEXT NOT NULL, ls_id INT,
  level VARCHAR(10) DEFAULT 'info', dedupe_key VARCHAR(120), created_at TIMESTAMPTZ DEFAULT now());
CREATE UNIQUE INDEX IF NOT EXISTS ux_notif_key ON notifications(dedupe_key);
CREATE TABLE IF NOT EXISTS notification_reads (
  id SERIAL PRIMARY KEY, notification_id INT NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
  username VARCHAR(50) NOT NULL, UNIQUE (notification_id, username));
CREATE TABLE IF NOT EXISTS audit_logs (
  id SERIAL PRIMARY KEY, username VARCHAR(50), action VARCHAR(40) NOT NULL, entity VARCHAR(30),
  entity_id INT, detail TEXT, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS login_attempts (
  id SERIAL PRIMARY KEY, username VARCHAR(50) NOT NULL, ip_address VARCHAR(64), created_at TIMESTAMPTZ DEFAULT now());
ALTER TABLE login_attempts ADD COLUMN IF NOT EXISTS ip_address VARCHAR(64);
CREATE INDEX IF NOT EXISTS ix_login_attempts ON login_attempts(username, created_at);
CREATE INDEX IF NOT EXISTS ix_login_attempts_ip ON login_attempts(ip_address, created_at);
