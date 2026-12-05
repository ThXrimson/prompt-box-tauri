use crate::models::{
    ApiError, ApiResult, Example, Image, Model, NewExample, NewModel, NewPrompt, NewWorkspace, Prompt,
    Tag, UpdateExample, UpdateImage, UpdateModel, UpdatePrompt, UpdateTag, UpdateWorkspace,
    Workspace,
};
use crate::storage::{dedup_ids, now_ms, Data};

pub fn require_text(value: &str, field: &str) -> ApiResult<String> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return Err(ApiError::invalid_param(format!("{field}不能为空")));
    }
    Ok(trimmed.to_string())
}

fn unique_tag_ids(mut ids: Vec<String>) -> Vec<String> {
    dedup_ids(&mut ids);
    ids
}

pub fn create_prompts(data: &mut Data, prompts: Vec<NewPrompt>) -> ApiResult<Vec<Prompt>> {
    let mut seen: Vec<String> = data.prompts.iter().map(|item| item.text.clone()).collect();
    let now = now_ms();
    let mut created = Vec::with_capacity(prompts.len());

    for input in prompts {
        let text = require_text(&input.text, "提示词")?;
        if seen.iter().any(|existing| existing == &text) {
            return Err(ApiError::exists(format!("提示词已存在: {text}")));
        }
        seen.push(text.clone());
        created.push(Prompt {
            id: uuid::Uuid::new_v4().to_string(),
            text,
            translation: input.translation.unwrap_or_default(),
            description: input.description.unwrap_or_default(),
            source: input.source.unwrap_or_default(),
            kind: input.kind.unwrap_or_default(),
            related_texts: input.related_texts.unwrap_or_default(),
            base_models: input.base_models.unwrap_or_default(),
            model_ids: Vec::new(),
            tag_ids: unique_tag_ids(input.tag_ids.unwrap_or_default()),
            example_ids: input.example_ids.unwrap_or_default(),
            rate: input.rate.unwrap_or(0),
            create_time: now,
            update_time: now,
        });
    }

    data.prompts.extend(created.iter().cloned());
    Ok(created)
}

pub fn update_prompts(data: &mut Data, prompts: Vec<UpdatePrompt>) -> ApiResult<Vec<Prompt>> {
    let now = now_ms();
    let mut updated = Vec::with_capacity(prompts.len());

    for input in prompts {
        let index = data
            .prompts
            .iter()
            .position(|item| item.id == input.id)
            .ok_or_else(|| ApiError::not_found(format!("提示词不存在: {}", input.id)))?;
        let mut next = data.prompts[index].clone();

        if let Some(text) = input.text {
            let text = require_text(&text, "提示词")?;
            let duplicated = data
                .prompts
                .iter()
                .enumerate()
                .any(|(other, item)| other != index && item.text == text);
            if duplicated {
                return Err(ApiError::exists(format!("提示词已存在: {text}")));
            }
            next.text = text;
        }
        if let Some(value) = input.translation {
            next.translation = value;
        }
        if let Some(value) = input.description {
            next.description = value;
        }
        if let Some(value) = input.source {
            next.source = value;
        }
        if let Some(value) = input.kind {
            next.kind = value;
        }
        if let Some(value) = input.related_texts {
            next.related_texts = value;
        }
        if let Some(value) = input.base_models {
            next.base_models = value;
        }
        if let Some(value) = input.tag_ids {
            next.tag_ids = unique_tag_ids(value);
        }
        if let Some(value) = input.example_ids {
            next.example_ids = value;
        }
        if let Some(value) = input.rate {
            next.rate = value;
        }
        next.update_time = now;

        data.prompts[index] = next.clone();
        updated.push(next);
    }

    Ok(updated)
}

pub fn delete_prompts(data: &mut Data, ids: &[String]) {
    data.prompts.retain(|item| !ids.contains(&item.id));
}

pub fn create_models(data: &mut Data, models: Vec<NewModel>) -> ApiResult<Vec<Model>> {
    let mut seen: Vec<String> = data.models.iter().map(|item| item.name.clone()).collect();
    let now = now_ms();
    let mut created = Vec::with_capacity(models.len());

    for input in models {
        let name = require_text(&input.name, "模型名")?;
        if seen.iter().any(|existing| existing == &name) {
            return Err(ApiError::exists(format!("模型已存在: {name}")));
        }
        seen.push(name.clone());
        created.push(Model {
            id: uuid::Uuid::new_v4().to_string(),
            name,
            source: input.source.unwrap_or_default(),
            tags: input.tags.unwrap_or_default(),
            example_ids: input.example_ids.unwrap_or_default(),
            inference_params: input.inference_params.unwrap_or_default(),
            create_time: now,
            update_time: now,
        });
    }

    data.models.extend(created.iter().cloned());
    Ok(created)
}

