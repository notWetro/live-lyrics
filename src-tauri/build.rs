fn main() {
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&["print_page", "start_stage_server", "stop_stage_server", "stage_server_status", "set_stage_remote_control", "broadcast_stage_frame", "churchtools_request", "churchtools_download"]),
    )).expect("Tauri build configuration failed")
}
