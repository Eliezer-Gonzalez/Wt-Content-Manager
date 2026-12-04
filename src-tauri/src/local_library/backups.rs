use serde::Serialize;
use serde_json::Value;
use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use crate::AppError;

use super::{read_existing, staged_write, write_error};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct BackupInfo {
    id: String,
    saved_at: Option<u64>,
}

const RETAINED_BACKUPS: usize = 3;

fn generations(path: &Path) -> Result<Vec<(u64, PathBuf)>, AppError> {
    let legacy = path.with_extension("json.bak");
    let prefix = format!(
        "{}.",
        legacy.file_name().unwrap_or_default().to_string_lossy()
    );
    let entries = match fs::read_dir(path.parent().unwrap_or_else(|| Path::new("."))) {
        Ok(entries) => entries,
        Err(error) if error.kind() == ErrorKind::NotFound => return Ok(Vec::new()),
        Err(error) => return Err(write_error(error)),
    };
    let mut backups = Vec::new();
    for entry in entries {
        let entry = entry.map_err(write_error)?;
        let name = entry.file_name();
        if name == legacy.file_name().unwrap_or_default() {
            backups.push((0, legacy.clone()));
        } else if let Some(generation) = name
            .to_str()
            .and_then(|name| name.strip_prefix(&prefix))
            .and_then(|suffix| {
                let generation: u64 = suffix.parse().ok()?;
                (generation > 0 && generation.to_string() == suffix).then_some(generation)
            })
        {
            backups.push((generation, entry.path()));
        }
    }
    backups.sort_unstable_by(|left, right| right.0.cmp(&left.0));
    Ok(backups)
}

pub(super) fn paths(path: &Path) -> Result<Vec<PathBuf>, AppError> {
    Ok(generations(path)?
        .into_iter()
        .map(|(_, path)| path)
        .collect())
}

pub(super) fn info(path: &Path, value: &Value) -> BackupInfo {
    let bytes = serde_json::to_vec(value).expect("JSON values are serializable");
    BackupInfo {
        id: blake3::hash(&bytes).to_hex().to_string(),
        saved_at: fs::metadata(path)
            .ok()
            .and_then(|metadata| metadata.modified().ok())
            .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
            .and_then(|duration| duration.as_millis().try_into().ok()),
    }
}

pub(super) fn retain_previous(path: &Path, previous: &Value) -> Result<Option<PathBuf>, AppError> {
    let history = generations(path)?;
    if history
        .first()
        .is_some_and(|(_, newest)| read_existing(newest).is_ok_and(|saved| saved == *previous))
    {
        return Ok(None);
    }
    let generation = history
        .first()
        .map_or(0, |(generation, _)| *generation)
        .checked_add(1)
        .ok_or_else(|| AppError::new("local_library_write_failed"))?;
    let backup = path.with_extension(format!("json.bak.{generation}"));
    staged_write(&backup, previous)?
        .persist_noclobber(&backup)
        .map_err(|error| write_error(error.error))?;
    Ok(Some(backup))
}

pub(super) fn prune(path: &Path) {
    if let Ok(history) = paths(path) {
        let mut retained = 0;
        for backup in history {
            let remove = match read_existing(&backup) {
                Ok(_) => {
                    retained += 1;
                    retained > RETAINED_BACKUPS
                }
                Err(error) => matches!(
                    error.code.as_str(),
                    "local_library_corrupt" | "local_library_too_large"
                ),
            };
            if remove {
                let _ = fs::remove_file(backup);
            }
        }
    }
}

