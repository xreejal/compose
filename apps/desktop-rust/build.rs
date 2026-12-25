use std::env;
use std::path::Path;

fn main() {
    let dist_index = Path::new("../web/dist/index.html");
    println!("cargo:rerun-if-changed=../web/dist/index.html");

    if env::var("PROFILE").as_deref() == Ok("release") && !dist_index.is_file() {
        panic!(
            "compose-desktop-rust is dev-only without a frontend build: missing {}",
            dist_index.display()
        );
    }

    tauri_build::build();
}
