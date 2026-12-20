use std::{
    fs,
    path::{Path, PathBuf},
    sync::{Mutex, MutexGuard},
};

use serde::{de::DeserializeOwned, Deserialize, Serialize};
use tauri::{AppHandle, Manager};

use crate::models::{
    ApiError, ApiResult, Example, Image, Model, Prompt, Snapshot, Tag, Workspace,
};

pub const COLLECTION_FILES: [&str; 6] = [
    "prompt", "tag", "example", "image", "workspace", "model",
];
pub const UNCATEGORIZED: &str = "uncategorized";
pub const DATA_DIR_ENV: &str = "PROMPT_BOX_DATA_DIR";

/// Windows `canonicalize` returns a verbatim path (`\\?\D:\...`); strip it for display.
pub fn display_path(path: &Path) -> String {
    let raw = path.to_string_lossy();
    raw.strip_prefix(r"\\?\").unwrap_or(&raw).to_string()
}

pub fn now_ms() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

/// Drop duplicate ids in place, keeping the first occurrence.
/// Returns `true` when at least one duplicate was removed.
pub fn dedup_ids(ids: &mut Vec<String>) -> bool {
    let mut seen = std::collections::HashSet::with_capacity(ids.len());
    let before = ids.len();
    ids.retain(|id| seen.insert(id.clone()));
    ids.len() != before
}

#[derive(Debug)]
pub struct Data {
    pub prompts: Vec<Prompt>,
    pub tags: Vec<Tag>,
    pub examples: Vec<Example>,
    pub images: Vec<Image>,
    pub workspaces: Vec<Workspace>,
    pub models: Vec<Model>,
    pub data_dir: PathBuf,
    pub first_run: bool,
}

impl Data {
    pub fn images_dir(&self) -> PathBuf {
        self.data_dir.join("images")
    }

    pub fn snapshot(&self, data_dir_override: Option<&Path>) -> Snapshot {
        Snapshot {
            prompts: self.prompts.clone(),
            tags: self.tags.clone(),
            examples: self.examples.clone(),
            images: self.images.clone(),
            workspaces: self.workspaces.clone(),
            models: self.models.clone(),
            data_dir: display_path(&self.data_dir),
            data_dir_override: data_dir_override.map(display_path),
            first_run: self.first_run,
        }
    }
}

pub struct AppState {
    pub data: Mutex<Data>,
    pub config_path: PathBuf,
    pub default_data_dir: PathBuf,
    /// `PROMPT_BOX_DATA_DIR`, when set, wins over the目录 chosen in the UI.
    pub override_dir: Option<PathBuf>,
}

struct StoragePaths {
    config_path: PathBuf,
    default_data_dir: PathBuf,
}

fn dir_is_writable(dir: &Path) -> bool {
    let probe = dir.join(format!(".prompt-box-write-probe-{}", std::process::id()));
    match fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&probe)
    {
        Ok(file) => {
            drop(file);
            let _ = fs::remove_file(&probe);
            true
        }
        Err(_) => false,
    }
}

/// Portable copies keep their config and default data beside the executable.
/// Installed builds (e.g. MSI in Program Files) cannot write there and fall back to app dirs.
fn resolve_storage_paths(
    exe_dir: &Path,
    app_config_dir: &Path,
    app_data_dir: &Path,
) -> StoragePaths {
    if dir_is_writable(exe_dir) {
        StoragePaths {
            config_path: exe_dir.join("config.json"),
            default_data_dir: exe_dir.join("data"),
        }
    } else {
        log::warn!(
            "executable directory {} is not writable, falling back to app config/data dirs",
            display_path(exe_dir)
        );
        StoragePaths {
            config_path: app_config_dir.join("config.json"),
            default_data_dir: app_data_dir.join("data"),
        }
    }
}

