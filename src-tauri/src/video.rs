use crate::credentials::Account;
use reqwest::{redirect::Policy, Client};
use serde_json::{json, Value};
use std::{collections::HashMap, path::PathBuf, sync::Mutex, time::Duration};
use tauri::{Manager, State};
use tokio::{
    fs,
    io::{AsyncReadExt, AsyncSeekExt, AsyncWriteExt},
    sync::oneshot,
};

const MAX: u64 = 256 * 1024 * 1024;
struct Temp(PathBuf);
impl Drop for Temp {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
    }
}
#[derive(Default)]
pub struct Videos {
    pending: Mutex<HashMap<String, oneshot::Sender<()>>>,
    files: Mutex<HashMap<String, Temp>>,
}
impl Videos {
    pub fn close(&self) {
        if let Ok(mut pending) = self.pending.lock() {
            pending.clear();
        }
        if let Ok(mut files) = self.files.lock() {
            files.clear();
        }
    }
}
fn failed() -> Value {
    json!({"status":502})
}
fn link_url(payload: &Value) -> Result<reqwest::Url, Value> {
    let url = reqwest::Url::parse(payload["download_url"].as_str().ok_or_else(failed)?)
        .map_err(|_| failed())?;
    if url.origin().ascii_serialization() != "https://api.venice.ai"
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return Err(failed());
    }
    Ok(url)
}
async fn request(
    account: &Account,
    videos: &Videos,
    action: &str,
    payload: Value,
    id: &str,
) -> Result<Value, Value> {
    let client = Client::builder()
        .redirect(Policy::none())
        .timeout(Duration::from_secs(300))
        .read_timeout(Duration::from_secs(60))
        .build()
        .map_err(|_| failed())?;
    let base = "https://api.venice.ai/api/v1";
    let req = match action {
        "download" => client.get(link_url(&payload)?),
        "revoke" => client.delete(link_url(&payload)?),
        _ => {
            let token = account.token().map_err(|code| json!({"status":code}))?;
            match action {
                "models" => client.get(format!("{base}/models?type=video")),
                "image_models" => client.get(format!("{base}/models?type=image")),
                "image" => {
                    let mut body = payload;
                    body.as_object_mut()
                        .ok_or_else(failed)?
                        .insert("return_binary".into(), json!(false));
                    client.post(format!("{base}/image/generate")).json(&body)
                }
                "enhance" => client
                    .post(format!("{base}/chat/completions"))
                    .json(&payload),
                "quote" | "queue" | "retrieve" | "complete" => {
                    client.post(format!("{base}/video/{action}")).json(&payload)
                }
                _ => return Err(failed()),
            }
            .bearer_auth(token.as_str())
        }
    };
    let mut response = req.send().await.map_err(|_| failed())?;
    let status = response.status();
    if !status.is_success() {
        let retry = response
            .headers()
            .get("retry-after")
            .and_then(|v| v.to_str().ok())
            .map(String::from);
        let data = response.json::<Value>().await.unwrap_or_default();
        let mut body = json!({"status":status.as_u16(),"retryAfter":retry,
            "retryable":data.get("retryable").or_else(||data.pointer("/error/retryable")),
            "credits_refunded":data.get("credits_refunded").or_else(||data.pointer("/error/credits_refunded"))});
        // A rejected request explains itself. The app sanitizes it before display.
        if matches!(status.as_u16(), 400 | 422) {
            let text = [data.get("message"), data.get("error"), data.pointer("/error/message")]
                .into_iter()
                .flatten()
                .find_map(|v| v.as_str());
            if let Some(text) = text {
                body["message"] = json!(text.chars().take(500).collect::<String>());
            }
        }
        return Err(body);
    }
    if action == "revoke" {
        return Ok(json!({}));
    }
    if matches!(action, "retrieve" | "download")
        && response
            .headers()
            .get("content-type")
            .and_then(|s| s.to_str().ok())
            .unwrap_or("")
            .split(';')
            .next()
            .unwrap_or("")
            .trim()
            .eq_ignore_ascii_case("video/mp4")
    {
        if response.content_length().unwrap_or(0) > MAX {
            return Err(failed());
        }
        let path = std::env::temp_dir().join(format!("vesta-{id}.mp4"));
        let mut options = fs::OpenOptions::new();
        options.write(true).create_new(true);
        #[cfg(unix)]
        options.mode(0o600);
        let output = options.open(&path).await.map_err(|_| failed())?;
        let temp = Temp(path);
        let mut file = output;
        let mut size = 0;
        while let Some(bytes) = response.chunk().await.map_err(|_| failed())? {
            size += bytes.len() as u64;
            if size > MAX {
                return Err(failed());
            }
            file.write_all(&bytes).await.map_err(|_| failed())?;
        }
        file.flush().await.map_err(|_| failed())?;
        file.sync_all().await.map_err(|_| failed())?;
        drop(file);
        videos
            .files
            .lock()
            .map_err(|_| failed())?
            .insert(id.to_owned(), temp);
        return Ok(json!({"file":id,"size":size}));
    }
    response.json().await.map_err(|_| failed())
}

