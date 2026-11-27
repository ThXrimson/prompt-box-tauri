use std::path::Path;

use crate::models::{ApiError, ApiResult, PngMetadata};

#[tauri::command]
pub async fn read_png_metadata(path: String) -> ApiResult<PngMetadata> {
    tauri::async_runtime::spawn_blocking(move || crate::png_metadata::read_png(Path::new(&path)))
        .await
        .map_err(|error| ApiError::store(format!("读取图片元数据失败: {error}")))?
}
