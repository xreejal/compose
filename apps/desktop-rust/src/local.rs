//! Own only the dev runner we started. Never attach a credential to another origin.
use std::{
    io::{self, BufRead, BufReader},
    path::Path,
    process::{Child, Command, Stdio},
    sync::mpsc,
    thread,
    time::{Duration, Instant},
};

pub struct Services(Child);

impl Drop for Services {
    fn drop(&mut self) {
        if matches!(self.0.try_wait(), Ok(None)) {
            // The Node supervisor handles SIGINT and tears down its detached process group.
            let _ = Command::new("/bin/kill")
                .args(["-INT", &self.0.id().to_string()])
                .status();
            let _ = self.0.wait();
        }
    }
}

fn pairing_url(line: &str) -> Option<tauri::Url> {
    let value = line.trim().strip_prefix("pairingUrl: ")?;
    let token = value.strip_prefix("http://127.0.0.1:51874/pair#token=")?;
    if token.is_empty()
        || !token
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_'))
    {
        return None;
    }
    value.parse().ok()
}

pub fn start() -> io::Result<(Services, tauri::Url)> {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    let mut cmd = Command::new("cargo");
    cmd.current_dir(root)
        .args([
            "run",
            "--locked",
            "--manifest-path",
            "crates/compose-dev/Cargo.toml",
        ])
        .env("NO_COLOR", "1")
        .env_remove("FORCE_COLOR")
        .stdout(Stdio::piped());
    let mut child = Services(cmd.spawn()?);
    let out = child.0.stdout.take().unwrap();
    let (tx, rx) = mpsc::channel();
    thread::spawn(move || {
        let mut sent = false;
        for line in BufReader::new(out).lines().map_while(Result::ok) {
            if line.contains("pairingUrl:") || line.contains("#token=") {
                if !sent {
                    if let Some(url) = pairing_url(&line) {
                        sent = tx.send(url).is_ok();
                    }
                }
                continue;
            }
            eprintln!("{line}");
        }
    });
    let deadline = Instant::now() + Duration::from_secs(180);
    loop {
        if let Some(status) = child.0.try_wait()? {
            return Err(io::Error::other(format!("Local services exited: {status}")));
        }
        if Instant::now() >= deadline {
            return Err(io::Error::other("Timed out waiting for local pairing"));
        }
        match rx.recv_timeout(Duration::from_millis(250)) {
            Ok(url) => return Ok((child, url)),
            Err(mpsc::RecvTimeoutError::Disconnected) => {
                return Err(io::Error::other("Local services stopped before pairing"))
            }
            Err(mpsc::RecvTimeoutError::Timeout) => {}
        }
    }
}

#[test]
fn only_accept_local_pairing_links() {
    let line = "  pairingUrl: http://127.0.0.1:51874/pair#token=ABC123";
    assert!(pairing_url(line).is_some());
    for bad in [
        line.replace("51874", "59914"),
        line.replace("127.0.0.1", "example.org"),
        line.replace("ABC123", ""),
        format!("{line}&next=elsewhere"),
    ] {
        assert!(pairing_url(&bad).is_none());
    }
}
