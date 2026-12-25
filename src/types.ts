export type MediaKind = "image" | "video";

export interface MediaItem {
  path: string;
  file_name: string;
  extension: string;
  kind: MediaKind;
  size_bytes: number;
  modified_at: string | null;
}

export interface DuplicateGroup {
  hash_hex: string;
  size_bytes: number;
  files: MediaItem[];
}

export interface MoveRecord {
  id: string;
  slot: number | null;
  from: string;
  to: string;
  timestamp: string;
}

export type AutoSortMode = "year_month" | "media_type";

export interface PlanMove {
  from: string;
  to: string;
  bucket: string;
}

export interface SecurityEvent {
  timestamp: string;
  kind: string;
  message: string;
  device_name: string;
}

export interface SecurityConfig {
  owner_email: string | null;
  relay_api_url: string | null;
  alert_on_new_device: boolean;
  security_log: SecurityEvent[];
}

export interface LicenseState {
  is_pro: boolean;
  masked_key: string | null;
  email: string | null;
  device_id: string;
  device_name: string;
  uses_count: number | null;
  last_location: string | null;
  last_ip: string | null;
  activated_at: string | null;
  last_verified_at: string | null;
  suspicious_alert: string | null;
  max_slots: number;
  trial_active: boolean;
  trial_days_left: number;
  trial_expired: boolean;
  trial_ends_at: string | null;
}

export interface SlotConfig {
  slot: number;
  label: string;
  targetDir: string | null;
}
