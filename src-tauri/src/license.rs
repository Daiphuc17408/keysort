use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;

/// Live Gumroad product ID for KeySort Pro.
pub const GUMROAD_PRODUCT_ID: &str = "R4vA7qx_VM5y6OVsXb0gBA==";
const DEFAULT_VERIFY_URL: &str = "https://keysort-security-relay.daiphuc-keysort.workers.dev/verify";
const MAX_ACTIVATIONS: u64 = 3;
const MAX_LOG_ENTRIES: usize = 30;
pub const TRIAL_DAYS: i64 = 7;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SecurityEvent {
    pub timestamp: DateTime<Utc>,
    pub kind: String,
    pub message: String,
    pub device_name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SecurityConfig {
    pub owner_email: Option<String>,
    pub relay_api_url: Option<String>,
    pub alert_on_new_device: bool,
    pub security_log: Vec<SecurityEvent>,
}

impl Default for SecurityConfig {
    fn default() -> Self {
        Self {
            owner_email: None,
            relay_api_url: None,
            alert_on_new_device: true,
            security_log: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LicenseState {
    pub is_pro: bool,
    pub masked_key: Option<String>,
    pub email: Option<String>,
    pub device_id: String,
    pub device_name: String,
    pub uses_count: Option<u64>,
    pub last_location: Option<String>,
    pub last_ip: Option<String>,
    pub activated_at: Option<DateTime<Utc>>,
    pub last_verified_at: Option<DateTime<Utc>>,
    pub suspicious_alert: Option<String>,
    pub max_slots: u8,
    #[serde(default)]
    pub trial_active: bool,
    #[serde(default)]
    pub trial_days_left: u8,
    #[serde(default)]
    pub trial_expired: bool,
    #[serde(default)]
    pub trial_ends_at: Option<DateTime<Utc>>,
}

impl LicenseState {
    pub fn is_unlocked(&self) -> bool {
        self.is_pro || self.trial_active
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct TrialState {
    first_run_at: DateTime<Utc>,
    last_seen_at: DateTime<Utc>,
}

pub fn sync_trial_state(state: &mut LicenseState, trial_path: &Path) {
    let now = Utc::now();
    let mut trial = fs::read_to_string(trial_path)
        .ok()
        .and_then(|raw| serde_json::from_str::<TrialState>(&raw).ok())
        .unwrap_or(TrialState {
            first_run_at: now,
            last_seen_at: now,
        });

    let clock_tampered = now < trial.last_seen_at - chrono::Duration::hours(1);
    if now > trial.last_seen_at {
        trial.last_seen_at = now;
    }

    if let Some(parent) = trial_path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    if let Ok(json) = serde_json::to_string_pretty(&trial) {
        let _ = fs::write(trial_path, json);
    }

    let ends_at = trial.first_run_at + chrono::Duration::days(TRIAL_DAYS);
    if state.is_pro {
        state.trial_active = false;
        state.trial_expired = false;
        state.trial_days_left = 0;
        state.trial_ends_at = None;
        state.max_slots = 9;
        return;
    }

    state.trial_ends_at = Some(ends_at);
    if clock_tampered {
        state.trial_active = false;
        state.trial_expired = true;
        state.trial_days_left = 0;
        state.max_slots = 0;
        return;
    }

    let remaining_secs = (ends_at - now).num_seconds().max(0);
    if remaining_secs > 0 {
        state.trial_active = true;
        state.trial_expired = false;
        state.trial_days_left = ((remaining_secs + 86_399) / 86_400) as u8;
        state.max_slots = 9;
    } else {
        state.trial_active = false;
        state.trial_expired = true;
        state.trial_days_left = 0;
        state.max_slots = 0;
    }
}

impl Default for LicenseState {
    fn default() -> Self {
        let (device_id, device_name) = current_device_info();
        Self {
            is_pro: false,
            masked_key: None,
            email: None,
            device_id,
            device_name,
            uses_count: None,
            last_location: None,
            last_ip: None,
            activated_at: None,
            last_verified_at: None,
            suspicious_alert: None,
            max_slots: 9,
            trial_active: true,
            trial_days_left: TRIAL_DAYS as u8,
            trial_expired: false,
            trial_ends_at: None,
        }
    }
}

#[derive(Debug, Deserialize)]
struct GumroadResponse {
    success: bool,
    uses: Option<u64>,
    purchase: Option<GumroadPurchase>,
    message: Option<String>,
    last_location: Option<String>,
    last_ip: Option<String>,
    suspicious_alert: Option<String>,
    revoked: Option<bool>,
}

#[derive(Debug, Deserialize)]
struct GumroadPurchase {
    email: Option<String>,
    refunded: Option<bool>,
    disputed: Option<bool>,
    chargebacked: Option<bool>,
}

pub fn current_device_info() -> (String, String) {
    let host = std::env::var("HOSTNAME")
        .or_else(|_| std::env::var("COMPUTERNAME"))
        .ok()
        .filter(|s| !s.trim().is_empty())
        .or_else(|| {
            std::process::Command::new("hostname")
                .output()
                .ok()
                .and_then(|o| String::from_utf8(o.stdout).ok())
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
        })
        .unwrap_or_else(|| "unknown-device".to_string());

    let os = std::env::consts::OS;
    let arch = std::env::consts::ARCH;
    let raw = format!("{host}|{os}|{arch}");
    let mut hash: u64 = 0xcbf29ce484222325;
    for b in raw.bytes() {
        hash ^= b as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    let device_id = format!("ks-{:012x}", hash & 0xffff_ffff_ffff);
    let device_name = format!("{host} ({os}/{arch})");
    (device_id, device_name)
}

fn mask_key(key: &str) -> String {
    let trimmed = key.trim();
    if trimmed.len() <= 8 {
        return "****".to_string();
    }
    let prefix = &trimmed[..4];
    let suffix = &trimmed[trimmed.len() - 4..];
    format!("{prefix}-****-{suffix}")
}

pub fn load_license(path: &Path) -> LicenseState {
    let mut state = fs::read_to_string(path)
        .ok()
        .and_then(|raw| serde_json::from_str::<LicenseState>(&raw).ok())
        .unwrap_or_default();
    let (device_id, device_name) = current_device_info();
    if state.device_id.is_empty() {
        state.device_id = device_id;
    }
    if state.device_name.is_empty() {
        state.device_name = device_name;
    }
    state
}

pub fn save_license(path: &Path, state: &LicenseState) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Failed to create license dir: {e}"))?;
    }
    let json = serde_json::to_string_pretty(state)
        .map_err(|e| format!("Failed to serialize license state: {e}"))?;
    fs::write(path, json).map_err(|e| format!("Failed to write license file: {e}"))
}

pub fn load_security_config(path: &Path) -> SecurityConfig {
    fs::read_to_string(path)
        .ok()
        .and_then(|raw| serde_json::from_str::<SecurityConfig>(&raw).ok())
        .unwrap_or_default()
}

pub fn save_security_config(path: &Path, config: &SecurityConfig) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Failed to create security dir: {e}"))?;
    }
    let json = serde_json::to_string_pretty(config)
        .map_err(|e| format!("Failed to serialize security config: {e}"))?;
    fs::write(path, json).map_err(|e| format!("Failed to write security config: {e}"))
}

pub fn push_security_event(path: &Path, kind: &str, message: &str) -> Result<SecurityConfig, String> {
    let mut cfg = load_security_config(path);
    let (_, device_name) = current_device_info();
    cfg.security_log.insert(
        0,
        SecurityEvent {
            timestamp: Utc::now(),
            kind: kind.to_string(),
            message: message.to_string(),
            device_name,
        },
    );
    if cfg.security_log.len() > MAX_LOG_ENTRIES {
        cfg.security_log.truncate(MAX_LOG_ENTRIES);
    }
    save_security_config(path, &cfg)?;
    Ok(cfg)
}

fn verify_endpoint(config: &SecurityConfig) -> Result<String, String> {
    if let Some(custom) = config.relay_api_url.as_deref() {
        let trimmed = custom.trim();
        if !trimmed.is_empty() {
            if !trimmed.starts_with("https://") {
                return Err("Relay API URL must start with https://".to_string());
            }
            return Ok(trimmed.to_string());
        }
    }
    Ok(DEFAULT_VERIFY_URL.to_string())
}

pub fn activate_license_key(
    license_path: &Path,
    security_path: &Path,
    key: &str,
) -> Result<LicenseState, String> {
    let trimmed = key.trim();
    if trimmed.len() < 8 {
        return Err("Invalid license key format.".to_string());
    }

    let (device_id, device_name) = current_device_info();
    let prev = load_license(license_path);
    let mut sec = load_security_config(security_path);

    // Local dev key works ONLY in debug builds (`npm run tauri dev`).
    #[cfg(debug_assertions)]
    if trimmed.to_ascii_uppercase().starts_with("KEYSORT-DEV-") {
        let state = LicenseState {
            is_pro: true,
            masked_key: Some(mask_key(trimmed)),
            email: sec.owner_email.clone(),
            device_id,
            device_name,
            uses_count: Some(1),
            last_location: Some("Local Dev".to_string()),
            last_ip: Some("127.0.0.1".to_string()),
            activated_at: Some(Utc::now()),
            last_verified_at: Some(Utc::now()),
            suspicious_alert: None,
            max_slots: 9,
            trial_active: false,
            trial_days_left: 0,
            trial_expired: false,
            trial_ends_at: None,
        };
        save_license(license_path, &state)?;
        let _ = push_security_event(security_path, "activated", "Activated dev license locally.");
        return Ok(state);
    }

    let endpoint = verify_endpoint(&sec)?;
    let client = reqwest::blocking::Client::new();
    let resp: GumroadResponse = client
        .post(&endpoint)
        .form(&[
            ("product_id", GUMROAD_PRODUCT_ID),
            ("license_key", trimmed),
            ("increment_uses_count", "true"),
            ("device_id", &device_id),
            ("device_name", &device_name),
        ])
        .send()
        .map_err(|e| format!("Network error verifying license: {e}"))?
        .json()
        .map_err(|e| format!("Invalid license server response: {e}"))?;

    if resp.revoked.unwrap_or(false) {
        let _ = push_security_event(
            security_path,
            "blocked",
            "Blocked login attempt: this license or device was revoked.",
        );
        return Err("This license or device has been disabled by the owner.".to_string());
    }

    if !resp.success {
        let msg = resp
            .message
            .unwrap_or_else(|| "License key is invalid.".to_string());
        let _ = push_security_event(security_path, "failed", &msg);
        return Err(msg);
    }

    let mut purchase_email = None;
    if let Some(p) = resp.purchase {
        purchase_email = p.email.clone();
        if p.refunded.unwrap_or(false)
            || p.disputed.unwrap_or(false)
            || p.chargebacked.unwrap_or(false)
        {
            let _ = push_security_event(
                security_path,
                "revoked",
                "License rejected due to refund/dispute/chargeback.",
            );
            return Err("This license key has been refunded or revoked.".to_string());
        }
    }

    let uses = resp.uses.unwrap_or(1);
    if uses > MAX_ACTIVATIONS {
        let msg = format!("Activation limit reached ({MAX_ACTIVATIONS} devices).");
        let _ = push_security_event(security_path, "limit", &msg);
        return Err(msg);
    }

    let resp_loc = resp.last_location.clone();
    let resp_ip = resp.last_ip.clone();
    let mut alert: Option<String> = resp.suspicious_alert;
    if alert.is_none() && sec.alert_on_new_device {
        if let (Some(old_loc), Some(new_loc)) = (prev.last_location.as_deref(), resp_loc.as_deref()) {
            if !old_loc.is_empty() && !new_loc.is_empty() && old_loc != new_loc {
                alert = Some(format!("Login location changed from {old_loc} to {new_loc}."));
            }
        }
        if alert.is_none() {
            if let (Some(old_ip), Some(new_ip)) = (prev.last_ip.as_deref(), resp_ip.as_deref()) {
                if !old_ip.is_empty() && !new_ip.is_empty() && old_ip != new_ip {
                    alert = Some(format!("Login IP address changed from {old_ip} to {new_ip}."));
                }
            }
        }
    }
    if sec.alert_on_new_device {
        if let (Some(expected), Some(actual)) = (
            sec.owner_email.as_deref().map(|s| s.trim().to_ascii_lowercase()),
            purchase_email.as_deref().map(|s| s.trim().to_ascii_lowercase()),
        ) {
            if !expected.is_empty() && !actual.is_empty() && expected != actual {
                alert = Some(format!(
                    "License email ({actual}) differs from saved owner email ({expected})."
                ));
            }
        }
        if alert.is_none() {
            if let Some(prev_uses) = prev.uses_count {
                if uses > prev_uses + 1 {
                    alert = Some(format!(
                        "Device activation count jumped from {prev_uses} to {uses}."
                    ));
                }
            }
        }
    }

    if sec.owner_email.is_none() {
        if let Some(ref email) = purchase_email {
            sec.owner_email = Some(email.clone());
            let _ = save_security_config(security_path, &sec);
        }
    }

    let state = LicenseState {
        is_pro: true,
        masked_key: Some(mask_key(trimmed)),
        email: purchase_email.or_else(|| sec.owner_email.clone()),
        device_id,
        device_name,
        uses_count: Some(uses),
        last_location: resp_loc.or(prev.last_location),
        last_ip: resp_ip.or(prev.last_ip),
        activated_at: Some(Utc::now()),
        last_verified_at: Some(Utc::now()),
        suspicious_alert: alert.clone(),
        max_slots: 9,
        trial_active: false,
        trial_days_left: 0,
        trial_expired: false,
        trial_ends_at: None,
    };
    save_license(license_path, &state)?;
    if let Some(msg) = alert {
        let _ = push_security_event(security_path, "alert", &msg);
    } else {
        let _ = push_security_event(
            security_path,
            "activated",
            &format!("Activated Pro license ({uses}/{MAX_ACTIVATIONS} devices)."),
        );
    }
    Ok(state)
}

pub fn reverify_license_key(
    license_path: &Path,
    security_path: &Path,
    key: &str,
) -> Result<LicenseState, String> {
    let trimmed = key.trim();
    if trimmed.len() < 8 {
        return Err("Enter your full license key to re-verify.".to_string());
    }
    let (device_id, device_name) = current_device_info();
    let prev = load_license(license_path);
    let sec = load_security_config(security_path);
    let endpoint = verify_endpoint(&sec)?;

    let client = reqwest::blocking::Client::new();
    let resp: GumroadResponse = client
        .post(&endpoint)
        .form(&[
            ("product_id", GUMROAD_PRODUCT_ID),
            ("license_key", trimmed),
            ("increment_uses_count", "false"),
            ("device_id", &device_id),
            ("device_name", &device_name),
        ])
        .send()
        .map_err(|e| format!("Network error verifying license: {e}"))?
        .json()
        .map_err(|e| format!("Invalid license server response: {e}"))?;

    if resp.revoked.unwrap_or(false) || !resp.success {
        let deactivated = deactivate_license(license_path)?;
        let _ = push_security_event(
            security_path,
            "revoked",
            "Re-verify detected revoked/invalid key. Local session disabled.",
        );
        return Ok(deactivated);
    }

    let uses = resp.uses.unwrap_or(prev.uses_count.unwrap_or(1));
    let resp_loc = resp.last_location.clone();
    let resp_ip = resp.last_ip.clone();
    let mut alert = resp.suspicious_alert;
    if alert.is_none() && sec.alert_on_new_device {
        if let (Some(old_loc), Some(new_loc)) = (prev.last_location.as_deref(), resp_loc.as_deref()) {
            if !old_loc.is_empty() && !new_loc.is_empty() && old_loc != new_loc {
                alert = Some(format!("Login location changed from {old_loc} to {new_loc}."));
            }
        }
        if alert.is_none() {
            if let (Some(old_ip), Some(new_ip)) = (prev.last_ip.as_deref(), resp_ip.as_deref()) {
                if !old_ip.is_empty() && !new_ip.is_empty() && old_ip != new_ip {
                    alert = Some(format!("Login IP address changed from {old_ip} to {new_ip}."));
                }
            }
        }
    }
    if alert.is_none() && sec.alert_on_new_device {
        if let Some(prev_uses) = prev.uses_count {
            if uses > prev_uses {
                alert = Some(format!(
                    "New device activation detected ({prev_uses} → {uses} of {MAX_ACTIVATIONS}). Confirm if this is you."
                ));
            }
        }
    }

    let state = LicenseState {
        is_pro: true,
        masked_key: Some(mask_key(trimmed)),
        email: resp
            .purchase
            .and_then(|p| p.email)
            .or(prev.email)
            .or(sec.owner_email),
        device_id,
        device_name,
        uses_count: Some(uses),
        last_location: resp_loc.or(prev.last_location),
        last_ip: resp_ip.or(prev.last_ip),
        activated_at: prev.activated_at.or_else(|| Some(Utc::now())),
        last_verified_at: Some(Utc::now()),
        suspicious_alert: alert.clone(),
        max_slots: 9,
        trial_active: false,
        trial_days_left: 0,
        trial_expired: false,
        trial_ends_at: None,
    };
    save_license(license_path, &state)?;
    if let Some(msg) = alert {
        let _ = push_security_event(security_path, "alert", &msg);
    } else {
        let _ = push_security_event(
            security_path,
            "verified",
            &format!("License verified ({uses}/{MAX_ACTIVATIONS} devices)."),
        );
    }
    Ok(state)
}

pub fn deactivate_license(path: &Path) -> Result<LicenseState, String> {
    let state = LicenseState::default();
    save_license(path, &state)?;
    Ok(state)
}
