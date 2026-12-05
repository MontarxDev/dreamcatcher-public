mod ai;
mod backup;
mod commands;
mod crash_log;
mod db;
mod db_crypto;
mod deps;
mod dcbackup;
mod desktop_entry;
mod exit_guard;
mod hardware;
mod local_models;
mod host_command;
mod ocr;
mod ollama;
mod paths;
mod project_assets;
mod secrets;
mod state;
mod stt;
mod updates;
mod window_fit;

use commands::{
    ai_chat, ai_image_generate, ai_list_models, ai_ollama_pull, ai_ollama_pull_cancel,
    ai_test_connection, analyze_append_log, backup_import_text, backup_list, backup_open_folder,
    backup_pick_directory, backup_preview, backup_restore_copy, backup_take, bible_scan_clear_ai,
    bible_scan_ledger_add, bible_scan_ledger_get, bible_scan_load, bible_scan_prefs_get,
    bible_scan_prefs_set, bible_scan_prune, bible_scan_upsert, crash_log_append, crash_mark_clean,
    crash_open_log_folder, crash_startup, create_document, create_project, db_at_rest_status,
    db_delete_plaintext_backup, db_plaintext_backup,
    delete_document,
    delete_project, delete_project_image, deps_append_log, deps_check, deps_install_packages,
    deps_install_preview, desktop_install, desktop_remove, desktop_status, get_app_data_dir,
    get_document, get_project, get_story_bible, hardware_probe, host_label, journal_list,
    journal_remove, journal_write, list_deleted_documents, list_deleted_projects, list_documents,
    list_project_images, list_projects, move_document, ocr_available, ocr_cancel, ocr_png,
    local_ai_start, local_ai_status, local_ai_stop, ollama_append_log, ollama_detect,
    lmstudio_detect, lmstudio_open_app, lmstudio_start_server, ollama_disk_models_scan, ollama_ensure_running, ollama_health, ollama_install_cancel, ollama_install_preview,
    ollama_install_start, purge_document, purge_project, purge_project_image,
    read_project_image_data_url, rename_document, rename_project, reorder_documents,
    restore_document, restore_project, restore_project_image, save_project_image, save_story_bible,
    secrets_clear_all, secrets_has_key, secrets_list_providers, secrets_set_key,
    secrets_set_passphrase, secrets_storage_status, secrets_unlock,
    set_document_exclude_from_ai, stt_capture_cancel, stt_capture_is_paused, stt_capture_level,
    stt_capture_pause, stt_capture_resume, stt_capture_start, stt_capture_stop, stt_download_model,
    stt_list_input_devices, stt_list_models, stt_probe_mic, stt_resolve_engine, stt_save_debug_wav,
    stt_session_cleanup, stt_session_info, stt_session_read_chunk, stt_session_save_debug_wav,
    stt_session_transcribe_vosk, stt_status, stt_transcribe_vosk, stt_whisper_download,
    stt_whisper_read_file, stt_whisper_status, update_document_body, update_project_image_meta,
    updates_check, write_export_file, pick_manuscript_file, read_manuscript_file, write_working_copy,
};
use dcbackup::{read_dcbackup_file, take_pending_dcbackup};
use exit_guard::{app_exit_flushed, ExitGuard};
use state::DbState;
use std::sync::Mutex;
use tauri::menu::{MenuBuilder, MenuItemBuilder, PredefinedMenuItem, SubmenuBuilder};
use tauri::{Emitter, Manager, RunEvent};

/// File → Quit: close the main window so CloseRequested runs the frontend
/// flush (flushOnClose) → destroy → app exits. No window → exit directly.
fn request_quit<R: tauri::Runtime>(app: &tauri::AppHandle<R>) {
    match app.get_webview_window("main") {
        Some(window) => {
            let _ = window.close();
        }
        None => app.exit(0),
    }
}

