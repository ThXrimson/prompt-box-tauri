use tauri::State;

use crate::models::{ApiResult, Snapshot, Tag, UpdateTag};
use crate::service;
use crate::storage::{persist, AppState};

#[tauri::command]
pub fn create_tags(state: State<'_, AppState>, tags: Vec<String>) -> ApiResult<Vec<Tag>> {
    let mut data = state.lock();
    let created = service::create_tags(&mut data, tags)?;
    persist(&data, &["tag"])?;
    Ok(created)
}

#[tauri::command]
pub fn update_tags(state: State<'_, AppState>, tags: Vec<UpdateTag>) -> ApiResult<Vec<Tag>> {
    let mut data = state.lock();
    let updated = service::update_tags(&mut data, tags)?;
    persist(&data, &["tag"])?;
    Ok(updated)
}

#[tauri::command]
pub fn delete_tags(state: State<'_, AppState>, ids: Vec<String>) -> ApiResult<Snapshot> {
    let mut data = state.lock();
    service::delete_tags(&mut data, &ids);
    persist(&data, &["tag", "prompt", "workspace"])?;
    Ok(data.snapshot(state.override_dir.as_deref()))
}