#[tauri::command]
pub async fn video_request(
    account: State<'_, Account>,
    videos: State<'_, Videos>,
    id: String,
    action: String,
    payload: Value,
) -> Result<Value, Value> {
    if id.len() != 36 || !id.bytes().all(|c| c.is_ascii_hexdigit() || c == b'-') {
        return Err(failed());
    }
    let (tx, rx) = oneshot::channel();
    videos
        .pending
        .lock()
        .map_err(|_| failed())?
        .insert(id.clone(), tx);
    let mut changed = account.video_reset.subscribe();
    let result = tokio::select! {
        _=changed.changed()=>Err(failed()),
        _=rx=>Err(failed()),
        value=request(&account,&videos,&action,payload,&id)=>value
    };
    videos.pending.lock().map_err(|_| failed())?.remove(&id);
    result
}
#[tauri::command]
pub fn video_cancel(videos: State<Videos>, id: String) {
    if let Ok(mut map) = videos.pending.lock() {
        map.remove(&id);
    }
}
#[tauri::command]
pub fn video_discard(videos: State<Videos>, handle: String) {
    if let Ok(mut map) = videos.files.lock() {
        map.remove(&handle);
    }
}
fn source(videos: &Videos, handle: &str) -> Result<PathBuf, ()> {
    Ok(videos
        .files
        .lock()
        .map_err(|_| ())?
        .get(handle)
        .ok_or(())?
        .0
        .clone())
}
#[tauri::command]
pub async fn video_read(
    videos: State<'_, Videos>,
    handle: String,
    offset: u64,
) -> Result<tauri::ipc::Response, ()> {
    let mut file = fs::File::open(source(&videos, &handle)?)
        .await
        .map_err(|_| ())?;
    file.seek(std::io::SeekFrom::Start(offset))
        .await
        .map_err(|_| ())?;
    let mut bytes = Vec::new();
    file.take(1024 * 1024)
        .read_to_end(&mut bytes)
        .await
        .map_err(|_| ())?;
    Ok(tauri::ipc::Response::new(bytes))
}
#[tauri::command]
pub async fn video_save(
    app: tauri::AppHandle,
    videos: State<'_, Videos>,
    handle: String,
) -> Result<String, ()> {
    let mut input = fs::File::open(source(&videos, &handle)?)
        .await
        .map_err(|_| ())?;
    save_mp4(app, &handle[..8], &mut input).await
}

#[tauri::command]
pub async fn video_save_history(
    app: tauri::AppHandle,
    request: tauri::ipc::Request<'_>,
) -> Result<String, ()> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err(());
    };
    if bytes.len() > 150 * 1024 * 1024 || bytes.get(4..8) != Some(b"ftyp") {
        return Err(());
    }
    save_mp4(app, "recent", bytes.as_slice()).await
}

async fn save_mp4(
    app: tauri::AppHandle,
    label: &str,
    mut input: impl tokio::io::AsyncRead + Unpin,
) -> Result<String, ()> {
    let dir = app.path().download_dir().map_err(|_| ())?;
    for i in 1..1000 {
        let name = format!("Vesta-{label}-{i}.mp4");
        match fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(dir.join(&name))
            .await
        {
            Ok(mut file) => {
                tokio::io::copy(&mut input, &mut file)
                    .await
                    .map_err(|_| ())?;
                file.sync_all().await.map_err(|_| ())?;
                return Ok(name);
            }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(_) => return Err(()),
        }
    }
    Err(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn links_are_scoped() {
        for url in [
            "https://example.com",
            "http://api.venice.ai",
            "https://api.venice.ai:1234/",
        ] {
            assert!(link_url(&json!({"download_url":url})).is_err());
        }
        assert!(link_url(&json!({"download_url":"https://api.venice.ai/sample"})).is_ok());
    }
    #[test]
    fn chat_stop_is_independent() {
        let account = Account::default();
        let video = account.video_reset.subscribe();
        account.abort();
        assert!(!video.has_changed().unwrap());
    }
}
