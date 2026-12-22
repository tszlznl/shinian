//! Direct KDE KGlobalAccel D-Bus global shortcut backend for Linux Wayland.
//!
//! Why: On KDE Plasma 6 Wayland, `xdg-desktop-portal-kde`'s `GlobalShortcuts.BindShortcuts`
//! rejects or stalls when a host passes an empty `parent_window`. Registering directly with
//! `org.kde.kglobalaccel` (the same mechanism used by KDE apps, Alma, and Hex) binds the
//! shortcut immediately with zero stalled dialogs, supports live rebinding, and shows up
//! cleanly under "拾念" in KDE System Settings.

use std::io::{BufRead, BufReader};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use tokio::sync::Notify;

const COMPONENT_ID: &str = "shinian";
const ACTION_ID: &str = "toggle-float";
const COMPONENT_NAME: &str = "拾念";
const ACTION_NAME: &str = "呼出悬浮速记窗";

const QT_SHIFT: i32 = 0x0200_0000;
const QT_CTRL: i32 = 0x0400_0000;
const QT_ALT: i32 = 0x0800_0000;
const QT_META: i32 = 0x1000_0000;

/// Converts a human shortcut string (e.g. `"Alt+Shift+X"`, `"Ctrl+Shift+Space"`)
/// into a Qt `QKeyCombination` integer expected by `org.kde.KGlobalAccel.setShortcut`.
pub fn parse_qt_shortcut(spec: &str) -> Option<i32> {
    let mut mods: i32 = 0;
    let mut key: Option<i32> = None;

    for raw in spec.split('+') {
        let part = raw.trim();
        if part.is_empty() {
            continue;
        }
        let lower = part.to_ascii_lowercase();
        match lower.as_str() {
            "shift" => mods |= QT_SHIFT,
            "ctrl" | "control" | "mod" => mods |= QT_CTRL,
            "alt" | "option" => mods |= QT_ALT,
            "meta" | "super" | "cmd" | "command" | "win" => mods |= QT_META,
            "space" => key = Some(0x20),
            "tab" => key = Some(0x0100_0001),
            "return" | "enter" => key = Some(0x0100_0004),
            "esc" | "escape" => key = Some(0x0100_0000),
            "backspace" => key = Some(0x0100_0003),
            "delete" | "del" => key = Some(0x0100_0007),
            "up" => key = Some(0x0100_0013),
            "down" => key = Some(0x0100_0015),
            "left" => key = Some(0x0100_0012),
            "right" => key = Some(0x0100_0014),
            _ => {
                if let Some(num_str) = lower.strip_prefix('f') {
                    if let Ok(n) = num_str.parse::<i32>() {
                        if (1..=12).contains(&n) {
                            key = Some(0x0100_0030 + (n - 1));
                            continue;
                        }
                    }
                }
                let mut chars = part.chars();
                if let (Some(ch), None) = (chars.next(), chars.next()) {
                    let upper = ch.to_ascii_uppercase();
                    if upper.is_ascii_alphanumeric() || matches!(upper, '-' | '=' | '[' | ']' | '\\' | ';' | '\'' | ',' | '.' | '/' | '`') {
                        key = Some(upper as i32);
                        continue;
                    }
                }
                return None;
            }
        }
    }

    let k = key?;
    Some(mods | k)
}

fn action_tuple_arg() -> String {
    format!("['{COMPONENT_ID}', '{ACTION_ID}', '{COMPONENT_NAME}', '{ACTION_NAME}']")
}

pub struct KdeShortcutManager {
    monitor: Option<Child>,
    notify: Arc<Notify>,
    shutdown: Arc<AtomicBool>,
    registered: bool,
}

impl KdeShortcutManager {
    pub fn new() -> Self {
        Self {
            monitor: None,
            notify: Arc::new(Notify::new()),
            shutdown: Arc::new(AtomicBool::new(false)),
            registered: false,
        }
    }

    pub fn notifier(&self) -> (Arc<Notify>, Arc<AtomicBool>) {
        (self.notify.clone(), self.shutdown.clone())
    }

