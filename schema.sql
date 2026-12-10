CREATE TABLE IF NOT EXISTS site_tools (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  maintenance INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS announcements (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS admin_logs (
  id TEXT PRIMARY KEY,
  action TEXT NOT NULL,
  details TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS site_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

INSERT OR IGNORE INTO site_tools (id,name,enabled,maintenance,updated_at) VALUES
('photo-enhancer','Photo Enhancer',1,0,unixepoch()),
('audio-enhancer','Audio Enhancer',1,0,unixepoch()),
('video-to-audio','Video to Audio',1,0,unixepoch()),
('image-size-converter','Image Size Converter',1,0,unixepoch()),
('image-resizer','Image Resizer',1,0,unixepoch()),
('image-to-base64','Image to Base64',1,0,unixepoch()),
('audio-converter','Audio Converter',1,0,unixepoch()),
('audio-cutter','Audio Cutter',1,0,unixepoch()),
('any-file-to-pdf','Any File to PDF',1,0,unixepoch()),
('text-to-speech','Text to Speech',1,0,unixepoch());

INSERT OR IGNORE INTO site_settings (key,value,updated_at)
VALUES ('site_notice','',unixepoch());

INSERT OR IGNORE INTO site_settings (key,value,updated_at)
VALUES ('maintenance_message','We are updating KK Studio. Please check back soon.',unixepoch());
