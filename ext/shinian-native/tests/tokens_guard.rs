use std::fs;
use std::path::Path;

fn scan_dir(dir: &Path, violations: &mut Vec<String>) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            scan_dir(&path, violations);
        } else if matches!(
            path.extension().and_then(|e| e.to_str()),
            Some("ts") | Some("tsx")
        ) {
            let norm = path.to_string_lossy().replace('\\', "/");
            if norm.ends_with("src/theme/tokens.ts") {
                continue;
            }
            let content = fs::read_to_string(&path).unwrap_or_default();
            for (line_no, line) in content.lines().enumerate() {
                let bytes = line.as_bytes();
                let mut i = 0;
                while i < bytes.len() {
                    if bytes[i] == b'#' {
                        let start = i + 1;
                        let mut end = start;
                        while end < bytes.len() && bytes[end].is_ascii_hexdigit() {
                            end += 1;
                        }
                        let len = end - start;
                        let boundary = end == bytes.len() || !bytes[end].is_ascii_alphanumeric();
                        if (len == 3 || len == 4 || len == 6 || len == 8) && boundary {
                            violations.push(format!(
                                "{}:{}: {}",
                                norm,
                                line_no + 1,
                                &line[i..end]
                            ));
                        }
                        i = end;
                    } else {
                        i += 1;
                    }
                }
            }
        }
    }
}

#[test]
fn tokens_guard_blocks_raw_hex_colors_outside_tokens_source() {
    let src_dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../src");
    assert!(src_dir.exists(), "src/ directory must exist");
    let mut violations = Vec::new();
    scan_dir(&src_dir, &mut violations);
    assert!(
        violations.is_empty(),
        "Found raw hex color literals outside src/theme/tokens.ts:\n{}",
        violations.join("\n")
    );
}

fn scan_for_forbidden(dir: &Path, check: &dyn Fn(&str, usize, &str, &mut Vec<String>), out: &mut Vec<String>) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            scan_for_forbidden(&path, check, out);
        } else if matches!(
            path.extension().and_then(|e| e.to_str()),
            Some("ts") | Some("tsx")
        ) {
            let norm = path.to_string_lossy().replace('\\', "/");
            let content = fs::read_to_string(&path).unwrap_or_default();
            for (idx, line) in content.lines().enumerate() {
                check(&norm, idx + 1, line, out);
            }
        }
    }
}

#[test]
fn ui_guard_blocks_text_glyph_icons_in_src() {
    let src_dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../src");
    let forbidden = ['▾', '▼', '✕', '☰', '●'];
    let mut violations = Vec::new();
    scan_for_forbidden(
        &src_dir,
        &|file, line_no, line, out| {
            for ch in forbidden {
                if line.contains(ch) {
                    out.push(format!("{file}:{line_no}: forbidden text-glyph icon '{ch}'"));
                }
            }
        },
        &mut violations,
    );
    assert!(
        violations.is_empty(),
        "NSH Design Guide forbids text characters as icons (use Lucide <Icon /> instead):\n{}",
        violations.join("\n")
    );
}

#[test]
fn ui_guard_blocks_raw_cursor_pointer_in_src() {
    let src_dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../src");
    let mut violations = Vec::new();
    scan_for_forbidden(
        &src_dir,
        &|file, line_no, line, out| {
            if line.contains("cursor: \"pointer\"") || line.contains("cursor: 'pointer'") {
                out.push(format!("{file}:{line_no}: raw cursor: \"pointer\""));
            }
        },
        &mut violations,
    );
    assert!(
        violations.is_empty(),
        "NSH Design Guide forbids setting cursor on controls (use nsh/base controls without cursor override):\n{}",
        violations.join("\n")
    );
}

#[test]
fn ui_guard_blocks_middle_dot_separators_in_src() {
    let src_dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../src");
    let forbidden = ['·', '・', '•'];
    let mut violations = Vec::new();
    scan_for_forbidden(
        &src_dir,
        &|file, line_no, line, out| {
            for ch in forbidden {
                if line.contains(ch) {
                    out.push(format!("{file}:{line_no}: forbidden middle-dot separator '{ch}'"));
                }
            }
        },
        &mut violations,
    );
    assert!(
        violations.is_empty(),
        "Middle-dot separators ('·' / '・' / '•') are forbidden in UI copy:\n{}",
        violations.join("\n")
    );
}

#[test]
fn ui_guard_enforces_three_tier_min_12px_font_scale_and_no_left_stripes() {
    let src_dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../src");
    let mut violations = Vec::new();
    scan_for_forbidden(
        &src_dir,
        &|file, line_no, line, out| {
            // Ban colored left card edge stripes (borderLeftWidth > 1)
            if let Some(pos) = line.find("borderLeftWidth:") {
                let rest = line[pos + "borderLeftWidth:".len()..].trim();
                let num_str: String = rest
                    .chars()
                    .take_while(|c| c.is_ascii_digit() || *c == '.')
                    .collect();
                if let Ok(val) = num_str.parse::<f32>() {
                    if val > 1.0 {
                        out.push(format!(
                            "{file}:{line_no}: thick borderLeftWidth ({val}) accent stripe is forbidden"
                        ));
                    }
                }
            }
            // Ban literal fontSize < 12px or off-scale font sizes outside src/theme/tokens.ts
            if !file.ends_with("src/theme/tokens.ts") {
                if let Some(pos) = line.find("fontSize:") {
                    let rest = line[pos + "fontSize:".len()..].trim();
                    let num_str: String = rest
                        .chars()
                        .take_while(|c| c.is_ascii_digit() || *c == '.')
                        .collect();
                    if !num_str.is_empty() {
                        out.push(format!(
                            "{file}:{line_no}: use METRICS.fontSm/fontBase/fontLg instead of literal fontSize: {num_str}"
                        ));
                    }
                }
            }
        },
        &mut violations,
    );
    assert!(
        violations.is_empty(),
        "Typography scale (3 sizes: 12/13/16) or border-stripe guard failed:\n{}",
        violations.join("\n")
    );
}
