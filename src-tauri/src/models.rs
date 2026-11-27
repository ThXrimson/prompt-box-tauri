use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum PromptKind {
    #[default]
    Normal,
    Special,
    Lora,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Prompt {
    pub id: String,
    pub text: String,
    #[serde(default)]
    pub translation: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub source: String,
    #[serde(default)]
    pub kind: PromptKind,
    #[serde(default)]
    pub related_texts: Vec<String>,
    #[serde(default)]
    pub base_models: Vec<String>,
    /// Legacy links from the short-lived "prompt references a Model record"
    /// experiment. Converted back to `base_models` on load; never written.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub model_ids: Vec<String>,
    #[serde(default)]
    pub tag_ids: Vec<String>,
    #[serde(default)]
    pub example_ids: Vec<String>,
    #[serde(default)]
    pub rate: i32,
    pub create_time: i64,
    pub update_time: i64,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct NewPrompt {
    pub text: String,
    pub translation: Option<String>,
    pub description: Option<String>,
    pub source: Option<String>,
    pub kind: Option<PromptKind>,
    pub related_texts: Option<Vec<String>>,
    pub base_models: Option<Vec<String>>,
    pub tag_ids: Option<Vec<String>>,
    pub example_ids: Option<Vec<String>>,
    pub rate: Option<i32>,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct UpdatePrompt {
    pub id: String,
    pub text: Option<String>,
    pub translation: Option<String>,
    pub description: Option<String>,
    pub source: Option<String>,
    pub kind: Option<PromptKind>,
    pub related_texts: Option<Vec<String>>,
    pub base_models: Option<Vec<String>>,
    pub tag_ids: Option<Vec<String>>,
    pub example_ids: Option<Vec<String>>,
    pub rate: Option<i32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Model {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub source: String,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub example_ids: Vec<String>,
    #[serde(default)]
    pub inference_params: String,
    pub create_time: i64,
    pub update_time: i64,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct NewModel {
    pub name: String,
    pub source: Option<String>,
    pub tags: Option<Vec<String>>,
    pub example_ids: Option<Vec<String>>,
    pub inference_params: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct UpdateModel {
    pub id: String,
    pub name: Option<String>,
    pub source: Option<String>,
    pub tags: Option<Vec<String>>,
    pub example_ids: Option<Vec<String>>,
    pub inference_params: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Tag {
    pub id: String,
    pub text: String,
    pub create_time: i64,
    pub update_time: i64,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct UpdateTag {
    pub id: String,
    pub text: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Example {
    pub id: String,
    #[serde(default)]
    pub positive: String,
    #[serde(default)]
    pub negative: String,
    #[serde(default)]
    pub extra: String,
    #[serde(default)]
    pub image_ids: Vec<String>,
    pub create_time: i64,
    pub update_time: i64,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct NewExample {
    pub positive: Option<String>,
    pub negative: Option<String>,
    pub extra: Option<String>,
    pub image_ids: Option<Vec<String>>,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct UpdateExample {
    pub id: String,
    pub positive: Option<String>,
    pub negative: Option<String>,
    pub extra: Option<String>,
    pub image_ids: Option<Vec<String>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Image {
    pub id: String,
    pub file_name: String,
    pub create_time: i64,
    pub update_time: i64,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct UpdateImage {
    pub id: String,
    pub file_name: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Workspace {
    pub id: String,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub positive: Vec<Value>,
    #[serde(default)]
    pub negative: Vec<Value>,
    #[serde(default)]
    pub tag_ids: Vec<String>,
    pub create_time: i64,
    pub update_time: i64,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct NewWorkspace {
    pub name: Option<String>,
    pub positive: Option<Vec<Value>>,
    pub negative: Option<Vec<Value>>,
    pub tag_ids: Option<Vec<String>>,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct UpdateWorkspace {
    pub id: String,
    pub name: Option<String>,
    pub positive: Option<Vec<Value>>,
    pub negative: Option<Vec<Value>>,
    pub tag_ids: Option<Vec<String>>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    pub prompts: Vec<Prompt>,
    pub tags: Vec<Tag>,
    pub examples: Vec<Example>,
    pub images: Vec<Image>,
    pub workspaces: Vec<Workspace>,
    pub models: Vec<Model>,
    pub data_dir: String,
    pub data_dir_override: Option<String>,
    pub first_run: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PngTextChunk {
    pub keyword: String,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PngMetadata {
    pub file_name: String,
    pub file_size: u64,
    pub width: u32,
    pub height: u32,
    pub text_chunks: Vec<PngTextChunk>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ApiError {
    pub code: &'static str,
    pub message: String,
}

impl ApiError {
    pub fn new(code: &'static str, message: impl Into<String>) -> Self {
        Self {
            code,
            message: message.into(),
        }
    }

    pub fn exists(message: impl Into<String>) -> Self {
        Self::new("EXISTS", message)
    }

    pub fn not_found(message: impl Into<String>) -> Self {
        Self::new("NOT_FOUND", message)
    }

    pub fn invalid_param(message: impl Into<String>) -> Self {
        Self::new("INVALID_PARAM", message)
    }

    pub fn store(message: impl Into<String>) -> Self {
        Self::new("STORE_ERROR", message)
    }

    pub fn invalid_data_dir(message: impl Into<String>) -> Self {
        Self::new("INVALID_DATA_DIR", message)
    }
}

pub type ApiResult<T> = Result<T, ApiError>;