impl AppState {
    pub fn new(app: &AppHandle) -> Result<Self, String> {
        let exe_path = std::env::current_exe().map_err(|e| format!("无法定位可执行文件: {e}"))?;
        let exe_dir = exe_path
            .parent()
            .ok_or_else(|| "无法定位可执行文件所在目录".to_string())?;
        let app_data_dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
        let app_config_dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
        let StoragePaths {
            config_path,
            default_data_dir,
        } = resolve_storage_paths(exe_dir, &app_config_dir, &app_data_dir);

        let env_dir = std::env::var(DATA_DIR_ENV)
            .ok()
            .map(|value| value.trim().to_string())
            .filter(|value| !value.is_empty());
        let first_run = !config_path.exists() && env_dir.is_none();

        let override_dir = env_dir.map(PathBuf::from);
        let configured = override_dir.clone().or(read_config_dir(&config_path));
        let data_dir = match configured {
            Some(candidate) if candidate.is_dir() => candidate,
            Some(candidate) => {
                log::warn!(
                    "data dir {} is missing, falling back to {}",
                    candidate.display(),
                    default_data_dir.display()
                );
                default_data_dir.clone()
            }
            None => default_data_dir.clone(),
        };

        let mut data = load_data(&data_dir).map_err(|error| error.message)?;
        data.first_run = first_run;
        log::info!("config file {}", display_path(&config_path));
        log::info!(
            "data dir {} (prompts={}, tags={}, examples={}, images={}, workspaces={}, models={}, first_run={})",
            display_path(&data.data_dir),
            data.prompts.len(),
            data.tags.len(),
            data.examples.len(),
            data.images.len(),
            data.workspaces.len(),
            data.models.len(),
            first_run
        );
        let changed = run_consistency_cleanup(&mut data);
        if !changed.is_empty() {
            log::info!("consistency cleanup touched {:?}", changed);
            if let Err(error) = persist(&data, &changed) {
                log::error!("failed to persist cleanup: {}", error.message);
            }
        }

        if let Some(dir) = &override_dir {
            log::info!("data dir override from {DATA_DIR_ENV}: {}", display_path(dir));
        }

        Ok(Self {
            data: Mutex::new(data),
            config_path,
            default_data_dir,
            override_dir,
        })
    }

    pub fn lock(&self) -> MutexGuard<'_, Data> {
        self.data.lock().unwrap_or_else(|error| error.into_inner())
    }
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Config {
    data_dir: String,
}

fn read_config_dir(config_path: &Path) -> Option<PathBuf> {
    let raw = fs::read_to_string(config_path).ok()?;
    let config: Config = serde_json::from_str(&raw).ok()?;
    let dir = PathBuf::from(config.data_dir);
    if dir.as_os_str().is_empty() {
        None
    } else {
        Some(dir)
    }
}

fn write_config(config_path: &Path, data_dir: &Path) -> ApiResult<()> {
    if let Some(parent) = config_path.parent() {
        fs::create_dir_all(parent)
            .map_err(|error| ApiError::store(format!("创建配置目录失败: {error}")))?;
    }
    let config = Config {
        data_dir: display_path(data_dir),
    };
    let json = serde_json::to_string_pretty(&config)
        .map_err(|error| ApiError::store(format!("序列化配置失败: {error}")))?;
    fs::write(config_path, json)
        .map_err(|error| ApiError::store(format!("写入配置失败: {error}")))?;
    Ok(())
}

fn load_file<T: DeserializeOwned>(data_dir: &Path, name: &str) -> ApiResult<Vec<T>> {
    let path = data_dir.join(format!("{name}.json"));
    if !path.is_file() {
        return Ok(Vec::new());
    }
    let raw = fs::read_to_string(&path)
        .map_err(|error| ApiError::store(format!("读取 {} 失败: {error}", path.display())))?;
    if raw.trim().is_empty() {
        return Ok(Vec::new());
    }
    serde_json::from_str(&raw)
        .map_err(|error| ApiError::store(format!("解析 {} 失败: {error}", path.display())))
}

pub fn load_data(data_dir: &Path) -> ApiResult<Data> {
    let data = Data {
        prompts: load_file(data_dir, "prompt")?,
        tags: load_file(data_dir, "tag")?,
        examples: load_file(data_dir, "example")?,
        images: load_file(data_dir, "image")?,
        workspaces: load_file(data_dir, "workspace")?,
        models: load_file(data_dir, "model")?,
        data_dir: data_dir.to_path_buf(),
        first_run: false,
    };
    if let Err(error) = fs::create_dir_all(data.images_dir()) {
        log::warn!("failed to create images dir: {error}");
    }
    Ok(data)
}

pub fn save_collection<T: Serialize>(data_dir: &Path, name: &str, value: &T) -> ApiResult<()> {
    let path = data_dir.join(format!("{name}.json"));
    let tmp = data_dir.join(format!("{name}.json.tmp"));
    let json = serde_json::to_string_pretty(value)
        .map_err(|error| ApiError::store(format!("序列化 {name} 失败: {error}")))?;
    fs::write(&tmp, json)
        .map_err(|error| ApiError::store(format!("写入 {} 失败: {error}", tmp.display())))?;
    fs::rename(&tmp, &path)
        .map_err(|error| ApiError::store(format!("替换 {} 失败: {error}", path.display())))?;
    Ok(())
}

