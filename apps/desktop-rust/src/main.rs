#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

#[cfg(all(debug_assertions, target_os = "macos"))]
mod local;
use std::error::Error;

fn run() -> Result<(), Box<dyn Error>> {
    let _profile_dir = compose_engine::prepare_profile()?;

    let mut context = tauri::generate_context!();
    #[cfg(all(debug_assertions, target_os = "macos"))]
    let mut services = if std::env::args_os().any(|a| a == "--external-server") {
        None
    } else {
        let (services, url) = local::start()?;
        context.config_mut().app.windows[0].url = tauri::WebviewUrl::External(url);
        Some(services)
    };
    let app = tauri::Builder::default().build(context)?;
    app.run(move |_app, _event| {
        #[cfg(all(debug_assertions, target_os = "macos"))]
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
