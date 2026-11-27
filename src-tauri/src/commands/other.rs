use std::time::Duration;

use tauri::State;

use crate::models::{ApiError, ApiResult, Snapshot};
use crate::storage::{self, AppState};

#[tauri::command]
pub fn get_snapshot(state: State<'_, AppState>) -> ApiResult<Snapshot> {
    Ok(state.lock().snapshot(state.override_dir.as_deref()))
}

#[tauri::command]
pub fn set_data_dir(state: State<'_, AppState>, path: String) -> ApiResult<Snapshot> {
    storage::set_data_dir(&state, &path)
}

#[tauri::command]
pub fn use_default_data_dir(state: State<'_, AppState>) -> ApiResult<Snapshot> {
    storage::use_default_data_dir(&state)
}

#[tauri::command]
pub async fn file_sha256(path: String) -> ApiResult<String> {
    tauri::async_runtime::spawn_blocking(move || crate::hash::sha256_hex(std::path::Path::new(&path)))
        .await
        .map_err(|error| ApiError::store(format!("哈希计算失败: {error}")))?
        .map_err(|message| ApiError::invalid_param(message))
}

#[tauri::command]
pub async fn translate_by_deeplx(text: String) -> ApiResult<String> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(10))
        .build()
        .map_err(|error| ApiError::new("TRANSLATE_NETWORK_ERROR", error.to_string()))?;

    let response = client
        .post("https://deepl.deno.dev/translate")
        .json(&serde_json::json!({
            "text": text,
            "target_lang": "zh",
            "source_lang": "auto",
        }))
        .send()
        .await
        .map_err(|error| {
            if error.is_timeout() {
                ApiError::new("TRANSLATE_TIMEOUT", "翻译请求超时")
            } else {
                ApiError::new("TRANSLATE_NETWORK_ERROR", format!("翻译请求失败: {error}"))
            }
        })?;

    if !response.status().is_success() {
        return Err(ApiError::new(
            "TRANSLATE_SERVICE_ERROR",
            format!("翻译服务返回 {}", response.status()),
        ));
    }

    let value: serde_json::Value = response
        .json()
        .await
        .map_err(|error| ApiError::new("TRANSLATE_PARSE_ERROR", format!("翻译响应解析失败: {error}")))?;
    value
        .get("data")
        .and_then(|item| item.as_str())
        .map(|text| text.to_string())
        .ok_or_else(|| ApiError::new("TRANSLATE_PARSE_ERROR", "翻译响应缺少 data 字段"))
}
