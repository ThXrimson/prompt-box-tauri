use tauri::State;

use crate::models::{ApiResult, NewPrompt, Prompt, Snapshot, UpdatePrompt};
use crate::service;
use crate::storage::{persist, AppState};

#[tauri::command]
pub fn create_prompts(
    state: State<'_, AppState>,
    prompts: Vec<NewPrompt>,
) -> ApiResult<Vec<Prompt>> {
    let mut data = state.lock();
    let created = service::create_prompts(&mut data, prompts)?;
    persist(&data, &["prompt"])?;
    Ok(created)
}

#[tauri::command]
pub fn update_prompts(
    state: State<'_, AppState>,
    prompts: Vec<UpdatePrompt>,
) -> ApiResult<Vec<Prompt>> {
    let mut data = state.lock();
    let updated = service::update_prompts(&mut data, prompts)?;
    persist(&data, &["prompt"])?;
    Ok(updated)
}

#[tauri::command]
pub fn delete_prompts(state: State<'_, AppState>, ids: Vec<String>) -> ApiResult<Snapshot> {
    let mut data = state.lock();
    service::delete_prompts(&mut data, &ids);
    persist(&data, &["prompt"])?;
    Ok(data.snapshot(state.override_dir.as_deref()))
}
