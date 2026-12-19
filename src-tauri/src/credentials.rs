use keyring::{Entry, Error};
use std::sync::Mutex;
use tauri::State;
use tokio::sync::watch;
use zeroize::Zeroizing;

#[derive(Default)]
struct Stored {
    value: Option<Zeroizing<String>>,
    remembered: bool,
    loaded: bool,
}

pub struct Account {
    stored: Mutex<Stored>,
    pub video_reset: watch::Sender<u64>,
    pub cancel: watch::Sender<u64>,
}

impl Default for Account {
    fn default() -> Self {
        Self { stored: Mutex::default(), video_reset: watch::channel(0).0, cancel: watch::channel(0).0 }
    }
}

fn entry() -> Result<Entry, ()> {
    // Keep access to credentials remembered before the bundle identifier changed.
    Entry::new("com.theblockchaingods.venicechat", "venice").map_err(|_| ())
}

fn remove() -> Result<(), ()> {
    match entry()?.delete_credential() {
        Ok(()) | Err(Error::NoEntry) => Ok(()),
        Err(_) => Err(()),
    }
}

impl Account {
    pub fn token(&self) -> Result<Zeroizing<String>, u16> {
        self.stored.lock().map_err(|_| 500u16)?.value.clone().ok_or(401)
    }

    pub fn abort(&self) {
        self.cancel.send_modify(|v| *v = v.wrapping_add(1));
    }
}

#[tauri::command]
pub fn status(state: State<Account>) -> Result<(bool, bool), ()> {
    let mut stored = state.stored.lock().map_err(|_| ())?;
    if !stored.loaded {
        match entry()?.get_password() {
            Ok(value) => {
                stored.value = Some(Zeroizing::new(value));
                stored.remembered = true;
            }
            Err(Error::NoEntry) => (),
            Err(_) => return Err(()),
        }
        stored.loaded = true;
    }
    Ok((stored.value.is_some(), stored.remembered))
}

#[tauri::command]
pub fn save(state: State<Account>, value: String, remember: bool) -> Result<(), ()> {
    let mut stored = state.stored.lock().map_err(|_| ())?;
    let next = if value.is_empty() {
        stored.value.clone().ok_or(())?
    } else {
        Zeroizing::new(value)
    };
    if remember {
        entry()?.set_password(&next).map_err(|_| ())?;
    } else {
        remove()?;
    }
    state.abort();
    state.video_reset.send_modify(|v| *v = v.wrapping_add(1));
    *stored = Stored { value: Some(next), remembered: remember, loaded: true };
    Ok(())
}

#[tauri::command]
pub fn forget(state: State<Account>) -> Result<(), ()> {
    let mut stored = state.stored.lock().map_err(|_| ())?;
    state.abort();
    state.video_reset.send_modify(|v| *v = v.wrapping_add(1));
    *stored = Stored { loaded: true, ..Default::default() };
    remove()
}