pub fn update_models(data: &mut Data, models: Vec<UpdateModel>) -> ApiResult<Vec<Model>> {
    let now = now_ms();
    let mut updated = Vec::with_capacity(models.len());

    for input in models {
        let index = data
            .models
            .iter()
            .position(|item| item.id == input.id)
            .ok_or_else(|| ApiError::not_found(format!("模型不存在: {}", input.id)))?;
        let mut next = data.models[index].clone();

        if let Some(name) = input.name {
            let name = require_text(&name, "模型名")?;
            let duplicated = data
                .models
                .iter()
                .enumerate()
                .any(|(other, item)| other != index && item.name == name);
            if duplicated {
                return Err(ApiError::exists(format!("模型已存在: {name}")));
            }
            next.name = name;
        }
        if let Some(value) = input.source {
            next.source = value;
        }
        if let Some(value) = input.tags {
            next.tags = value;
        }
        if let Some(value) = input.example_ids {
            next.example_ids = value;
        }
        if let Some(value) = input.inference_params {
            next.inference_params = value;
        }
        next.update_time = now;

        data.models[index] = next.clone();
        updated.push(next);
    }

    Ok(updated)
}

pub fn delete_models(data: &mut Data, ids: &[String]) {
    data.models.retain(|item| !ids.contains(&item.id));
}

pub fn create_tags(data: &mut Data, tags: Vec<String>) -> ApiResult<Vec<Tag>> {
    let mut seen: Vec<String> = data.tags.iter().map(|item| item.text.clone()).collect();
    let now = now_ms();
    let mut created = Vec::with_capacity(tags.len());

    for input in tags {
        let text = require_text(&input, "标签")?;
        if seen.iter().any(|existing| existing == &text) {
            return Err(ApiError::exists(format!("标签已存在: {text}")));
        }
        seen.push(text.clone());
        created.push(Tag {
            id: uuid::Uuid::new_v4().to_string(),
            text,
            create_time: now,
            update_time: now,
        });
    }

    data.tags.extend(created.iter().cloned());
    Ok(created)
}

pub fn update_tags(data: &mut Data, tags: Vec<UpdateTag>) -> ApiResult<Vec<Tag>> {
    let now = now_ms();
    let mut updated = Vec::with_capacity(tags.len());

    for input in tags {
        let index = data
            .tags
            .iter()
            .position(|item| item.id == input.id)
            .ok_or_else(|| ApiError::not_found(format!("标签不存在: {}", input.id)))?;
        let text = require_text(
            input
                .text
                .as_deref()
                .ok_or_else(|| ApiError::invalid_param("标签内容不能为空"))?,
            "标签",
        )?;
        let duplicated = data
            .tags
            .iter()
            .enumerate()
            .any(|(other, item)| other != index && item.text == text);
        if duplicated {
            return Err(ApiError::exists(format!("标签已存在: {text}")));
        }
        let mut next = data.tags[index].clone();
        next.text = text;
        next.update_time = now;
        data.tags[index] = next.clone();
        updated.push(next);
    }

    Ok(updated)
}

pub fn delete_tags(data: &mut Data, ids: &[String]) {
    data.tags.retain(|item| !ids.contains(&item.id));
    for prompt in &mut data.prompts {
        prompt.tag_ids.retain(|id| !ids.contains(id));
    }
    for workspace in &mut data.workspaces {
        workspace.tag_ids.retain(|id| !ids.contains(id));
    }
}

pub fn create_examples(data: &mut Data, examples: Vec<NewExample>) -> ApiResult<Vec<Example>> {
    let now = now_ms();
    let created: Vec<Example> = examples
        .into_iter()
        .map(|input| Example {
            id: uuid::Uuid::new_v4().to_string(),
            positive: input.positive.unwrap_or_default(),
            negative: input.negative.unwrap_or_default(),
            extra: input.extra.unwrap_or_default(),
            image_ids: input.image_ids.unwrap_or_default(),
            create_time: now,
            update_time: now,
        })
        .collect();

    data.examples.extend(created.iter().cloned());
    Ok(created)
}

pub fn update_examples(data: &mut Data, examples: Vec<UpdateExample>) -> ApiResult<Vec<Example>> {
    let now = now_ms();
    let mut updated = Vec::with_capacity(examples.len());

    for input in examples {
        let index = data
            .examples
            .iter()
            .position(|item| item.id == input.id)
            .ok_or_else(|| ApiError::not_found(format!("示例不存在: {}", input.id)))?;
        let mut next = data.examples[index].clone();
        if let Some(value) = input.positive {
            next.positive = value;
        }
        if let Some(value) = input.negative {
            next.negative = value;
        }
        if let Some(value) = input.extra {
            next.extra = value;
        }
        if let Some(value) = input.image_ids {
            next.image_ids = value;
        }
        next.update_time = now;
        data.examples[index] = next.clone();
        updated.push(next);
    }

    Ok(updated)
}

