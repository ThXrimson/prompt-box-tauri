use tauri::State;

use crate::models::{ApiResult, Model, NewModel, Snapshot, UpdateModel};
use crate::service;
use crate::storage::{persist, AppState};

#[tauri::command]
pub fn create_models(
    state: State<'_, AppState>,
    models: Vec<NewModel>,
) -> ApiResult<Vec<Model>> {
    let mut data = state.lock();
    let created = service::create_models(&mut data, models)?;
    persist(&data, &["model"])?;
    Ok(created)
}

#[tauri::command]
pub fn update_models(
    state: State<'_, AppState>,
    models: Vec<UpdateModel>,
) -> ApiResult<Vec<Model>> {
    let mut data = state.lock();
    let updated = service::update_models(&mut data, models)?;
    persist(&data, &["model"])?;
    Ok(updated)
}

#[tauri::command]
pub fn delete_models(state: State<'_, AppState>, ids: Vec<String>) -> ApiResult<Snapshot> {
    let mut data = state.lock();
    service::delete_models(&mut data, &ids);
    persist(&data, &["model", "prompt"])?;
    Ok(data.snapshot(state.override_dir.as_deref()))
}
