#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod credentials;
mod venice;

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::Builder::new().open_js_links_on_click(false).build())
        .manage(credentials::Account::default())
        .invoke_handler(tauri::generate_handler![
            credentials::status, credentials::save, credentials::forget,
            venice::models, venice::balance, venice::chat, venice::stop
        ])
        .run(tauri::generate_context!())
        .expect("Could not launch Venice Chat");
}
