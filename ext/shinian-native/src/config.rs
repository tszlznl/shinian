use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

fn default_editor_font() -> String {
    "wenkai".to_string()
}
fn default_editor_font_size() -> String {
    "md".to_string()
}
fn default_editor_line_height() -> String {
    "normal".to_string()
}
fn default_editor_paragraph_spacing() -> String {
    "normal".to_string()
}
fn default_editor_first_line_indent() -> bool {
    false
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AppConfig {
    pub data_dir: String,
    pub appearance: String,
    pub light_palette: String,
    pub dark_palette: String,
    pub global_shortcut: String,
    pub close_to_tray: bool,
    pub float_pin_default: bool,
    #[serde(default = "default_editor_font")]
    pub editor_font: String,
    #[serde(default = "default_editor_font_size")]
    pub editor_font_size: String,
    #[serde(default = "default_editor_line_height")]
    pub editor_line_height: String,
    #[serde(default = "default_editor_paragraph_spacing")]
    pub editor_paragraph_spacing: String,
    #[serde(default = "default_editor_first_line_indent")]
    pub editor_first_line_indent: bool,
}

impl AppConfig {
    pub fn default_data_dir() -> PathBuf {
        if let Ok(xdg) = std::env::var("XDG_DATA_HOME") {
            if !xdg.trim().is_empty() {
                return PathBuf::from(xdg).join("shinian");
            }
        }
        let home = std::env::var("HOME").unwrap_or_else(|_| ".".to_string());
        PathBuf::from(home).join(".local/share/shinian")
    }

    pub fn config_file_path() -> PathBuf {
        if let Ok(xdg) = std::env::var("XDG_CONFIG_HOME") {
            if !xdg.trim().is_empty() {
                return PathBuf::from(xdg).join("shinian/config.json");
            }
        }
        let home = std::env::var("HOME").unwrap_or_else(|_| ".".to_string());
        PathBuf::from(home).join(".config/shinian/config.json")
    }

    pub fn default_config() -> Self {
        Self {
            data_dir: Self::default_data_dir().to_string_lossy().to_string(),
            appearance: "system".to_string(),
            light_palette: "print-light".to_string(),
            dark_palette: "milky-dark".to_string(),
            global_shortcut: "Alt+Shift+X".to_string(),
            close_to_tray: true,
            float_pin_default: false,
            editor_font: default_editor_font(),
            editor_font_size: default_editor_font_size(),
            editor_line_height: default_editor_line_height(),
            editor_paragraph_spacing: default_editor_paragraph_spacing(),
            editor_first_line_indent: default_editor_first_line_indent(),
        }
    }

    pub fn load_from(path: &Path) -> Self {
        match fs::read_to_string(path) {
            Ok(raw) => serde_json::from_str(&raw).unwrap_or_else(|_| Self::default_config()),
            Err(_) => Self::default_config(),
        }
    }

    pub fn save_to(&self, path: &Path) -> Result<(), String> {
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).map_err(|e| format!("create config dir failed: {e}"))?;
        }
        let raw = serde_json::to_string_pretty(self)
            .map_err(|e| format!("serialize config failed: {e}"))?;
        fs::write(path, raw).map_err(|e| format!("write config failed: {e}"))
    }
}

pub fn copy_dir_recursive(src: &Path, dst: &Path) -> Result<(), String> {
    if !src.exists() {
        return Ok(());
    }
    fs::create_dir_all(dst).map_err(|e| format!("create dir {} failed: {e}", dst.display()))?;
    for entry in fs::read_dir(src).map_err(|e| format!("read dir {} failed: {e}", src.display()))? {
        let entry = entry.map_err(|e| e.to_string())?;
        let ty = entry.file_type().map_err(|e| e.to_string())?;
        let target = dst.join(entry.file_name());
        if ty.is_dir() {
            copy_dir_recursive(&entry.path(), &target)?;
        } else if ty.is_file() {
            fs::copy(entry.path(), &target).map_err(|e| format!("copy failed: {e}"))?;
        }
    }
    Ok(())
}
