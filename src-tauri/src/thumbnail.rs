use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Condvar, Mutex};

use image::imageops::FilterType;
use image::ImageFormat;

const MIN_WIDTH: u32 = 120;
const MAX_WIDTH: u32 = 1280;

// A 24 MP source can allocate ~100 MB while decoded, so bound how many
// thumbnails are generated at once. Cached files bypass the gate.
const MAX_CONCURRENT: u32 = 2;
static IN_FLIGHT: Mutex<u32> = Mutex::new(0);
static PERMIT_AVAILABLE: Condvar = Condvar::new();
static TEMP_SEQUENCE: AtomicU64 = AtomicU64::new(0);

struct GenerationPermit;

impl Drop for GenerationPermit {
    fn drop(&mut self) {
        let mut in_flight = IN_FLIGHT.lock().unwrap_or_else(|error| error.into_inner());
        *in_flight = in_flight.saturating_sub(1);
        PERMIT_AVAILABLE.notify_one();
    }
}

fn acquire_permit() -> GenerationPermit {
    let mut in_flight = IN_FLIGHT.lock().unwrap_or_else(|error| error.into_inner());
    while *in_flight >= MAX_CONCURRENT {
        in_flight = PERMIT_AVAILABLE
            .wait(in_flight)
            .unwrap_or_else(|error| error.into_inner());
    }
    *in_flight += 1;
    GenerationPermit
}

pub fn normalize_width(width: u32) -> u32 {
    width.clamp(MIN_WIDTH, MAX_WIDTH)
}

/// Returns a cached PNG thumbnail for `images_dir/file_name`, creating it on
/// first use. Returns None when the source cannot be decoded.
pub fn get_or_create(images_dir: &Path, file_name: &str, width: u32) -> Option<PathBuf> {
    let width = normalize_width(width);
    let thumb_dir = images_dir.join(".thumbs").join(file_name);
    let thumb_path = thumb_dir.join(format!("{width}.png"));
    if thumb_path.is_file() {
        return Some(thumb_path);
    }

    let _permit = acquire_permit();
    if thumb_path.is_file() {
        return Some(thumb_path);
    }

    let source = images_dir.join(file_name);
    let image = image::open(&source).ok()?;
    let source_width = image.width();
    let source_height = image.height();
    if source_width == 0 || source_height == 0 {
        return None;
    }

    let target_width = width.min(source_width);
    let target_height =
        ((u64::from(source_height) * u64::from(target_width)) / u64::from(source_width)).max(1) as u32;
    let resized = image.resize_exact(target_width, target_height, FilterType::Triangle);

    fs::create_dir_all(&thumb_dir).ok()?;
    let sequence = TEMP_SEQUENCE.fetch_add(1, Ordering::Relaxed);
    let temp = thumb_dir.join(format!("{width}.png.tmp{sequence}"));
    resized.save_with_format(&temp, ImageFormat::Png).ok()?;
    fs::rename(&temp, &thumb_path).ok()?;
    Some(thumb_path)
}

/// Drop every cached width for an image (used when the image is deleted).
pub fn remove_for(images_dir: &Path, file_name: &str) {
    let thumb_dir = images_dir.join(".thumbs").join(file_name);
    if let Err(error) = fs::remove_dir_all(&thumb_dir) {
        if error.kind() != std::io::ErrorKind::NotFound {
            log::warn!("failed to remove thumbnail cache {}: {error}", thumb_dir.display());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn creates_and_reuses_thumbnail() {
        let dir = tempfile::tempdir().expect("tempdir");
        let source = dir.path().join("a.png");
        image::RgbImage::from_pixel(1000, 500, image::Rgb([10, 20, 30]))
            .save(&source)
            .expect("write png");

        let thumb = get_or_create(dir.path(), "a.png", 200).expect("thumbnail");
        assert!(thumb.ends_with("a.png/200.png"));
        let decoded = image::open(&thumb).expect("open thumbnail");
        assert_eq!(decoded.width(), 200);
        assert_eq!(decoded.height(), 100);

        let cached = get_or_create(dir.path(), "a.png", 200).expect("cached thumbnail");
        assert_eq!(cached, thumb);
    }

    #[test]
    fn clamps_thumbnail_width() {
        assert_eq!(normalize_width(10), MIN_WIDTH);
        assert_eq!(normalize_width(2000), MAX_WIDTH);
        assert_eq!(normalize_width(480), 480);
    }

    #[test]
    fn returns_none_for_undecodable_source() {
        let dir = tempfile::tempdir().expect("tempdir");
        std::fs::write(dir.path().join("broken.png"), b"not an image").expect("write");
        assert!(get_or_create(dir.path(), "broken.png", 400).is_none());
    }
}
