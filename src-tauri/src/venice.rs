use crate::credentials::Account;
use reqwest::{redirect::Policy, Client, Response};
use serde_json::Value;
use tauri::{ipc::Channel, State};

const BASE: &str = "https://api.venice.ai/api/v1";

async fn request(account: &Account, path: &str, body: Option<Value>) -> Result<Response, u16> {
    let client = Client::builder().redirect(Policy::none()).build().map_err(|_| 503u16)?;
    let url = format!("{BASE}/{path}");
    let req = match body {
        Some(payload) => client.post(url).json(&payload),
        None => client.get(url),
    };
    let response = req.bearer_auth(account.token()?.as_str()).send().await.map_err(|_| 503u16)?;
    if !response.status().is_success() {
        return Err(response.status().as_u16());
    }
    Ok(response)
}

async fn read(account: &Account, path: &str) -> Result<Value, u16> {
    let mut cancel = account.cancel.subscribe();
    tokio::select! {
        _ = cancel.changed() => Err(499),
        result = async {
            request(account, path, None).await?.json().await.map_err(|_| 502u16)
        } => result,
    }
}

#[tauri::command]
pub async fn models(state: State<'_, Account>) -> Result<Value, u16> {
    read(&state, "models").await
}

#[tauri::command]
pub async fn balance(state: State<'_, Account>) -> Result<Value, u16> {
    read(&state, "api_keys/rate_limits").await
}

#[tauri::command]
pub async fn chat(state: State<'_, Account>, payload: Value, output: Channel<Vec<u8>>) -> Result<(), u16> {
    let mut cancel = state.cancel.subscribe();
    tokio::select! {
        _ = cancel.changed() => Err(499),
        result = async {
            let mut response = request(&state, "chat/completions", Some(payload)).await?;
            while let Some(chunk) = response.chunk().await.map_err(|_| 502u16)? {
                output.send(chunk.to_vec()).map_err(|_| 499u16)?;
            }
            output.send(Vec::new()).map_err(|_| 499u16)
        } => result,
    }
}

#[tauri::command]
pub fn stop(state: State<Account>) {
    state.abort();
}
