use std::collections::HashMap;
use std::fs::File;
use std::io::{BufReader, Read};
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde::Serialize;
use sha2::{Digest, Sha256};

const CHUNK: usize = 4 * 1024 * 1024;
const PROGRESS_INTERVAL: Duration = Duration::from_millis(100);

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HashProgress {
    pub read: u64,
    pub total: u64,
}

/// Streaming SHA-256 with cancellation and throttled progress callbacks.
///
/// Returns `Ok(None)` when the cancellation flag was raised.
pub fn sha256_file(
    path: &Path,
    cancel: &AtomicBool,
    mut progress: impl FnMut(u64, u64),
) -> Result<Option<String>, String> {
    let file = File::open(path).map_err(|error| format!("无法打开文件: {error}"))?;
    let total = file.metadata().map(|meta| meta.len()).unwrap_or(0);
    let mut reader = BufReader::with_capacity(CHUNK, file);
    let mut hasher = Sha256::new();
    let mut buffer = vec![0u8; CHUNK];
    let mut read_total: u64 = 0;
    let mut last_emit = Instant::now();

    progress(0, total);

    loop {
        if cancel.load(Ordering::Relaxed) {
            return Ok(None);
        }
        let read = reader
            .read(&mut buffer)
            .map_err(|error| format!("读取文件失败: {error}"))?;
        if read == 0 {
            break;
        }
        hasher.update(&buffer[..read]);
        read_total += read as u64;
        if last_emit.elapsed() >= PROGRESS_INTERVAL {
            progress(read_total, total);
            last_emit = Instant::now();
        }
    }

    if cancel.load(Ordering::Relaxed) {
        return Ok(None);
    }
    progress(read_total, total);
    Ok(Some(hex(&hasher.finalize())))
}

fn hex(bytes: &[u8]) -> String {
    let mut output = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        output.push_str(&format!("{byte:02x}"));
    }
    output
}

/// Cancellation flags for in-flight hash jobs, keyed by the job id sent from the UI.
#[derive(Clone, Default)]
pub struct HashJobs {
    flags: Arc<Mutex<HashMap<String, Arc<AtomicBool>>>>,
}

impl HashJobs {
    pub fn register(&self, job_id: &str) -> Arc<AtomicBool> {
        let flag = Arc::new(AtomicBool::new(false));
        self.flags
            .lock()
            .unwrap_or_else(|error| error.into_inner())
            .insert(job_id.to_string(), flag.clone());
        flag
    }

    pub fn cancel(&self, job_id: &str) -> bool {
        let flags = self
            .flags
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        match flags.get(job_id) {
            Some(flag) => {
                flag.store(true, Ordering::Relaxed);
                true
            }
            None => false,
        }
    }

    pub fn remove(&self, job_id: &str) {
        self.flags
            .lock()
            .unwrap_or_else(|error| error.into_inner())
            .remove(job_id);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn hash_without_progress(path: &Path) -> Result<Option<String>, String> {
        sha256_file(path, &AtomicBool::new(false), |_, _| {})
    }

    #[test]
    fn hashes_known_content() {
        let dir = tempfile::tempdir().expect("tempdir");
        let path = dir.path().join("abc.bin");
        std::fs::write(&path, b"abc").expect("write");
        assert_eq!(
            hash_without_progress(&path).expect("hash").expect("digest"),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
    }

    #[test]
    fn reports_missing_file() {
        let dir = tempfile::tempdir().expect("tempdir");
        let error = hash_without_progress(&dir.path().join("missing.bin")).unwrap_err();
        assert!(error.contains("无法打开文件"));
    }

    #[test]
    fn stops_when_cancelled() {
        let dir = tempfile::tempdir().expect("tempdir");
        let path = dir.path().join("big.bin");
        std::fs::write(&path, vec![7u8; 8 * 1024 * 1024]).expect("write");
        let cancel = AtomicBool::new(true);
        let result = sha256_file(&path, &cancel, |_, _| {}).expect("hash");
        assert!(result.is_none());
    }

    #[test]
    fn reports_progress() {
        let dir = tempfile::tempdir().expect("tempdir");
        let path = dir.path().join("big.bin");
        std::fs::write(&path, vec![3u8; 1024 * 1024]).expect("write");
        let cancel = AtomicBool::new(false);
        let mut calls: Vec<(u64, u64)> = Vec::new();
        let result = sha256_file(&path, &cancel, |read, total| calls.push((read, total)))
            .expect("hash");
        assert!(result.is_some());
        assert_eq!(calls.first(), Some(&(0, 1024 * 1024)));
        assert_eq!(calls.last(), Some(&(1024 * 1024, 1024 * 1024)));
    }
}