pub fn persist(data: &Data, names: &[&str]) -> ApiResult<()> {
    for name in names {
        match *name {
            "prompt" => save_collection(&data.data_dir, "prompt", &data.prompts)?,
            "tag" => save_collection(&data.data_dir, "tag", &data.tags)?,
            "example" => save_collection(&data.data_dir, "example", &data.examples)?,
            "image" => save_collection(&data.data_dir, "image", &data.images)?,
            "workspace" => save_collection(&data.data_dir, "workspace", &data.workspaces)?,
            "model" => save_collection(&data.data_dir, "model", &data.models)?,
            other => log::error!("unknown collection {other}"),
        }
    }
    Ok(())
}

pub fn run_consistency_cleanup(data: &mut Data) -> Vec<&'static str> {
    let mut changed = Vec::new();

    // The model library and `prompt.baseModels` are independent. A short-lived
    // version linked prompts to Model ids; restore those names as plain strings
    // so the prompt field keeps working without the library.
    let model_names: Vec<(String, String)> = data
        .models
        .iter()
        .map(|model| (model.id.clone(), model.name.clone()))
        .collect();
    let mut migrated_prompts = false;
    for prompt in &mut data.prompts {
        if prompt.model_ids.is_empty() {
            continue;
        }
        migrated_prompts = true;
        let names: Vec<String> = prompt
            .model_ids
            .drain(..)
            .filter_map(|id| {
                model_names
                    .iter()
                    .find(|(model_id, _)| model_id == &id)
                    .map(|(_, name)| name.clone())
            })
            .collect();
        for raw in names {
            let name = raw.trim();
            if !name.is_empty() && !prompt.base_models.iter().any(|existing| existing == name) {
                prompt.base_models.push(name.to_string());
            }
        }
    }

    let mut tag_ids: Vec<&str> = data.tags.iter().map(|tag| tag.id.as_str()).collect();
    tag_ids.push(UNCATEGORIZED);
    let example_ids: Vec<String> = data.examples.iter().map(|item| item.id.clone()).collect();
    let image_ids: Vec<&str> = data.images.iter().map(|item| item.id.as_str()).collect();

    let mut prompts_changed = migrated_prompts;
    for prompt in &mut data.prompts {
        let before = prompt.tag_ids.len() + prompt.example_ids.len();
        prompt
            .tag_ids
            .retain(|id| tag_ids.iter().any(|valid| valid == id));
        prompt
            .example_ids
            .retain(|id| example_ids.iter().any(|valid| valid == id));
        dedup_ids(&mut prompt.tag_ids);
        if prompt.tag_ids.len() + prompt.example_ids.len() != before {
            prompts_changed = true;
        }
    }
    if prompts_changed {
        changed.push("prompt");
    }

    let mut workspaces_changed = false;
    for workspace in &mut data.workspaces {
        let before = workspace.tag_ids.len();
        workspace
            .tag_ids
            .retain(|id| tag_ids.iter().any(|valid| valid == id));
        dedup_ids(&mut workspace.tag_ids);
        if workspace.tag_ids.len() != before {
            workspaces_changed = true;
        }
    }
    if workspaces_changed {
        changed.push("workspace");
    }

    let mut examples_changed = false;
    for example in &mut data.examples {
        let before = example.image_ids.len();
        example
            .image_ids
            .retain(|id| image_ids.iter().any(|valid| valid == id));
        if example.image_ids.len() != before {
            examples_changed = true;
        }
    }
    if examples_changed {
        changed.push("example");
    }

    let mut models_changed = false;
    for model in &mut data.models {
        let before = model.example_ids.len();
        model
            .example_ids
            .retain(|id| example_ids.iter().any(|valid| valid == id));
        if model.example_ids.len() != before {
            models_changed = true;
        }
    }
    if models_changed {
        changed.push("model");
    }

    changed
}

pub fn set_data_dir(state: &AppState, path: &str) -> ApiResult<Snapshot> {
    let invalid = |message: String| ApiError::invalid_data_dir(message);
    let dir = fs::canonicalize(path)
        .map_err(|error| invalid(format!("无法访问目录 {path}: {error}")))?;
    if !dir.is_dir() {
        return Err(invalid(format!("{} 不是目录", dir.display())));
    }
    let has_collection = COLLECTION_FILES
        .iter()
        .any(|name| dir.join(format!("{name}.json")).is_file());
    if !has_collection {
        return Err(invalid(format!(
            "{} 不包含 prompt-box 数据文件",
            dir.display()
        )));
    }

    let mut data = load_data(&dir).map_err(|error| invalid(error.message))?;
    let changed = run_consistency_cleanup(&mut data);
    if !changed.is_empty() {
        persist(&data, &changed)?;
    }
    write_config(&state.config_path, &dir)?;
    data.first_run = false;
    log::info!(
        "switched data dir to {} (prompts={}, tags={}, examples={}, images={}, workspaces={}, models={})",
        display_path(&data.data_dir),
        data.prompts.len(),
        data.tags.len(),
        data.examples.len(),
        data.images.len(),
        data.workspaces.len(),
        data.models.len()
    );
    let snapshot = data.snapshot(state.override_dir.as_deref());
    *state.lock() = data;
    Ok(snapshot)
}

