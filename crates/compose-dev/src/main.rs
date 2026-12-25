//! Run the existing single-origin React and Node services for the macOS Rust client.
use std::{env, io, net::TcpListener, os::unix::process::CommandExt, path::Path, process::Command};

const WEB: u16 = 51874;
const SERVER: u16 = 59914;

fn services(home: &Path) -> Command {
    let mut cmd = Command::new("node");
    cmd.current_dir(Path::new(env!("CARGO_MANIFEST_DIR")).join("../.."))
        .env("COMPOSE_HOME", home)
        .env("COMPOSE_PORT", SERVER.to_string())
        .env("COMPOSE_HOST", "127.0.0.1")
        .env("COMPOSE_PORT_OFFSET", (WEB - 5733).to_string())
        .env("COMPOSE_AUTO_BOOTSTRAP_PROJECT_FROM_CWD", "false")
        .args([
            "scripts/dev-runner.ts",
            "dev",
            "--host",
            "127.0.0.1",
            "--port",
        ])
        .arg(SERVER.to_string())
        .arg("--home-dir")
        .arg(home);
    cmd
}

fn main() -> io::Result<()> {
    let args: Vec<_> = env::args_os().skip(1).collect();
    if args.len() == 1 && args[0] == "--dry-run" {
        return Err(services(&compose_engine::profile_root()?)
            .arg("--dry-run")
            .exec());
    }
    if !args.is_empty() {
        return Err(io::Error::other("usage: compose-dev [--dry-run]"));
    }
    // The upstream dev runner can pick another port, but the shell needs a fixed origin.
    for port in [WEB, SERVER] {
        TcpListener::bind(("127.0.0.1", port)).map_err(|e| {
            io::Error::new(
                e.kind(),
                format!("Cannot start Compose Rust on port {port}: {e}"),
            )
        })?;
    }
    // Replace this process so Ctrl-C reaches the upstream supervisor and its cleanup logic.
    Err(services(&compose_engine::prepare_profile()?).exec())
}

#[test]
fn configures_isolated_compose_profile() {
    let home = Path::new("/tmp/isolated profile");
    let cmd = services(home);
    assert!(cmd
        .get_envs()
        .any(|(k, v)| k == "COMPOSE_HOME" && v == Some(home.as_os_str())));
    assert_eq!(cmd.get_args().last(), Some(home.as_os_str()));
}
