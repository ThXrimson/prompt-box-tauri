mod commands;
mod hash;
mod models;
mod png_metadata;
mod service;
mod storage;
mod thumbnail;

use std::borrow::Cow;

use tauri::http::{header, Response, StatusCode};
use tauri::Manager;

use storage::AppState;

fn content_type_for(file_name: &str) -> &'static str {
    let ext = file_name
        .rsplit_once('.')
        .map(|(_, ext)| ext.to_ascii_lowercase())
        .unwrap_or_default();
    match ext.as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "bmp" => "image/bmp",
        "avif" => "image/avif",
        "svg" => "image/svg+xml",
        "ico" => "image/x-icon",
        _ => "application/octet-stream",
    }
}

fn empty_response(status: StatusCode) -> Response<Cow<'static, [u8]>> {
    Response::builder()
        .status(status)
        .body(Cow::Owned(Vec::new()))
        .expect("static response")
}

const IMMUTABLE_CACHE: &str = "private, max-age=31536000, immutable";

fn image_bytes(bytes: Vec<u8>, content_type: &str) -> Response<Cow<'static, [u8]>> {
    Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, content_type)
        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
        .header(header::CACHE_CONTROL, IMMUTABLE_CACHE)
        .body(Cow::Owned(bytes))
        .expect("image response")
}

fn requested_thumbnail_width(uri: &tauri::http::Uri) -> Option<u32> {
    uri.query()?.split('&').find_map(|pair| {
        let (key, value) = pair.split_once('=')?;
        if key == "w" {
            value.parse::<u32>().ok()
        } else {
            None
        }
    })
}

fn image_response(app: &tauri::AppHandle, request: &tauri::http::Request<Vec<u8>>) -> Response<Cow<'static, [u8]>> {
    let raw = request.uri().path().trim_start_matches('/');
    let Ok(decoded) = percent_encoding::percent_decode_str(raw).decode_utf8() else {
        return empty_response(StatusCode::BAD_REQUEST);
    };
    let file_name = decoded.as_ref();
    if file_name.is_empty()
        || file_name.contains('/')
        || file_name.contains('\\')
        || file_name.contains("..")
    {
        return empty_response(StatusCode::BAD_REQUEST);
    }

    let images_dir = {
        let state = app.state::<AppState>();
        state.lock().images_dir()
    };
    let original_path = images_dir.join(file_name);
    if !original_path.is_file() {
        return empty_response(StatusCode::NOT_FOUND);
    }

    if let Some(width) = requested_thumbnail_width(request.uri()) {
        if let Some(thumbnail) = thumbnail::get_or_create(&images_dir, file_name, width) {
            if let Ok(bytes) = std::fs::read(&thumbnail) {
                return image_bytes(bytes, "image/png");
            }
        }
    }

    let Ok(bytes) = std::fs::read(&original_path) else {
        return empty_response(StatusCode::NOT_FOUND);
    };
    image_bytes(bytes, content_type_for(file_name))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(
            tauri_plugin_log::Builder::new()
                .level(log::LevelFilter::Info)
                .targets([
                    tauri_plugin_log::Target::new(tauri_plugin_log::TargetKind::Stdout),
                    tauri_plugin_log::Target::new(tauri_plugin_log::TargetKind::LogDir {
                        file_name: Some("prompt-box".into()),
                    }),
                ])
                .build(),
        )
        .setup(|app| {
            let state = AppState::new(app.handle())?;
            app.manage(state);
            app.manage(hash::HashJobs::default());
            Ok(())
        })
        .register_uri_scheme_protocol("image", |ctx, request| {
            image_response(ctx.app_handle(), &request)
        })
        .invoke_handler(tauri::generate_handler![
            commands::other::get_snapshot,
            commands::other::set_data_dir,
            commands::other::use_default_data_dir,
            commands::other::file_sha256,
            commands::other::hash_cancel,
            commands::other::translate_by_deeplx,
            commands::metadata::read_png_metadata,
            commands::prompt::create_prompts,
            commands::prompt::update_prompts,
            commands::prompt::delete_prompts,
            commands::tag::create_tags,
            commands::tag::update_tags,
            commands::tag::delete_tags,
            commands::example::create_examples,
            commands::example::update_examples,
            commands::example::delete_examples,
            commands::image::create_images,
            commands::image::create_image_data_url,
            commands::image::update_images,
            commands::image::delete_images,
            commands::image::save_image,
            commands::model::create_models,
            commands::model::update_models,
            commands::model::delete_models,
            commands::workspace::create_workspaces,
            commands::workspace::update_workspaces,
            commands::workspace::delete_workspaces,
        ])
        .run(tauri::generate_context!())
        .expect("error while building tauri application");
}
