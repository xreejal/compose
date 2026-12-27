#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

#[cfg(all(debug_assertions, target_os = "macos"))]
mod local;
#[cfg(all(not(debug_assertions), target_os = "macos"))]
mod bundled;
use std::error::Error;
use tauri::Manager;

fn run() -> Result<(), Box<dyn Error>> {
    let profile_dir = compose_engine::prepare_profile()?;

    let mut context = tauri::generate_context!();
    let external_server = std::env::args_os().any(|a| a == "--external-server");

    #[cfg(all(debug_assertions, target_os = "macos"))]
    let mut services = if external_server {
        None
    } else {
        let (services, url) = local::start()?;
        context.config_mut().app.windows[0].url = tauri::WebviewUrl::External(url);
        Some(services)
    };

    #[cfg(all(not(debug_assertions), target_os = "macos"))]
    let mut services = if external_server {
        let _ = &profile_dir;
        None
    } else {
        let (services, url) = bundled::start(&profile_dir)?;
        context.config_mut().app.windows[0].url = tauri::WebviewUrl::External(url);
        Some(services)
    };

    let _ = (&profile_dir, external_server);

    // The bundled server uses a different loopback port on each launch.
    let mut titlebar = tauri::ipc::CapabilityBuilder::new("compose-titlebar")
        .window("main")
        .permission("core:window:allow-start-dragging")
        .permission("core:window:allow-internal-toggle-maximize");
    if let tauri::WebviewUrl::External(url) = &context.config().app.windows[0].url {
        titlebar = titlebar.remote(format!("{}/*", url.origin().ascii_serialization()));
    }

    let app = tauri::Builder::default()
        .setup(move |app| {
            app.add_capability(titlebar)?;
            Ok(())
        })
        .on_window_event(|window, event| {
            if matches!(
                event,
                tauri::WindowEvent::Resized(_)
                    | tauri::WindowEvent::ScaleFactorChanged { .. }
                    | tauri::WindowEvent::Focused(true)
            ) {
                let fs = window.is_fullscreen().unwrap_or(false);
                if let Some(webview) = window.get_webview_window(window.label()) {
                    let _ = webview.eval(format!(
                        "window.__COMPOSE_FULLSCREEN__={fs};window.dispatchEvent(new Event('compose:fullscreenchange'));"
                    ));
                }
            }
        })
        .build(context)?;
    app.run(move |_app, _event| {
        #[cfg(target_os = "macos")]
        if matches!(_event, tauri::RunEvent::Exit) {
            drop(services.take());
        }
    });

    Ok(())
}

fn main() {
    if let Err(err) = run() {
        eprintln!("compose-desktop-rust failed: {err}");
        std::process::exit(1);
    }
}