/// Keyboard Quit fallback (Ctrl+Q on Linux/Windows). The GTK menu
/// accelerator doesn't fire reliably on every Linux setup (live AppImage:
/// Ctrl+Q in the editor did nothing), so the frontend handles the key and
/// calls this — the exact path of the Quit menu item.
#[tauri::command]
fn app_quit(app: tauri::AppHandle) {
    request_quit(&app);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    crash_log::install_panic_hook();
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_focus();
            }
            for path in dcbackup::dcbackup_paths(&args) {
                let _ = app.emit("dcbackup-open", path);
            }
        }))
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(
                    tauri_plugin_window_state::StateFlags::SIZE
                        | tauri_plugin_window_state::StateFlags::POSITION
                        | tauri_plugin_window_state::StateFlags::MAXIMIZED
                        | tauri_plugin_window_state::StateFlags::FULLSCREEN,
                )
                .build(),
        )
        .manage(ExitGuard::default())
        .setup(|app| {
            paths::ensure_app_dirs().map_err(|e| e.to_string())?;
            // Clean up a local AI server left behind if DreamCatcher crashed last time.
            std::thread::spawn(|| {
                let reaped = ollama::managed::global().reap_stale();
                if !reaped.is_empty() {
                    let _ = paths::append_ollama_setup_log(&[format!(
                        "local_ai reaped leftover pids={reaped:?}"
                    )]);
                }
            });
            dcbackup::note_launch_args();
            // A moved AppImage keeps its menu entry. No entry is created here.
            desktop_entry::repair_launch_entry();
            let db = db_crypto::open_app_database(&paths::database_path(), &db_crypto::KeyringStore)
                .map_err(|e| e.to_string())?;
            app.manage(DbState(Mutex::new(db)));

            let new_project = MenuItemBuilder::with_id("new_project", "New Project")
                .accelerator("CmdOrCtrl+N")
                .build(app)?;
            // No GTK accelerator: the page owns Ctrl+Shift+N so it is not stolen
            // from the webview. The label shows the shortcut (same pattern as Undo).
            let new_chapter =
                MenuItemBuilder::with_id("new_chapter", "New Chapter (Ctrl+Shift+N)").build(app)?;
            let open_home = MenuItemBuilder::with_id("open_home", "Home")
                .accelerator("CmdOrCtrl+Shift+H")
                .build(app)?;
            // Custom Quit (not PredefinedMenuItem::quit) so quitting closes the
            // main window and goes through the frontend close-requested hook,
            // which flushes pending saves before the window is destroyed.
            let quit = MenuItemBuilder::with_id("quit", "Quit")
                .accelerator("CmdOrCtrl+Q")
                .build(app)?;
            let file_menu = SubmenuBuilder::new(app, "File")
                .item(&new_project)
                .item(&new_chapter)
                .item(&open_home)
                .separator()
                .item(&quit)
                .build()?;

            // Predefined Undo/Redo don't render on Linux (muda), so the Edit menu
            // had none (QA r4). Custom items, no accelerator: a GTK accelerator
            // would steal Ctrl+Z from every text field. The webview handles it.
            let undo = MenuItemBuilder::with_id("undo", "Undo (Ctrl+Z)").build(app)?;
            let redo = MenuItemBuilder::with_id("redo", "Redo (Ctrl+Shift+Z)").build(app)?;
            // No GTK accelerators: Ctrl+F / Ctrl+H must still work inside text
            // fields. The page handler claims them outside those fields.
            let find_item =
                MenuItemBuilder::with_id("find", "Find in Project… (Ctrl+F)").build(app)?;
            let replace_item =
                MenuItemBuilder::with_id("replace", "Replace in Project… (Ctrl+H)").build(app)?;
            let edit_menu = SubmenuBuilder::new(app, "Edit")
                .item(&undo)
                .item(&redo)
                .separator()
                .item(&find_item)
                .item(&replace_item)
                .separator()
                .item(&PredefinedMenuItem::cut(app, None)?)
                .item(&PredefinedMenuItem::copy(app, None)?)
                .item(&PredefinedMenuItem::paste(app, None)?)
                .item(&PredefinedMenuItem::select_all(app, None)?)
                .build()?;

            let focus_mode = MenuItemBuilder::with_id("focus_mode", "Focus Mode")
                .accelerator("F11")
                .build(app)?;
            let view_menu = SubmenuBuilder::new(app, "View").item(&focus_mode).build()?;

            // The AI menu used to hold one disabled status line, so clicking
            // it did nothing (tester report, Nov 15). Real actions now.
            let ai_setup =
                MenuItemBuilder::with_id("ai_setup", "Set Up Local AI (Ollama / LM Studio)…")
                    .build(app)?;
            let ai_settings =
                MenuItemBuilder::with_id("ai_settings", "AI && Models Settings…").build(app)?;
            let ai_test = MenuItemBuilder::with_id("ai_test", "Test Local AI Model").build(app)?;
            let ai_menu = SubmenuBuilder::new(app, "AI")
                .item(&ai_setup)
                .item(&ai_test)
                .separator()
                .item(&ai_settings)
                .build()?;

            let shortcuts =
                MenuItemBuilder::with_id("shortcuts", "Keyboard Shortcuts…").build(app)?;
            let tutorial = MenuItemBuilder::with_id("tutorial", "Welcome Tutorial…").build(app)?;
            let about = MenuItemBuilder::with_id("about", "About DreamCatcher").build(app)?;
            let help_menu = SubmenuBuilder::new(app, "Help")
                .item(&tutorial)
                .item(&shortcuts)
                .separator()
                .item(&about)
                .build()?;

            let open_recycle =
                MenuItemBuilder::with_id("recycling_bin", "Open Recycling Bin…").build(app)?;
            let recycle_menu = SubmenuBuilder::new(app, "Recycling Bin")
                .item(&open_recycle)
                .build()?;

            let menu = MenuBuilder::new(app)
                .item(&file_menu)
                .item(&edit_menu)
                .item(&view_menu)
                .item(&ai_menu)
                .item(&help_menu)
                .item(&recycle_menu)
                .build()?;

            app.set_menu(menu)?;
            // Signals / macOS terminate → flush pending saves before exit.
            exit_guard::install(app.handle());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            list_projects,
            get_project,
            create_project,
            db_at_rest_status,
            db_plaintext_backup,
            db_delete_plaintext_backup,
            rename_project,
            delete_project,
            restore_project,
            purge_project,
            list_deleted_projects,
            list_documents,
            get_document,
            create_document,
            rename_document,
            set_document_exclude_from_ai,
            delete_document,
            restore_document,
            purge_document,
            list_deleted_documents,
            update_document_body,
            reorder_documents,
            move_document,
            get_app_data_dir,
            get_story_bible,
            save_story_bible,
            bible_scan_load,
            bible_scan_upsert,
            bible_scan_prune,
            bible_scan_clear_ai,
            bible_scan_ledger_get,
            bible_scan_ledger_add,
            bible_scan_prefs_get,
            bible_scan_prefs_set,
            ollama_health,
            lmstudio_detect,
            lmstudio_start_server,
            lmstudio_open_app,
            ollama_disk_models_scan,
            secrets_set_key,
            secrets_has_key,
            secrets_set_passphrase,
            secrets_storage_status,
            secrets_unlock,
            secrets_clear_all,
            secrets_list_providers,
            write_export_file,
            pick_manuscript_file,
            read_manuscript_file,
            write_working_copy,
            list_project_images,
            save_project_image,
            read_project_image_data_url,
            delete_project_image,
            restore_project_image,
            purge_project_image,
            update_project_image_meta,
            stt_status,
            stt_whisper_status,
            stt_whisper_download,
            stt_whisper_read_file,
            stt_list_models,
            stt_download_model,
            stt_resolve_engine,
            stt_transcribe_vosk,
            stt_save_debug_wav,
            stt_list_input_devices,
            stt_probe_mic,
            stt_capture_start,
            stt_capture_stop,
            stt_capture_cancel,
            stt_capture_pause,
            stt_capture_resume,
            stt_capture_level,
            stt_capture_is_paused,
            stt_session_read_chunk,
            stt_session_info,
            stt_session_cleanup,
            stt_session_save_debug_wav,
            stt_session_transcribe_vosk,
            deps_check,
            deps_install_preview,
            deps_install_packages,
            deps_append_log,
            analyze_append_log,
            hardware_probe,
            ollama_detect,
            ollama_install_preview,
            ollama_install_start,
            ollama_install_cancel,
            ollama_ensure_running,
            local_ai_status,
            local_ai_start,
            local_ai_stop,
            ocr_available,
            ocr_cancel,
            ocr_png,
            ollama_append_log,
            ai_chat,
            ai_list_models,
            ai_test_connection,
            ai_image_generate,
            ai_ollama_pull,
            ai_ollama_pull_cancel,
            journal_write,
            journal_remove,
            journal_list,
            backup_list,
            backup_take,
            backup_preview,
            backup_restore_copy,
            backup_import_text,
            backup_open_folder,
            backup_pick_directory,
            crash_startup,
            crash_log_append,
            crash_mark_clean,
            crash_open_log_folder,
            app_exit_flushed,
            app_quit,
            desktop_status,
            desktop_install,
            desktop_remove,
            host_label,
            updates_check,
            take_pending_dcbackup,
            read_dcbackup_file,
        ])
        .on_menu_event(|app, event| {
            let id = event.id().as_ref();
            if id == "quit" {
                request_quit(app);
                return;
            }
            match id {
                "new_project" => {
                    let _ = app.emit("menu://new-project", ());
                }
                "new_chapter" => {
                    let _ = app.emit("menu://new-chapter", ());
                }
                "find" => {
                    let _ = app.emit("menu://find", ());
                }
                "replace" => {
                    let _ = app.emit("menu://replace", ());
                }
                "open_home" => {
                    let _ = app.emit("menu://open-home", ());
                }
                "focus_mode" => {
                    let _ = app.emit("menu://focus-mode", ());
                }
                "shortcuts" => {
                    let _ = app.emit("menu://shortcuts", ());
                }
                "tutorial" => {
                    let _ = app.emit("menu://tutorial", ());
                }
                "about" => {
                    let _ = app.emit("menu://about", ());
                }
                "undo" => {
                    let _ = app.emit("menu://undo", ());
                }
                "redo" => {
                    let _ = app.emit("menu://redo", ());
                }
                "recycling_bin" => {
                    let _ = app.emit("menu://recycling-bin", ());
                }
                "ai_setup" => {
                    let _ = app.emit("menu://ai-setup", ());
                }
                "ai_settings" => {
                    let _ = app.emit("menu://ai-settings", ());
                }
                "ai_test" => {
                    let _ = app.emit("menu://ai-test", ());
                }
                _ => {}
            }

            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_focus();
            }
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| {
            if let RunEvent::Ready = &event {
                window_fit::clamp_main_window(app);
            }
            // App-level quit that bypasses the window's close-requested hook
            // (app.exit, signals): hold it until the frontend has flushed
            // pending saves or the backstop passes (exit_guard.rs).
            // DreamCatcher's own local AI never outlives the app.
            if let RunEvent::Exit = &event {
                let _ = ollama::managed::global().stop();
            }
            if let RunEvent::ExitRequested { code, api, .. } = event {
                if !app.state::<ExitGuard>().on_exit_requested(app, code) {
                    api.prevent_exit();
                }
            }
        });
}
