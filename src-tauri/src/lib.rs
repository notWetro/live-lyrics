use tauri::{Emitter, Manager, WindowEvent};
use std::sync::Arc;
use tokio::sync::Mutex;
mod churchtools;
mod office;
mod stage_server;
use stage_server::{StageServer, StageStatus};

#[tauri::command]
async fn start_stage_server(app: tauri::AppHandle, state: tauri::State<'_ , Mutex<StageServer>>, port: u16, token: String) -> Result<StageStatus, String> {
    if port < 1024 { return Err("Choose a port from 1024 to 65535".to_string()); }
    let asset_app = app.clone();
    let assets = Arc::new(move |path: &str| asset_app.asset_resolver().get(path.to_string()).map(|a| (a.bytes, a.mime_type)));
    let cmd_app = app.clone();
    let on_command = Arc::new(move |cmd: &'static str| {
        let _ = cmd_app.emit_to("main", "stage-wifi-command", cmd);
    });
    let mut server = state.lock().await;
    server.start(port, token, assets, on_command).await?;
    Ok(server.status())
}

#[tauri::command]
async fn set_stage_remote_control(state: tauri::State<'_ , Mutex<StageServer>>, enabled: bool) -> Result<StageStatus, String> {
    let server = state.lock().await;
    server.set_remote_control(enabled);
    Ok(server.status())
}

#[tauri::command]
async fn stop_stage_server(state: tauri::State<'_ , Mutex<StageServer>>) -> Result<(), String> {
    state.lock().await.stop().await;
    Ok(())
}

#[tauri::command]
async fn stage_server_status(state: tauri::State<'_ , Mutex<StageServer>>) -> Result<StageStatus, String> {
    Ok(state.lock().await.status())
}

#[tauri::command]
async fn broadcast_stage_frame(state: tauri::State<'_ , Mutex<StageServer>>, frame: String) -> Result<(), String> {
    if frame.len() > 1024 * 1024 { return Err("Stage frame is too large".to_string()); }
    let json: serde_json::Value = serde_json::from_str(&frame).map_err(|e| e.to_string())?;
    if json["version"] != 1 { return Err("Unsupported stage frame".to_string()); }
    state.lock().await.publish(frame);
    Ok(())
}

#[tauri::command]
async fn churchtools_request(base_url: String, token: String, path: String) -> Result<String, String> {
    churchtools::get_json(&base_url, &token, &path).await
}

#[tauri::command]
async fn churchtools_download(base_url: String, token: String, file_url: String) -> Result<Vec<u8>, String> {
    churchtools::download_file(&base_url, &token, &file_url).await
}

#[tauri::command]
fn detect_office_converter() -> Option<String> {
    office::detect_converter()
}

#[tauri::command]
async fn convert_pptx_to_pdf(data: Vec<u8>) -> Result<Vec<u8>, String> {
    office::convert_pptx_to_pdf(data).await
}

/// Opens the system print dialog for the calling window (printing and "Save as PDF").
#[tauri::command]
fn print_page(window: tauri::WebviewWindow) -> Result<(), String> {
    window.print().map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_sql::Builder::default().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .manage(Mutex::new(StageServer::new()))
        .invoke_handler(tauri::generate_handler![print_page, start_stage_server, stop_stage_server, stage_server_status, set_stage_remote_control, broadcast_stage_frame, churchtools_request, churchtools_download, detect_office_converter, convert_pptx_to_pdf])
        .on_window_event(|window, event| {
            // Closing the control window quits the app, output windows included.
            if let WindowEvent::CloseRequested { .. } = event {
                if window.label() == "main" {
                    window.app_handle().exit(0);
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running Live Lyrics");
}
