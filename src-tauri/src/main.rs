#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::Manager;

mod analytics;
mod credentials;
mod venice;
mod video;

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::Builder::new().open_js_links_on_click(false).build())
        .manage(video::Videos::default())
        .manage(credentials::Account::default())
        .on_window_event(|window, event| {
            if matches!(event, tauri::WindowEvent::Destroyed) {
                window.state::<video::Videos>().close();
            }
        })
        .invoke_handler(tauri::generate_handler![
            credentials::status, credentials::save, credentials::forget,
            video::video_request, video::video_read, video::video_cancel, video::video_discard, video::video_save,
            video::video_save_history,
            venice::models, venice::balance, venice::chat, venice::stop,
            analytics::track
        ])
        .run(tauri::generate_context!())
        .expect("Could not launch Vesta");
}
