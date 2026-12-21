use reqwest::{redirect::Policy, Client};
use serde_json::Value;
use std::time::Duration;

const ENDPOINT: &str = "https://vesta.theblockchaingods.com/api/e";
const MAX_EVENTS: usize = 25;
const MAX_BYTES: usize = 16384;

// The page already filters events through analytics/schema.js and the counter
// checks them again. This only refuses anything that could carry free text.
fn token(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 64
        && value.bytes().all(|b| b.is_ascii_alphanumeric() || b"._:/-".contains(&b))
}

fn valid(batch: &Value) -> bool {
    let Some(root) = batch.as_object() else { return false };
    if root.len() != 3 || root.get("app").and_then(Value::as_str) != Some("desktop") {
        return false;
    }
    if !root.get("v").and_then(Value::as_str).is_some_and(token) {
        return false;
    }
    let Some(events) = root.get("events").and_then(Value::as_array) else { return false };
    if events.is_empty() || events.len() > MAX_EVENTS {
        return false;
    }
    events.iter().all(|event| {
        let Some(event) = event.as_object() else { return false };
        if !event.keys().all(|key| key == "e" || key == "p") || !event.get("e").and_then(Value::as_str).is_some_and(token) {
            return false;
        }
        match event.get("p") {
            None => true,
            Some(Value::Object(props)) => props.iter().all(|(key, value)| {
                token(key)
                    && match value {
                        Value::String(text) => token(text),
                        Value::Bool(_) => true,
                        Value::Number(number) => number.as_u64().is_some_and(|n| n < 1000),
                        _ => false,
                    }
            }),
            Some(_) => false,
        }
    })
}

#[tauri::command]
pub async fn track(batch: Value) {
    if !valid(&batch) {
        return;
    }
    let Ok(body) = serde_json::to_vec(&batch) else { return };
    if body.len() > MAX_BYTES {
        return;
    }
    let Ok(client) = Client::builder().redirect(Policy::none()).timeout(Duration::from_secs(5)).build() else { return };
    let _ = client.post(ENDPOINT).header("Content-Type", "application/json").body(body).send().await;
}
