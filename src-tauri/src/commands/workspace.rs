use tauri::State;

use crate::models::{ApiResult, NewWorkspace, Snapshot, UpdateWorkspace, Workspace};
use crate::service;
use crate::storage::{persist, AppState};

#[tauri::command]
pub fn create_workspaces(
    state: State<'_, AppState>,
    workspaces: Vec<NewWorkspace>,
) -> ApiResult<Vec<Workspace>> {
    let mut data = state.lock();
    let created = service::create_workspaces(&mut data, workspaces)?;
    persist(&data, &["workspace"])?;
    Ok(created)
}

#[tauri::command]
pub fn update_workspaces(
    state: State<'_, AppState>,
    workspaces: Vec<UpdateWorkspace>,
) -> ApiResult<Vec<Workspace>> {
    let mut data = state.lock();
    let updated = service::update_workspaces(&mut data, workspaces)?;
    persist(&data, &["workspace"])?;
    Ok(updated)
}

#[tauri::command]
pub fn delete_workspaces(state: State<'_, AppState>, ids: Vec<String>) -> ApiResult<Snapshot> {
    let mut data = state.lock();
    service::delete_workspaces(&mut data, &ids);
    persist(&data, &["workspace"])?;
    Ok(data.snapshot(state.override_dir.as_deref()))
}
