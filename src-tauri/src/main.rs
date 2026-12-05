// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // WebKitGTK (wry) on many Linux setups — especially NVIDIA proprietary /
    // hybrid graphics — aborts at startup with:
    //   "Could not create GBM EGL display: EGL_NOT_INITIALIZED"
    // Disabling the DMA-BUF renderer is the standard workaround and must be
    // set before any WebView is created. Users can still override by exporting
    // WEBKIT_DISABLE_DMABUF_RENDERER=0 (we only set the default when unset).
    #[cfg(target_os = "linux")]
    {
        if std::env::var_os("WEBKIT_DISABLE_DMABUF_RENDERER").is_none() {
            // SAFETY: single-threaded startup before other threads or libraries
            // read process environment (WebKit is initialized inside run()).
            unsafe {
                std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
            }
        }
    }

    dreamcatcher_app_lib::run()
}
