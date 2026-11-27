use tauri::State;

use crate::models::{ApiResult, Example, NewExample, Snapshot, UpdateExample};
use crate::service;
use crate::storage::{persist, AppState};

#[tauri::command]
pub fn create_examples(
    state: State<'_, AppState>,
    examples: Vec<NewExample>,
) -> ApiResult<Vec<Example>> {
    let mut data = state.lock();
    let created = service::create_examples(&mut data, examples)?;
    persist(&data, &["example"])?;
    Ok(created)
}

#[tauri::command]
pub fn update_examples(
    state: State<'_, AppState>,
    examples: Vec<UpdateExample>,
) -> ApiResult<Vec<Example>> {
    let mut data = state.lock();
    let updated = service::update_examples(&mut data, examples)?;
    persist(&data, &["example"])?;
    Ok(updated)
}

#[tauri::command]
pub fn delete_examples(state: State<'_, AppState>, ids: Vec<String>) -> ApiResult<Snapshot> {
    let mut data = state.lock();
    service::delete_examples(&mut data, &ids);
    persist(&data, &["example", "prompt", "model", "image"])?;
    Ok(data.snapshot(state.override_dir.as_deref()))
}