pub(crate) fn list(path: &Path) -> Result<Vec<BackupInfo>, AppError> {
    let _guard = crate::skins::install_journal::lock_local_library();
    let mut seen = std::collections::HashSet::new();
    Ok(paths(path)?
        .into_iter()
        .filter_map(|backup| {
            let value = read_existing(&backup).ok()?;
            Some(info(&backup, &value))
        })
        .filter(|backup| seen.insert(backup.id.clone()))
        .take(RETAINED_BACKUPS)
        .collect())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::local_library::{clear, load_for_app, save, LibraryLoad};

    fn library(id: u64, revision: u64) -> Value {
        serde_json::json!({
            "favorites": [{"id": id, "langGroup": id, "title": "Favorite", "author": "Author"}],
            "installedSkins": [],
            "repairRevision": revision,
        })
    }

    #[test]
    fn keeps_three_previous_versions_and_skips_unchanged_saves() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("library.json");
        for id in 1..=5 {
            save(&path, &library(id, 0)).unwrap();
            save(&path, &library(id, 0)).unwrap();
        }
        assert_eq!(
            paths(&path)
                .unwrap()
                .iter()
                .map(|file| read_existing(file).unwrap())
                .collect::<Vec<_>>(),
            [library(4, 0), library(3, 0), library(2, 0)]
        );
        clear(&path).unwrap();
        assert!(paths(&path).unwrap().is_empty());
        assert!(list(&path).unwrap().is_empty());
    }

    #[cfg(windows)]
    #[test]
    fn a_blocked_primary_replacement_preserves_history() {
        use std::os::windows::fs::OpenOptionsExt;

        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("library.json");
        for id in 1..=4 {
            save(&path, &library(id, 0)).unwrap();
        }
        let previous_paths = paths(&path).unwrap();
        let _hold_primary = fs::OpenOptions::new()
            .read(true)
            .share_mode(1 | 2)
            .open(&path)
            .unwrap();

        assert!(save(&path, &library(5, 0)).is_err());
        assert_eq!(paths(&path).unwrap(), previous_paths);
        assert_eq!(read_existing(&path).unwrap(), library(4, 0));
        assert_eq!(read_existing(&previous_paths[2]).unwrap(), library(1, 0));
    }

    #[test]
    fn startup_recovers_the_newest_valid_snapshot_and_reports_its_identity() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("library.json");
        for id in 1..=4 {
            save(&path, &library(id, 0)).unwrap();
        }
        let [newest, middle, _]: [PathBuf; 3] = paths(&path).unwrap().try_into().unwrap();
        let expected = info(&middle, &library(2, 0));
        fs::write(newest, b"invalid").unwrap();
        fs::write(&path, b"invalid").unwrap();

        let LibraryLoad {
            library: recovered,
            recovered_from,
        } = load_for_app(&path).unwrap();
        assert_eq!(recovered, Some(library(2, 0)));
        let backup = recovered_from.unwrap();
        assert_eq!(
            (backup.id, backup.saved_at),
            (expected.id, expected.saved_at)
        );
        assert!(load_for_app(&path).unwrap().recovered_from.is_none());
        assert_eq!(
            fs::read(path.with_extension("json.corrupt")).unwrap(),
            b"invalid"
        );
    }

    #[test]
    fn pruning_keeps_three_healthy_copies_when_a_backup_is_corrupt() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("library.json");
        for id in 1..=4 {
            save(&path, &library(id, 0)).unwrap();
        }
        fs::write(&paths(&path).unwrap()[0], b"invalid").unwrap();
        save(&path, &library(5, 0)).unwrap();

        let valid: Vec<_> = paths(&path)
            .unwrap()
            .iter()
            .map(|file| read_existing(file).unwrap())
            .collect();
        assert_eq!(valid, [library(4, 0), library(2, 0), library(1, 0)]);
    }

    #[test]
    fn restore_rejects_evicted_snapshot_and_increments_revision() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("library.json");
        for id in 1..=2 {
            save(&path, &library(id, id)).unwrap();
        }
        let first = list(&path).unwrap().remove(0).id;
        for id in 3..=5 {
            save(&path, &library(id, id)).unwrap();
        }
        assert_eq!(
            restore(&path, &first).unwrap_err().code,
            "local_library_backup_unavailable"
        );
        let older = list(&path).unwrap().remove(1).id;
        assert_eq!(restore(&path, &older).unwrap(), library(3, 6));
        assert_eq!(
            read_existing(&paths(&path).unwrap()[0]).unwrap(),
            library(5, 5)
        );
        assert!(crate::skins::install_journal::save_with_journal(&path, &library(5, 5)).is_err());
    }
}

pub(crate) fn restore(path: &Path, id: &str) -> Result<Value, AppError> {
    let _game_guard = crate::skins::recovery::lock_game_filesystem();
    let _guard = crate::skins::install_journal::lock_local_library();
    let mut selected = paths(path)?
        .into_iter()
        .find_map(|backup| {
            let value = read_existing(&backup).ok()?;
            (info(&backup, &value).id == id).then_some(value)
        })
        .ok_or_else(|| AppError::new("local_library_backup_unavailable"))?;
    let revision = |value: &Value| {
        value
            .get("repairRevision")
            .and_then(Value::as_u64)
            .unwrap_or(0)
    };
    let current =
        super::load_unlocked(path)?.unwrap_or_else(crate::skins::install_journal::empty_library);
    let next_revision = revision(&current)
        .max(revision(&selected))
        .checked_add(1)
        .ok_or_else(|| AppError::new("local_library_write_failed"))?;
    selected["repairRevision"] = Value::from(next_revision);
    if let Err(error) = crate::skins::install_journal::save_with_journal_unlocked(path, &selected) {
        // A failed journal acknowledgement can follow a successful library commit.
        if let Ok(committed) = read_existing(path) {
            if revision(&committed) == next_revision {
                return Ok(committed);
            }
        }
        return Err(error);
    }
    super::load_unlocked(path)?.ok_or_else(|| AppError::new("local_library_missing"))
}
