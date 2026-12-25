//! Start the bundled standalone server for release macOS `.app` builds.
use std::{
    env,
    io::{self, BufRead, BufReader},
    net::{TcpListener, TcpStream},
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    sync::mpsc,
    thread,
    time::{Duration, Instant},
};

pub struct Services(Child);

impl Drop for Services {
    fn drop(&mut self) {
        if matches!(self.0.try_wait(), Ok(None)) {
            let pid = self.0.id().to_string();
            let _ = Command::new("/bin/kill").args(["-TERM", &pid]).status();
            let deadline = Instant::now() + Duration::from_secs(4);
            while Instant::now() < deadline {
                if !matches!(self.0.try_wait(), Ok(None)) {
                    return;
                }
                thread::sleep(Duration::from_millis(50));
            }
            let _ = self.0.kill();
            let _ = self.0.wait();
        }
    }
}

fn bundled_server_path() -> io::Result<PathBuf> {
    let exe = env::current_exe()?;
    let contents_dir = exe
        .parent()
        .and_then(|parent| parent.parent())
        .ok_or_else(|| io::Error::other("Invalid macOS app bundle layout"))?;
    let server = contents_dir.join("Resources/server/compose");
    if !server.is_file() {
        return Err(io::Error::new(
            io::ErrorKind::NotFound,
            format!("Bundled compose server not found at {}", server.display()),
        ));
    }
    Ok(server)
}

fn pick_free_port() -> io::Result<u16> {
    let listener = TcpListener::bind(("127.0.0.1", 0))?;
    Ok(listener.local_addr()?.port())
}

fn pairing_url(line: &str, port: u16) -> Option<tauri::Url> {
    let value = line.trim().strip_prefix("pairingUrl: ")?;
    let prefix = format!("http://127.0.0.1:{port}/pair#token=");
    let token = value.strip_prefix(&prefix)?;
    if token.is_empty()
        || !token
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_'))
    {
        return None;
    }
    value.parse().ok()
}

fn wait_for_http_listener(port: u16, timeout: Duration) -> bool {
    let deadline = Instant::now() + timeout;
    while Instant::now() < deadline {
        if TcpStream::connect(("127.0.0.1", port)).is_ok() {
            return true;
        }
        thread::sleep(Duration::from_millis(40));
    }
    false
}

pub fn start(profile_dir: &Path) -> io::Result<(Services, tauri::Url)> {
    let server = bundled_server_path()?;
    let port = pick_free_port()?;
    let mut cmd = Command::new(&server);
    cmd.current_dir(profile_dir)
        .env("NO_COLOR", "1")
        .env("NODE_ENV", "production")
        .env("COMPOSE_HOME", profile_dir)
        .env("COMPOSE_NO_BROWSER", "true")
        .env("COMPOSE_AUTO_BOOTSTRAP_PROJECT_FROM_CWD", "false")
        .env_remove("FORCE_COLOR")
        .env_remove("VITE_DEV_SERVER_URL")
        .env_remove("VITE_WS_URL")
        .env_remove("VITE_HTTP_URL")
        .env_remove("COMPOSE_DEV_ALLOWED_ORIGINS")
        .env_remove("COMPOSE_DEV_AUTH_TOKEN")
        .env_remove("COMPOSE_DESKTOP_DEV")
        .env_remove("COMPOSE_DESKTOP_HOST_SCOPE")
        .env_remove("COMPOSE_DESKTOP_PROTOCOL_REGISTRATION_MANAGED")
        .env_remove("COMPOSE_DESKTOP_APP_USER_MODEL_ID")
        .env_remove("NODE_PATH")
        .args(["start", "--host", "127.0.0.1", "--port", &port.to_string(), "--base-dir"])
        .arg(profile_dir)
        .stdout(Stdio::piped());

    let mut child = Services(cmd.spawn()?);
    let out = child.0.stdout.take().unwrap();
    let (tx, rx) = mpsc::channel();
    thread::spawn(move || {
        let mut sent = false;
        for line in BufReader::new(out).lines().map_while(Result::ok) {
            if line.contains("pairingUrl:") || line.contains("#token=") {
                if !sent {
                    if let Some(url) = pairing_url(&line, port) {
                        sent = tx.send(url).is_ok();
                    }
                }
                continue;
            }
            eprintln!("{line}");
        }
    });

    let deadline = Instant::now() + Duration::from_secs(60);
    loop {
        if let Some(status) = child.0.try_wait()? {
            return Err(io::Error::other(format!("Local services exited: {status}")));
        }
        if Instant::now() >= deadline {
            return Err(io::Error::other("Timed out waiting for local pairing"));
        }
        match rx.recv_timeout(Duration::from_millis(100)) {
            Ok(url) => {
                wait_for_http_listener(port, Duration::from_secs(5));
                return Ok((child, url));
            }
            Err(mpsc::RecvTimeoutError::Disconnected) => {
                return Err(io::Error::other("Local services stopped before pairing"))
            }
            Err(mpsc::RecvTimeoutError::Timeout) => {}
        }
    }
}

#[test]
fn only_accept_local_pairing_links_for_selected_port() {
    let line = "  pairingUrl: http://127.0.0.1:43123/pair#token=ABC_123-xyz";
    assert!(pairing_url(line, 43123).is_some());
    assert!(pairing_url(line, 51874).is_none());
    for bad in [
        line.replace("127.0.0.1", "example.org"),
        line.replace("ABC_123-xyz", ""),
        format!("{line}&next=elsewhere"),
    ] {
        assert!(pairing_url(&bad, 43123).is_none());
    }
}