    /// Attempts to register or rebind the shortcut directly via `org.kde.kglobalaccel`.
    /// Returns `Ok(true)` if KGlobalAccel accepted the binding, `Ok(false)` if not on KDE / unavailable.
    pub fn register(&mut self, shortcut: &str) -> Result<bool, String> {
        #[cfg(not(target_os = "linux"))]
        {
            let _ = shortcut;
            return Ok(false);
        }

        #[cfg(target_os = "linux")]
        {
            let Some(qt_key) = parse_qt_shortcut(shortcut) else {
                return Err(format!("无法解析快捷键格式: {shortcut}"));
            };

            let action = action_tuple_arg();

            // 1. Register action with org.kde.kglobalaccel (fails cleanly on non-KDE desktops)
            let reg_out = match Command::new("gdbus")
                .args([
                    "call",
                    "--session",
                    "--dest",
                    "org.kde.kglobalaccel",
                    "--object-path",
                    "/kglobalaccel",
                    "--method",
                    "org.kde.KGlobalAccel.doRegister",
                    &action,
                ])
                .output()
            {
                Ok(out) => out,
                Err(_) => return Ok(false),
            };
            if !reg_out.status.success() {
                return Ok(false);
            }

            // 2. Bind (or force-rebind) with SetPresent (2) | NoAutoloading (4) = 6
            //    Without SetPresent (2), KDE marks the component isActive=false and KWin ignores presses!
            let set_out = Command::new("gdbus")
                .args([
                    "call",
                    "--session",
                    "--dest",
                    "org.kde.kglobalaccel",
                    "--object-path",
                    "/kglobalaccel",
                    "--method",
                    "org.kde.KGlobalAccel.setShortcut",
                    &action,
                    &format!("[{qt_key}]"),
                    "uint32 6",
                ])
                .output()
                .map_err(|e| format!("gdbus setShortcut failed: {e}"))?;

            if !set_out.status.success() {
                return Ok(false);
            }

            let stdout = String::from_utf8_lossy(&set_out.stdout);
            if !stdout.contains(&qt_key.to_string()) {
                return Ok(false);
            }

            self.registered = true;

            // 3. Ensure exactly one `gdbus monitor` listener is watching `/component/shinian`
            if self.monitor.is_none() {
                let mut child = Command::new("gdbus")
                    .args([
                        "monitor",
                        "--session",
                        "--dest",
                        "org.kde.kglobalaccel",
                        "--object-path",
                        &format!("/component/{COMPONENT_ID}"),
                    ])
                    .stdout(Stdio::piped())
                    .stderr(Stdio::null())
                    .spawn()
                    .map_err(|e| format!("spawn gdbus monitor failed: {e}"))?;

                if let Some(out) = child.stdout.take() {
                    let notify = self.notify.clone();
                    let shutdown = self.shutdown.clone();
                    std::thread::spawn(move || {
                        let reader = BufReader::new(out);
                        for line in reader.lines().map_while(Result::ok) {
                            if shutdown.load(Ordering::Relaxed) {
                                break;
                            }
                            if line.contains("globalShortcutPressed") && line.contains(ACTION_ID) {
                                notify.notify_one();
                            }
                        }
                    });
                }
                self.monitor = Some(child);
            }

            Ok(true)
        }
    }

    pub fn stop(&mut self) {
        self.shutdown.store(true, Ordering::Relaxed);
        self.notify.notify_waiters();
        if let Some(mut child) = self.monitor.take() {
            let _ = child.kill();
            let _ = child.wait();
        }
        #[cfg(target_os = "linux")]
        if self.registered {
            self.registered = false;
            let action = action_tuple_arg();
            let _ = Command::new("gdbus")
                .args([
                    "call",
                    "--session",
                    "--dest",
                    "org.kde.kglobalaccel",
                    "--object-path",
                    "/kglobalaccel",
                    "--method",
                    "org.kde.KGlobalAccel.unRegister",
                    &action,
                ])
                .output();
        }
    }
}

impl Drop for KdeShortcutManager {
    fn drop(&mut self) {
        self.stop();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_qt_shortcut_codes_accurately() {
        // Alt (0x08000000) | Shift (0x02000000) | 'X' (0x58) = 167772248
        assert_eq!(parse_qt_shortcut("Alt+Shift+X"), Some(167_772_248));
        assert_eq!(parse_qt_shortcut("alt+shift+x"), Some(167_772_248));
        // Ctrl (0x04000000) | Shift (0x02000000) | Space (0x20) = 100663328 (matches Alma)
        assert_eq!(parse_qt_shortcut("Ctrl+Shift+Space"), Some(100_663_328));
        // F9 = 0x01000038 = 16777272 (matches Hex)
        assert_eq!(parse_qt_shortcut("F9"), Some(16_777_272));
        // Invalid / modifier-only rejected
        assert_eq!(parse_qt_shortcut(""), None);
        assert_eq!(parse_qt_shortcut("Alt+Shift"), None);
    }
}