pub fn delete_examples(data: &mut Data, ids: &[String]) {
    let image_ids: Vec<String> = data
        .examples
        .iter()
        .filter(|item| ids.contains(&item.id))
        .flat_map(|item| item.image_ids.clone())
        .collect();

    data.examples.retain(|item| !ids.contains(&item.id));
    for prompt in &mut data.prompts {
        prompt.example_ids.retain(|id| !ids.contains(id));
    }
    for model in &mut data.models {
        model.example_ids.retain(|id| !ids.contains(id));
    }
    remove_images(data, &image_ids);
}

pub fn remove_images(data: &mut Data, image_ids: &[String]) {
    let images_dir = data.images_dir();
    data.images.retain(|image| {
        if image_ids.contains(&image.id) {
            delete_image_file(&images_dir, &image.file_name);
            false
        } else {
            true
        }
    });
    for example in &mut data.examples {
        example.image_ids.retain(|id| !image_ids.contains(id));
    }
}

fn delete_image_file(images_dir: &std::path::Path, file_name: &str) {
    let path = images_dir.join(file_name);
    if let Err(error) = std::fs::remove_file(&path) {
        if error.kind() != std::io::ErrorKind::NotFound {
            log::warn!("failed to delete {}: {error}", path.display());
        }
    }
    crate::thumbnail::remove_for(images_dir, file_name);
}

pub fn add_image_record(data: &mut Data, file_name: String) -> Image {
    let now = now_ms();
    let image = Image {
        id: uuid::Uuid::new_v4().to_string(),
        file_name,
        create_time: now,
        update_time: now,
    };
    data.images.push(image.clone());
    image
}

pub fn update_images(data: &mut Data, images: Vec<UpdateImage>) -> ApiResult<Vec<Image>> {
    let now = now_ms();
    let mut updated = Vec::with_capacity(images.len());

    for input in images {
        let index = data
            .images
            .iter()
            .position(|item| item.id == input.id)
            .ok_or_else(|| ApiError::not_found(format!("图片不存在: {}", input.id)))?;
        let mut next = data.images[index].clone();
        if let Some(value) = input.file_name {
            next.file_name = value;
        }
        next.update_time = now;
        data.images[index] = next.clone();
        updated.push(next);
    }

    Ok(updated)
}

pub fn save_image(data: &Data, id: &str, dest: &str) -> ApiResult<bool> {
    let image = data
        .images
        .iter()
        .find(|item| item.id == id)
        .ok_or_else(|| ApiError::not_found(format!("图片不存在: {id}")))?;
    let source = data.images_dir().join(&image.file_name);
    std::fs::copy(&source, dest)
        .map(|_| true)
        .map_err(|error| ApiError::store(format!("保存图片失败: {error}")))
}

pub fn create_workspaces(
    data: &mut Data,
    workspaces: Vec<NewWorkspace>,
) -> ApiResult<Vec<Workspace>> {
    let now = now_ms();
    let created: Vec<Workspace> = workspaces
        .into_iter()
        .map(|input| Workspace {
            id: uuid::Uuid::new_v4().to_string(),
            name: input.name.unwrap_or_default(),
            positive: input.positive.unwrap_or_default(),
            negative: input.negative.unwrap_or_default(),
            tag_ids: unique_tag_ids(input.tag_ids.unwrap_or_default()),
            create_time: now,
            update_time: now,
        })
        .collect();

    data.workspaces.extend(created.iter().cloned());
    Ok(created)
}

pub fn update_workspaces(
    data: &mut Data,
    workspaces: Vec<UpdateWorkspace>,
) -> ApiResult<Vec<Workspace>> {
    let now = now_ms();
    let mut updated = Vec::with_capacity(workspaces.len());

    for input in workspaces {
        let index = data
            .workspaces
            .iter()
            .position(|item| item.id == input.id)
            .ok_or_else(|| ApiError::not_found(format!("工作区不存在: {}", input.id)))?;
        let mut next = data.workspaces[index].clone();
        if let Some(value) = input.name {
            next.name = value;
        }
        if let Some(value) = input.positive {
            next.positive = value;
        }
        if let Some(value) = input.negative {
            next.negative = value;
        }
        if let Some(value) = input.tag_ids {
            next.tag_ids = unique_tag_ids(value);
        }
        next.update_time = now;
        data.workspaces[index] = next.clone();
        updated.push(next);
    }

    Ok(updated)
}

pub fn delete_workspaces(data: &mut Data, ids: &[String]) {
    data.workspaces.retain(|item| !ids.contains(&item.id));
}