pub fn use_default_data_dir(state: &AppState) -> ApiResult<Snapshot> {
    fs::create_dir_all(state.default_data_dir.join("images"))
        .map_err(|error| ApiError::store(format!("创建默认数据目录失败: {error}")))?;
    write_config(&state.config_path, &state.default_data_dir)?;
    let mut data = load_data(&state.default_data_dir)?;
    let changed = run_consistency_cleanup(&mut data);
    if !changed.is_empty() {
        persist(&data, &changed)?;
    }
    data.first_run = false;
    log::info!(
        "reset data dir to {} (prompts={})",
        display_path(&data.data_dir),
        data.prompts.len()
    );
    let snapshot = data.snapshot(state.override_dir.as_deref());
    *state.lock() = data;
    Ok(snapshot)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{
        NewExample, NewModel, NewPrompt, NewWorkspace, UpdateModel, UpdatePrompt, UpdateTag,
        UpdateWorkspace,
    };
    use crate::service;

    fn temp_state() -> (tempfile::TempDir, Data) {
        let dir = tempfile::tempdir().expect("tempdir");
        let data = load_data(dir.path()).expect("load empty dir");
        (dir, data)
    }

    fn prompt_with(text: &str) -> NewPrompt {
        NewPrompt {
            text: text.to_string(),
            ..Default::default()
        }
    }

    #[test]
    fn load_missing_files_gives_empty_collections() {
        let (dir, data) = temp_state();
        assert!(data.prompts.is_empty());
        assert!(data.tags.is_empty());
        assert!(data.examples.is_empty());
        assert!(data.images.is_empty());
        assert!(data.workspaces.is_empty());
        assert_eq!(data.data_dir, dir.path());
        assert!(data.images_dir().is_dir());
    }

    #[test]
    fn old_prompt_without_base_models_loads_as_empty() {
        let dir = tempfile::tempdir().expect("tempdir");
        let raw = r#"[{"id":"p1","text":"a","translation":"","description":"","source":"","kind":"lora","relatedTexts":[],"tagIds":[],"exampleIds":[],"rate":0,"createTime":1,"updateTime":1}]"#;
        std::fs::write(dir.path().join("prompt.json"), raw).expect("write prompt.json");

        let data = load_data(dir.path()).expect("load old prompt");
        assert_eq!(data.prompts.len(), 1);
        assert!(data.prompts[0].base_models.is_empty());
        assert!(data.prompts[0].model_ids.is_empty());

        persist(&data, &["prompt"]).expect("persist");
        let reloaded = load_data(dir.path()).expect("reload");
        assert!(reloaded.prompts[0].base_models.is_empty());
    }

    #[test]
    fn converts_legacy_prompt_model_ids_back_to_base_models() {
        let dir = tempfile::tempdir().expect("tempdir");
        std::fs::write(
            dir.path().join("model.json"),
            r#"[{"id":"m1","name":"illustrious","tags":[],"exampleIds":[],"inferenceParams":"","createTime":1,"updateTime":1}]"#,
        )
        .expect("write model.json");
        std::fs::write(
            dir.path().join("prompt.json"),
            r#"[{"id":"p1","text":"DownbulgeIllustV1","kind":"lora","modelIds":["m1"],"tagIds":[],"exampleIds":[],"rate":0,"createTime":1,"updateTime":1}]"#,
        )
        .expect("write prompt.json");

        let mut data = load_data(dir.path()).expect("load linked prompt");
        let changed = run_consistency_cleanup(&mut data);

        assert_eq!(changed, vec!["prompt"]);
        assert_eq!(data.models.len(), 1);
        assert_eq!(data.prompts[0].base_models, vec!["illustrious"]);
        assert!(data.prompts[0].model_ids.is_empty());

        persist(&data, &["prompt"]).expect("persist reverse migration");
        let saved = std::fs::read_to_string(dir.path().join("prompt.json")).expect("read back");
        assert!(saved.contains("\"baseModels\""));
        assert!(!saved.contains("modelIds"));
    }

    #[test]
    fn duplicate_model_names_return_exists() {
        let (_dir, mut data) = temp_state();
        let first = service::create_models(
            &mut data,
            vec![NewModel {
                name: "m".to_string(),
                ..Default::default()
            }],
        )
        .expect("first model")
        .remove(0);
        let error = service::create_models(
            &mut data,
            vec![NewModel {
                name: "m".to_string(),
                ..Default::default()
            }],
        )
        .unwrap_err();
        assert_eq!(error.code, "EXISTS");

        let second = service::create_models(
            &mut data,
            vec![NewModel {
                name: "n".to_string(),
                ..Default::default()
            }],
        )
        .expect("second model")
        .remove(0);
        let error = service::update_models(
            &mut data,
            vec![UpdateModel {
                id: second.id.clone(),
                name: Some("m".to_string()),
                ..Default::default()
            }],
        )
        .unwrap_err();
        assert_eq!(error.code, "EXISTS");
        assert_eq!(data.models.len(), 2);
        assert_eq!(data.models[0].id, first.id);
        assert_eq!(data.models[1].id, second.id);
    }

    #[test]
    fn delete_model_keeps_prompt_base_models() {
        let (_dir, mut data) = temp_state();
        let model = service::create_models(
            &mut data,
            vec![NewModel {
                name: "m".to_string(),
                ..Default::default()
            }],
        )
        .expect("model")
        .remove(0);
        service::create_prompts(
            &mut data,
            vec![NewPrompt {
                text: "p".to_string(),
                base_models: Some(vec!["m".to_string()]),
                ..Default::default()
            }],
        )
        .expect("prompt");

        service::delete_models(&mut data, &[model.id.clone()]);

        assert!(data.models.is_empty());
        assert_eq!(data.prompts[0].base_models, vec!["m"]);
    }

    #[test]
    fn roundtrip_persists_every_collection() {
        let (dir, mut data) = temp_state();

        let model = service::create_models(
            &mut data,
            vec![NewModel {
                name: "SDXL".to_string(),
                source: Some("https://civitai.com/models/1".to_string()),
                tags: Some(vec!["SDXL".to_string()]),
                inference_params: Some("Steps 30".to_string()),
                ..Default::default()
            }],
        )
        .expect("create model")
        .remove(0);
        let prompt = service::create_prompts(
            &mut data,
            vec![NewPrompt {
                text: "cat, solo".to_string(),
                base_models: Some(vec!["SDXL".to_string(), "Flux.1".to_string()]),
                ..Default::default()
            }],
        )
        .expect("create prompt")
        .remove(0);
        let tag = service::create_tags(&mut data, vec!["风格".to_string()])
            .expect("create tag")
            .remove(0);
        let workspace = service::create_workspaces(
            &mut data,
            vec![NewWorkspace {
                name: Some("w".to_string()),
                ..Default::default()
            }],
        )
        .expect("create workspace")
        .remove(0);
        let example = service::create_examples(
            &mut data,
            vec![NewExample {
                positive: Some("a".to_string()),
                ..Default::default()
            }],
        )
        .expect("create example")
        .remove(0);
        std::fs::write(data.images_dir().join("x.png"), b"png").expect("write image");
        let image = service::add_image_record(&mut data, "x.png".to_string());

        persist(
            &data,
            &["prompt", "tag", "example", "image", "workspace", "model"],
        )
        .expect("persist");

        let reloaded = load_data(dir.path()).expect("reload");
        assert_eq!(reloaded.prompts.len(), 1);
        assert_eq!(reloaded.prompts[0].id, prompt.id);
        assert_eq!(reloaded.prompts[0].base_models, vec!["SDXL", "Flux.1"]);
        assert_eq!(reloaded.models.len(), 1);
        assert_eq!(reloaded.models[0].id, model.id);
        assert_eq!(reloaded.models[0].name, "SDXL");
        assert_eq!(reloaded.models[0].source, "https://civitai.com/models/1");
        assert_eq!(reloaded.models[0].tags, vec!["SDXL"]);
        assert_eq!(reloaded.models[0].inference_params, "Steps 30");
        assert_eq!(reloaded.tags[0].id, tag.id);
        assert_eq!(reloaded.workspaces[0].id, workspace.id);
        assert_eq!(reloaded.examples[0].id, example.id);
        assert_eq!(reloaded.images[0].id, image.id);
    }

    #[test]
    fn duplicate_prompt_and_tag_return_exists() {
        let (_dir, mut data) = temp_state();
        service::create_prompts(&mut data, vec![prompt_with("dup")]).expect("first prompt");
        let error = service::create_prompts(&mut data, vec![prompt_with("dup")]).unwrap_err();
        assert_eq!(error.code, "EXISTS");
        assert_eq!(data.prompts.len(), 1);

        let tag = service::create_tags(&mut data, vec!["t".to_string()])
            .expect("first tag")
            .remove(0);
        let error = service::create_tags(&mut data, vec!["t".to_string()]).unwrap_err();
        assert_eq!(error.code, "EXISTS");

        let other = service::create_tags(&mut data, vec!["u".to_string()])
            .expect("second tag")
            .remove(0);
        let error = service::update_tags(
            &mut data,
            vec![UpdateTag {
                id: other.id.clone(),
                text: Some("t".to_string()),
            }],
        )
        .unwrap_err();
        assert_eq!(error.code, "EXISTS");
        assert_eq!(data.tags.len(), 2);
        assert_eq!(data.tags[0].id, tag.id);
    }

    #[test]
    fn update_prompt_rejects_duplicate_text() {
        let (_dir, mut data) = temp_state();
        let created = service::create_prompts(&mut data, vec![prompt_with("a"), prompt_with("b")])
            .expect("create");
        let error = service::update_prompts(
            &mut data,
            vec![UpdatePrompt {
                id: created[1].id.clone(),
                text: Some("a".to_string()),
                ..Default::default()
            }],
        )
        .unwrap_err();
        assert_eq!(error.code, "EXISTS");
        assert_eq!(data.prompts[1].text, "b");
    }

    #[test]
    fn delete_tag_cascade_removes_references() {
        let (_dir, mut data) = temp_state();
        let tag = service::create_tags(&mut data, vec!["keep".to_string(), "drop".to_string()])
            .expect("tags");
        let (keep, drop) = (&tag[0], &tag[1]);
        service::create_prompts(
            &mut data,
            vec![NewPrompt {
                text: "p".to_string(),
                tag_ids: Some(vec![keep.id.clone(), drop.id.clone()]),
                ..Default::default()
            }],
        )
        .expect("prompt");
        service::create_workspaces(
            &mut data,
            vec![NewWorkspace {
                tag_ids: Some(vec![keep.id.clone(), drop.id.clone(), UNCATEGORIZED.to_string()]),
                ..Default::default()
            }],
        )
        .expect("workspace");

        service::delete_tags(&mut data, &[drop.id.clone()]);

        assert_eq!(data.tags.len(), 1);
        assert_eq!(data.prompts[0].tag_ids, vec![keep.id.clone()]);
        assert_eq!(
            data.workspaces[0].tag_ids,
            vec![keep.id.clone(), UNCATEGORIZED.to_string()]
        );
    }

    #[test]
    fn delete_example_cascade_removes_prompt_refs_images_and_files() {
        let (_dir, mut data) = temp_state();
        let images_dir = data.images_dir();
        std::fs::write(images_dir.join("keep.png"), b"keep").expect("write keep");
        std::fs::write(images_dir.join("drop.png"), b"drop").expect("write drop");
        let keep_image = service::add_image_record(&mut data, "keep.png".to_string());
        let drop_image = service::add_image_record(&mut data, "drop.png".to_string());

        let example = service::create_examples(
            &mut data,
            vec![NewExample {
                image_ids: Some(vec![drop_image.id.clone()]),
                ..Default::default()
            }],
        )
        .expect("example")
        .remove(0);
        service::create_prompts(
            &mut data,
            vec![NewPrompt {
                text: "p".to_string(),
                example_ids: Some(vec![example.id.clone()]),
                ..Default::default()
            }],
        )
        .expect("prompt");
        service::create_models(
            &mut data,
            vec![NewModel {
                name: "m".to_string(),
                example_ids: Some(vec![example.id.clone()]),
                ..Default::default()
            }],
        )
        .expect("model");

        service::delete_examples(&mut data, &[example.id.clone()]);

        assert!(data.examples.is_empty());
        assert!(data.prompts[0].example_ids.is_empty());
        assert!(data.models[0].example_ids.is_empty());
        assert_eq!(data.images.len(), 1);
        assert_eq!(data.images[0].id, keep_image.id);
        assert!(images_dir.join("keep.png").is_file());
        assert!(!images_dir.join("drop.png").exists());
    }

    #[test]
    fn delete_image_removes_example_references() {
        let (_dir, mut data) = temp_state();
        std::fs::write(data.images_dir().join("a.png"), b"a").expect("write");
        let thumb_dir = data.images_dir().join(".thumbs").join("a.png");
        std::fs::create_dir_all(&thumb_dir).expect("thumb dir");
        std::fs::write(thumb_dir.join("480.png"), b"thumb").expect("thumb file");
        let image = service::add_image_record(&mut data, "a.png".to_string());
        let example = service::create_examples(
            &mut data,
            vec![NewExample {
                image_ids: Some(vec![image.id.clone()]),
                ..Default::default()
            }],
        )
        .expect("example")
        .remove(0);

        service::remove_images(&mut data, &[image.id.clone()]);

        assert!(data.images.is_empty());
        assert!(data.examples[0].image_ids.is_empty());
        assert_eq!(data.examples[0].id, example.id);
        assert!(!thumb_dir.exists());
    }

    #[test]
    fn cleanup_drops_dangling_refs_but_keeps_uncategorized() {
        let (_dir, mut data) = temp_state();
        let tag = service::create_tags(&mut data, vec!["real".to_string()])
            .expect("tag")
            .remove(0);
        service::create_prompts(
            &mut data,
            vec![NewPrompt {
                text: "p".to_string(),
                tag_ids: Some(vec![
                    tag.id.clone(),
                    "ghost".to_string(),
                    UNCATEGORIZED.to_string(),
                ]),
                example_ids: Some(vec!["ghost-example".to_string()]),
                base_models: Some(vec!["keep-model".to_string()]),
                ..Default::default()
            }],
        )
        .expect("prompt");
        service::create_workspaces(
            &mut data,
            vec![NewWorkspace {
                tag_ids: Some(vec!["ghost".to_string(), UNCATEGORIZED.to_string()]),
                ..Default::default()
            }],
        )
        .expect("workspace");
        let example = service::create_examples(
            &mut data,
            vec![NewExample {
                image_ids: Some(vec!["ghost-image".to_string()]),
                ..Default::default()
            }],
        )
        .expect("example")
        .remove(0);
        service::create_models(
            &mut data,
            vec![NewModel {
                name: "m".to_string(),
                example_ids: Some(vec!["ghost-example".to_string()]),
                ..Default::default()
            }],
        )
        .expect("model");

        let changed = run_consistency_cleanup(&mut data);

        assert_eq!(changed, vec!["prompt", "workspace", "example", "model"]);
        assert_eq!(
            data.prompts[0].tag_ids,
            vec![tag.id.clone(), UNCATEGORIZED.to_string()]
        );
        assert!(data.prompts[0].example_ids.is_empty());
        assert_eq!(data.prompts[0].base_models, vec!["keep-model"]);
        assert_eq!(data.workspaces[0].tag_ids, vec![UNCATEGORIZED.to_string()]);
        assert!(data.examples[0].image_ids.is_empty());
        assert_eq!(data.examples[0].id, example.id);
        assert!(data.models[0].example_ids.is_empty());
    }

    #[test]
    fn cleanup_dedupes_tag_ids_preserving_order() {
        let (_dir, mut data) = temp_state();
        let a = service::create_tags(&mut data, vec!["a".to_string()])
            .expect("tag")
            .remove(0);
        let b = service::create_tags(&mut data, vec!["b".to_string()])
            .expect("tag")
            .remove(0);
        service::create_prompts(&mut data, vec![prompt_with("p")]).expect("prompt");
        service::create_workspaces(&mut data, vec![NewWorkspace::default()]).expect("workspace");
        // Simulate data persisted by an older client: valid but duplicated ids.
        data.prompts[0].tag_ids = vec![a.id.clone(), b.id.clone(), a.id.clone()];
        data.workspaces[0].tag_ids = vec![
            UNCATEGORIZED.to_string(),
            b.id.clone(),
            UNCATEGORIZED.to_string(),
            a.id.clone(),
            b.id.clone(),
        ];

        let changed = run_consistency_cleanup(&mut data);

        assert_eq!(changed, vec!["prompt", "workspace"]);
        assert_eq!(data.prompts[0].tag_ids, vec![a.id.clone(), b.id.clone()]);
        assert_eq!(
            data.workspaces[0].tag_ids,
            vec![UNCATEGORIZED.to_string(), b.id.clone(), a.id.clone()]
        );
    }

    #[test]
    fn service_dedupes_tag_ids_on_write() {
        let (_dir, mut data) = temp_state();
        let tag = service::create_tags(&mut data, vec!["a".to_string()])
            .expect("tag")
            .remove(0);
        let duplicated = vec![tag.id.clone(), tag.id.clone()];

        let prompt = service::create_prompts(
            &mut data,
            vec![NewPrompt {
                text: "p".to_string(),
                tag_ids: Some(duplicated.clone()),
                ..Default::default()
            }],
        )
        .expect("prompt")
        .remove(0);
        assert_eq!(prompt.tag_ids, vec![tag.id.clone()]);

        service::update_prompts(
            &mut data,
            vec![UpdatePrompt {
                id: prompt.id,
                tag_ids: Some(duplicated.clone()),
                ..Default::default()
            }],
        )
        .expect("update prompt");
        assert_eq!(data.prompts[0].tag_ids, vec![tag.id.clone()]);

        let workspace = service::create_workspaces(
            &mut data,
            vec![NewWorkspace {
                tag_ids: Some(vec![
                    UNCATEGORIZED.to_string(),
                    UNCATEGORIZED.to_string(),
                    tag.id.clone(),
                ]),
                ..Default::default()
            }],
        )
        .expect("workspace")
        .remove(0);
        assert_eq!(
            workspace.tag_ids,
            vec![UNCATEGORIZED.to_string(), tag.id.clone()]
        );

        service::update_workspaces(
            &mut data,
            vec![UpdateWorkspace {
                id: workspace.id,
                tag_ids: Some(duplicated),
                ..Default::default()
            }],
        )
        .expect("update workspace");
        assert_eq!(data.workspaces[0].tag_ids, vec![tag.id.clone()]);
    }

    #[test]
    fn workspace_json_roundtrips_byte_identically() {
        let (dir, mut data) = temp_state();
        let raw = r#"[{"id":"48cd6535","text":"构图","subTags":[{"id":"7054d768","text":"full body shot","translation":"","weight":"","brackets":[],"disabled":false,"kind":"mono"},{"id":"33709f92","text":"zoom","weight":"-6","disabled":false,"kind":"lora"}],"disabled":false,"kind":"group"}]"#;
        let positive: Vec<serde_json::Value> = serde_json::from_str(raw).expect("parse");
        let negative: Vec<serde_json::Value> = serde_json::from_str(
            r#"[{"id":"e1","text":"bad hands","translation":"","weight":"1.2","brackets":["round"],"disabled":false,"kind":"mono"}]"#,
        )
        .expect("parse negative");
        service::create_workspaces(
            &mut data,
            vec![NewWorkspace {
                name: Some("w".to_string()),
                positive: Some(positive.clone()),
                negative: Some(negative.clone()),
                ..Default::default()
            }],
        )
        .expect("workspace");
        persist(&data, &["workspace"]).expect("persist");

        let reloaded = load_data(dir.path()).expect("reload");
        assert_eq!(
            serde_json::to_string(&reloaded.workspaces[0].positive).unwrap(),
            serde_json::to_string(&positive).unwrap()
        );
        assert_eq!(
            serde_json::to_string(&reloaded.workspaces[0].negative).unwrap(),
            serde_json::to_string(&negative).unwrap()
        );
    }

    #[test]
    fn storage_paths_prefer_executable_directory() {
        let dir = tempfile::tempdir().expect("tempdir");
        let exe_dir = dir.path().join("portable");
        std::fs::create_dir(&exe_dir).expect("create exe dir");
        let app_config = dir.path().join("app-config");
        let app_data = dir.path().join("app-data");

        let paths = resolve_storage_paths(&exe_dir, &app_config, &app_data);

        assert_eq!(paths.config_path, exe_dir.join("config.json"));
        assert_eq!(paths.default_data_dir, exe_dir.join("data"));
        let probe = exe_dir.join(format!(".prompt-box-write-probe-{}", std::process::id()));
        assert!(!probe.exists());
    }

    #[test]
    fn storage_paths_fall_back_when_executable_directory_is_unwritable() {
        let dir = tempfile::tempdir().expect("tempdir");
        let missing_exe_dir = dir.path().join("missing");
        let app_config = dir.path().join("app-config");
        let app_data = dir.path().join("app-data");

        let paths = resolve_storage_paths(&missing_exe_dir, &app_config, &app_data);

        assert_eq!(paths.config_path, app_config.join("config.json"));
        assert_eq!(paths.default_data_dir, app_data.join("data"));
    }

    #[test]
    fn invalid_json_reports_store_error_without_overwriting() {
        let (dir, _data) = temp_state();
        let path = dir.path().join("prompt.json");
        std::fs::write(&path, "{ not json").expect("write invalid");

        let error = load_data(dir.path()).unwrap_err();
        assert_eq!(error.code, "STORE_ERROR");
        assert!(error.message.contains("prompt.json"));
        assert_eq!(std::fs::read_to_string(&path).unwrap(), "{ not json");
    }
}
