use std::path::{Path, PathBuf};
use std::time::Duration;

use tauri::State;

use crate::models::{ApiError, ApiResult, Image, Snapshot, UpdateImage};
use crate::service;
use crate::storage::{persist, AppState};

async fn fetch_bytes(source: &str) -> Result<Vec<u8>, String> {
    if source.starts_with("http://") || source.starts_with("https://") {
        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(30))
            .build()
            .map_err(|error| error.to_string())?;
        let response = client
            .get(source)
            .send()
            .await
            .map_err(|error| error.to_string())?;
        if !response.status().is_success() {
            return Err(format!("HTTP {}", response.status()));
        }
        let bytes = response.bytes().await.map_err(|error| error.to_string())?;
        Ok(bytes.to_vec())
    } else {
        let path = Path::new(source);
        if !path.is_file() {
            return Err("文件不存在".to_string());
        }
        std::fs::read(path).map_err(|error| error.to_string())
    }
}

fn detect_extension(bytes: &[u8]) -> Option<&'static str> {
    let kind = infer::get(bytes)?;
    if !kind.mime_type().starts_with("image/") {
        return None;
    }
    Some(kind.extension())
}

fn write_image(images_dir: &Path, bytes: &[u8], ext: &str) -> Result<String, String> {
    let file_name = format!("{}.{ext}", uuid::Uuid::new_v4());
    let path = images_dir.join(&file_name);
    std::fs::write(&path, bytes).map_err(|error| error.to_string())?;
    Ok(file_name)
}

#[tauri::command]
pub async fn create_images(
    state: State<'_, AppState>,
    paths: Vec<String>,
) -> ApiResult<Vec<Image>> {
    let images_dir: PathBuf = state.lock().images_dir();
    let mut written: Vec<String> = Vec::new();

    for source in paths {
        let bytes = match fetch_bytes(&source).await {
            Ok(bytes) => bytes,
            Err(error) => {
                log::warn!("skip image {source}: {error}");
                continue;
            }
        };
        let Some(ext) = detect_extension(&bytes) else {
            log::warn!("skip image {source}: unsupported type");
            continue;
        };
        match write_image(&images_dir, &bytes, ext) {
            Ok(file_name) => written.push(file_name),
            Err(error) => log::warn!("skip image {source}: {error}"),
        }
    }

    let mut data = state.lock();
    let created: Vec<Image> = written
        .into_iter()
        .map(|file_name| service::add_image_record(&mut data, file_name))
        .collect();
    persist(&data, &["image"])?;
    Ok(created)
}

#[tauri::command]
pub fn create_image_data_url(state: State<'_, AppState>, data_url: String) -> ApiResult<Image> {
    use base64::Engine;

    let payload = data_url
        .split_once(',')
        .map(|(_, rest)| rest)
        .ok_or_else(|| ApiError::invalid_param("无效的图片数据"))?;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(payload.trim())
        .map_err(|error| ApiError::invalid_param(format!("图片解码失败: {error}")))?;
    if detect_extension(&bytes).is_none() {
        return Err(ApiError::invalid_param("不支持的图片格式"));
    }

    let mut data = state.lock();
    let file_name = write_image(&data.images_dir(), &bytes, "png")
        .map_err(|error| ApiError::store(format!("保存图片失败: {error}")))?;
    let image = service::add_image_record(&mut data, file_name);
    persist(&data, &["image"])?;
    Ok(image)
}

#[tauri::command]
pub fn update_images(
    state: State<'_, AppState>,
    images: Vec<UpdateImage>,
) -> ApiResult<Vec<Image>> {
    let mut data = state.lock();
    let updated = service::update_images(&mut data, images)?;
    persist(&data, &["image"])?;
    Ok(updated)
}

#[tauri::command]
pub fn delete_images(state: State<'_, AppState>, ids: Vec<String>) -> ApiResult<Snapshot> {
    let mut data = state.lock();
    service::remove_images(&mut data, &ids);
    persist(&data, &["image", "example"])?;
    Ok(data.snapshot(state.override_dir.as_deref()))
}

#[tauri::command]
pub fn save_image(state: State<'_, AppState>, id: String, dest: String) -> ApiResult<bool> {
    let data = state.lock();
    service::save_image(&data, &id, &dest)
}
