//! Keep a restored window on a monitor that is actually attached.
//!
//! `tauri-plugin-window-state` saves size, position, and maximized state.
//! A saved origin can sit on a monitor that was unplugged. This helper
//! leaves a window alone when a visible block of it still overlaps a
//! monitor, and otherwise parks it on the first reported monitor.

use tauri::Manager;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct PxRect {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
}

/// Overlap in pixels. Zero when the rectangles only touch an edge.
pub fn overlap_area(a: PxRect, b: PxRect) -> i64 {
    let ax2 = a.x.saturating_add(a.width as i32);
    let ay2 = a.y.saturating_add(a.height as i32);
    let bx2 = b.x.saturating_add(b.width as i32);
    let by2 = b.y.saturating_add(b.height as i32);
    let left = a.x.max(b.x);
    let top = a.y.max(b.y);
    let right = ax2.min(bx2);
    let bottom = ay2.min(by2);
    let w = (right - left).max(0) as i64;
    let h = (bottom - top).max(0) as i64;
    w.saturating_mul(h)
}

const MIN_VISIBLE: i64 = 48 * 48;

/// Origin to use after a restore. Unchanged when the window still overlaps
/// a monitor by at least 48×48 px, or when no monitor list is available.
pub fn fit_origin(window: PxRect, monitors: &[PxRect]) -> (i32, i32) {
    if monitors.is_empty()
        || monitors
            .iter()
            .any(|monitor| overlap_area(window, *monitor) >= MIN_VISIBLE)
    {
        return (window.x, window.y);
    }
    let monitor = &monitors[0];
    let margin = 32i32;
    let x = monitor.x.saturating_add(margin);
    let y = monitor.y.saturating_add(margin);
    (x, y)
}

/// After the window-state plugin restores, nudge a window that missed every monitor.
pub fn clamp_main_window<R: tauri::Runtime>(app: &tauri::AppHandle<R>) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    if window.is_maximized().unwrap_or(false) || window.is_fullscreen().unwrap_or(false) {
        return;
    }
    let Ok(pos) = window.outer_position() else {
        return;
    };
    let Ok(size) = window.outer_size() else {
        return;
    };
    let Ok(monitors) = app.available_monitors() else {
        return;
    };
    let rects: Vec<PxRect> = monitors
        .iter()
        .map(|monitor| PxRect {
            x: monitor.position().x,
            y: monitor.position().y,
            width: monitor.size().width,
            height: monitor.size().height,
        })
        .collect();
    let current = PxRect {
        x: pos.x,
        y: pos.y,
        width: size.width,
        height: size.height,
    };
    let (x, y) = fit_origin(current, &rects);
    if x != pos.x || y != pos.y {
        let _ = window.set_position(tauri::PhysicalPosition::new(x, y));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rect(x: i32, y: i32, width: u32, height: u32) -> PxRect {
        PxRect {
            x,
            y,
            width,
            height,
        }
    }

    #[test]
    fn keeps_a_window_that_still_overlaps_a_monitor() {
        let window = rect(100, 80, 1280, 800);
        let monitors = [rect(0, 0, 1920, 1080)];
        assert_eq!(fit_origin(window, &monitors), (100, 80));
    }

    #[test]
    fn moves_a_window_that_was_left_on_a_missing_monitor() {
        let window = rect(4000, 100, 1280, 800);
        let monitors = [rect(0, 0, 1920, 1080), rect(1920, 0, 1920, 1080)];
        assert_eq!(fit_origin(window, &monitors), (32, 32));
    }

    #[test]
    fn leaves_the_origin_alone_when_no_monitor_is_reported() {
        let window = rect(-3000, 40, 800, 600);
        assert_eq!(fit_origin(window, &[]), (-3000, 40));
    }
}
