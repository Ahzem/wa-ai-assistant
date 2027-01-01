use std::fs;
use std::path::Path;
use std::sync::{Arc, Mutex};

use anyhow::{Context, Result};
use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::config::{normalize_contact_key, AppSettings, CacheStats, ContactPreference};
use crate::logging::app_data_dir;

const MAX_CACHE_ENTRIES: i64 = 5000;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CachedTranslation {
    pub translated_text: String,
    pub detected_language: String,
    pub detected_code: String,
    pub skipped_same_language: bool,
}

#[derive(Clone)]
pub struct Store {
    conn: Arc<Mutex<Connection>>,
}

impl Store {
    pub fn open_default() -> Result<Self> {
        let dir = app_data_dir();
        fs::create_dir_all(&dir).with_context(|| format!("create dir {}", dir.display()))?;
        Self::open(&dir.join("assistant.db"))
    }

    pub fn open(path: &Path) -> Result<Self> {
        let conn = Connection::open(path)
            .with_context(|| format!("open SQLite database {}", path.display()))?;
        conn.execute_batch(
            r#"
            PRAGMA journal_mode = WAL;
            PRAGMA synchronous = NORMAL;
            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value_json TEXT NOT NULL,
                updated_at INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS contact_preferences (
                contact_key TEXT PRIMARY KEY,
                display_name TEXT NOT NULL,
                is_group INTEGER NOT NULL DEFAULT 0,
                incoming_target_lang TEXT,
                outgoing_target_lang TEXT,
                default_tone TEXT,
                auto_translate_incoming INTEGER,
                show_translations INTEGER,
                updated_at INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS translation_cache (
                cache_key TEXT PRIMARY KEY,
                translated_text TEXT NOT NULL,
                detected_language TEXT NOT NULL,
                detected_code TEXT NOT NULL,
                skipped_same_language INTEGER NOT NULL DEFAULT 0,
                created_at INTEGER NOT NULL
            );
            "#,
        )?;
        Ok(Self {
            conn: Arc::new(Mutex::new(conn)),
        })
    }

    #[cfg(test)]
    pub fn open_in_memory() -> Result<Self> {
        let conn = Connection::open_in_memory()?;
        conn.execute_batch(
            r#"
            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value_json TEXT NOT NULL,
                updated_at INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS contact_preferences (
                contact_key TEXT PRIMARY KEY,
                display_name TEXT NOT NULL,
                is_group INTEGER NOT NULL DEFAULT 0,
                incoming_target_lang TEXT,
                outgoing_target_lang TEXT,
                default_tone TEXT,
                auto_translate_incoming INTEGER,
                show_translations INTEGER,
                updated_at INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS translation_cache (
                cache_key TEXT PRIMARY KEY,
                translated_text TEXT NOT NULL,
                detected_language TEXT NOT NULL,
                detected_code TEXT NOT NULL,
                skipped_same_language INTEGER NOT NULL DEFAULT 0,
                created_at INTEGER NOT NULL
            );
            "#,
        )?;
        Ok(Self {
            conn: Arc::new(Mutex::new(conn)),
        })
    }

    pub fn load_settings(&self) -> Result<AppSettings> {
        let conn = self.conn.lock().expect("store lock");
        let raw: Option<String> = conn
            .query_row(
                "SELECT value_json FROM settings WHERE key = 'global'",
                [],
                |row| row.get(0),
            )
            .optional()?;
        match raw {
            Some(json) => {
                // Merge gracefully with defaults if new fields are added later
                let parsed: Result<AppSettings, _> = serde_json::from_str(&json);
                Ok(parsed.unwrap_or_default())
            }
            None => Ok(AppSettings::default()),
        }
    }

    pub fn save_settings(&self, settings: &AppSettings) -> Result<()> {
        let json = serde_json::to_string(settings)?;
        let now = Utc::now().timestamp();
        let conn = self.conn.lock().expect("store lock");
        conn.execute(
            "INSERT INTO settings (key, value_json, updated_at) VALUES ('global', ?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at",
            params![json, now],
        )?;
        Ok(())
    }

    pub fn list_contact_preferences(&self) -> Result<Vec<ContactPreference>> {
        let conn = self.conn.lock().expect("store lock");
        let mut stmt = conn.prepare(
            "SELECT contact_key, display_name, is_group, incoming_target_lang, outgoing_target_lang,
                    default_tone, auto_translate_incoming, show_translations, updated_at
             FROM contact_preferences
             ORDER BY display_name COLLATE NOCASE ASC",
        )?;
        let rows = stmt.query_map([], row_to_contact_pref)?;
        let mut list = Vec::new();
        for r in rows {
            list.push(r?);
        }
        Ok(list)
    }

    #[cfg(test)]
    pub fn get_contact_preference(&self, name_or_key: &str) -> Result<Option<ContactPreference>> {
        let key = normalize_contact_key(name_or_key);
        if key.is_empty() {
            return Ok(None);
        }
        let conn = self.conn.lock().expect("store lock");
        let pref = conn
            .query_row(
                "SELECT contact_key, display_name, is_group, incoming_target_lang, outgoing_target_lang,
                        default_tone, auto_translate_incoming, show_translations, updated_at
                 FROM contact_preferences WHERE contact_key = ?1",
                params![key],
                row_to_contact_pref,
            )
            .optional()?;
        Ok(pref)
    }

    pub fn upsert_contact_preference(&self, mut pref: ContactPreference) -> Result<ContactPreference> {
        let key = normalize_contact_key(if pref.contact_key.trim().is_empty() {
            &pref.display_name
        } else {
            &pref.contact_key
        });
        pref.contact_key = key;
        if pref.display_name.trim().is_empty() {
            pref.display_name = pref.contact_key.clone();
        }
        pref.updated_at = Utc::now().timestamp();

        let conn = self.conn.lock().expect("store lock");
        conn.execute(
            "INSERT INTO contact_preferences (
                contact_key, display_name, is_group, incoming_target_lang, outgoing_target_lang,
                default_tone, auto_translate_incoming, show_translations, updated_at
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
             ON CONFLICT(contact_key) DO UPDATE SET
                display_name = excluded.display_name,
                is_group = excluded.is_group,
                incoming_target_lang = excluded.incoming_target_lang,
                outgoing_target_lang = excluded.outgoing_target_lang,
                default_tone = excluded.default_tone,
                auto_translate_incoming = excluded.auto_translate_incoming,
                show_translations = excluded.show_translations,
                updated_at = excluded.updated_at",
            params![
                pref.contact_key,
                pref.display_name,
                pref.is_group as i32,
                pref.incoming_target_lang,
                pref.outgoing_target_lang,
                pref.default_tone,
                pref.auto_translate_incoming.map(|b| b as i32),
                pref.show_translations.map(|b| b as i32),
                pref.updated_at,
            ],
        )?;
        Ok(pref)
    }

    pub fn delete_contact_preference(&self, name_or_key: &str) -> Result<()> {
        let key = normalize_contact_key(name_or_key);
        let conn = self.conn.lock().expect("store lock");
        conn.execute(
            "DELETE FROM contact_preferences WHERE contact_key = ?1",
            params![key],
        )?;
        Ok(())
    }

    pub fn make_cache_key(
        model: &str,
        source_lang: &str,
        target_lang: &str,
        text: &str,
    ) -> String {
        let mut hasher = Sha256::new();
        hasher.update(model.trim().to_lowercase().as_bytes());
        hasher.update(b"\x1f");
        hasher.update(source_lang.trim().to_lowercase().as_bytes());
        hasher.update(b"\x1f");
        hasher.update(target_lang.trim().to_lowercase().as_bytes());
        hasher.update(b"\x1f");
        hasher.update(text.as_bytes());
        hex::encode(hasher.finalize())
    }

    pub fn get_cached_translation(&self, cache_key: &str) -> Result<Option<CachedTranslation>> {
        let conn = self.conn.lock().expect("store lock");
        let item = conn
            .query_row(
                "SELECT translated_text, detected_language, detected_code, skipped_same_language
                 FROM translation_cache WHERE cache_key = ?1",
                params![cache_key],
                |row| {
                    Ok(CachedTranslation {
                        translated_text: row.get(0)?,
                        detected_language: row.get(1)?,
                        detected_code: row.get(2)?,
                        skipped_same_language: row.get::<_, i32>(3)? != 0,
                    })
                },
            )
            .optional()?;
        Ok(item)
    }

    pub fn put_cached_translation(&self, cache_key: &str, entry: &CachedTranslation) -> Result<()> {
        let now = Utc::now().timestamp();
        let conn = self.conn.lock().expect("store lock");
        conn.execute(
            "INSERT INTO translation_cache (
                cache_key, translated_text, detected_language, detected_code, skipped_same_language, created_at
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
             ON CONFLICT(cache_key) DO UPDATE SET
                translated_text = excluded.translated_text,
                detected_language = excluded.detected_language,
                detected_code = excluded.detected_code,
                skipped_same_language = excluded.skipped_same_language,
                created_at = excluded.created_at",
            params![
                cache_key,
                entry.translated_text,
                entry.detected_language,
                entry.detected_code,
                entry.skipped_same_language as i32,
                now
            ],
        )?;

        // Bound cache growth
        let count: i64 =
            conn.query_row("SELECT COUNT(*) FROM translation_cache", [], |r| r.get(0))?;
        if count > MAX_CACHE_ENTRIES {
            let excess = count - MAX_CACHE_ENTRIES;
            conn.execute(
                "DELETE FROM translation_cache WHERE cache_key IN (
                    SELECT cache_key FROM translation_cache ORDER BY created_at ASC LIMIT ?1
                 )",
                params![excess],
            )?;
        }
        Ok(())
    }

    pub fn clear_cache(&self) -> Result<u64> {
        let conn = self.conn.lock().expect("store lock");
        let deleted = conn.execute("DELETE FROM translation_cache", [])?;
        Ok(deleted as u64)
    }

    pub fn cache_stats(&self) -> Result<CacheStats> {
        let conn = self.conn.lock().expect("store lock");
        let (count, bytes): (i64, i64) = conn.query_row(
            "SELECT COUNT(*), COALESCE(SUM(LENGTH(translated_text) + LENGTH(cache_key) + 32), 0) FROM translation_cache",
            [],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )?;
        Ok(CacheStats {
            entry_count: count as u64,
            approx_bytes: bytes as u64,
        })
    }
}

fn row_to_contact_pref(row: &rusqlite::Row<'_>) -> rusqlite::Result<ContactPreference> {
    Ok(ContactPreference {
        contact_key: row.get(0)?,
        display_name: row.get(1)?,
        is_group: row.get::<_, i32>(2)? != 0,
        incoming_target_lang: row.get(3)?,
        outgoing_target_lang: row.get(4)?,
        default_tone: row.get(5)?,
        auto_translate_incoming: row.get::<_, Option<i32>>(6)?.map(|v| v != 0),
        show_translations: row.get::<_, Option<i32>>(7)?.map(|v| v != 0),
        updated_at: row.get(8)?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn settings_round_trip() {
        let store = Store::open_in_memory().unwrap();
        let mut s = store.load_settings().unwrap();
        assert_eq!(s.incoming_target_language, "Tamil");
        s.incoming_target_language = "Sinhala".to_string();
        s.translate_groups = true;
        store.save_settings(&s).unwrap();

        let loaded = store.load_settings().unwrap();
        assert_eq!(loaded.incoming_target_language, "Sinhala");
        assert!(loaded.translate_groups);
    }

    #[test]
    fn contact_preferences_crud() {
        let store = Store::open_in_memory().unwrap();
        let pref = ContactPreference {
            contact_key: "".to_string(),
            display_name: "Ahmed Supplier".to_string(),
            is_group: false,
            incoming_target_lang: Some("Tamil".to_string()),
            outgoing_target_lang: Some("Arabic".to_string()),
            default_tone: Some("Friendly".to_string()),
            auto_translate_incoming: Some(true),
            show_translations: None,
            updated_at: 0,
        };
        let saved = store.upsert_contact_preference(pref).unwrap();
        assert_eq!(saved.contact_key, "ahmed supplier");

        let fetched = store.get_contact_preference("  AHMED   SUPPLIER ").unwrap().unwrap();
        assert_eq!(fetched.outgoing_target_lang.as_deref(), Some("Arabic"));
        assert_eq!(fetched.auto_translate_incoming, Some(true));
        assert_eq!(fetched.show_translations, None);

        assert_eq!(store.list_contact_preferences().unwrap().len(), 1);
        store.delete_contact_preference("ahmed supplier").unwrap();
        assert!(store.get_contact_preference("ahmed supplier").unwrap().is_none());
    }

    #[test]
    fn cache_round_trip_and_clear() {
        let store = Store::open_in_memory().unwrap();
        let key = Store::make_cache_key("gemini-2.5-flash", "auto", "Tamil", "Hello");
        assert!(store.get_cached_translation(&key).unwrap().is_none());
        store
            .put_cached_translation(
                &key,
                &CachedTranslation {
                    translated_text: "வணக்கம்".to_string(),
                    detected_language: "English".to_string(),
                    detected_code: "en".to_string(),
                    skipped_same_language: false,
                },
            )
            .unwrap();
        let hit = store.get_cached_translation(&key).unwrap().unwrap();
        assert_eq!(hit.translated_text, "வணக்கம்");
        assert_eq!(store.cache_stats().unwrap().entry_count, 1);
        assert_eq!(store.clear_cache().unwrap(), 1);
        assert_eq!(store.cache_stats().unwrap().entry_count, 0);
    }
}
