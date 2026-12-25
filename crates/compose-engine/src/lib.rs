use std::ffi::OsStr;
use std::fs::{self, DirBuilder};
use std::io::{self, ErrorKind};
use std::path::{Path, PathBuf};

#[cfg(unix)]
use std::os::unix::fs::{DirBuilderExt, PermissionsExt};

const PROFILE_DIR_NAME: &str = ".compose-rust";

#[cfg(unix)]
const PRIVATE_DIR_MODE: u32 = 0o700;

/// Returns the isolated Compose Rust profile root (`$HOME/.compose-rust`).
///
/// Intentionally ignores `COMPOSE_HOME` so the Rust development runtime stays
/// isolated from any existing Node/Electron Compose installation.
pub fn profile_root() -> io::Result<PathBuf> {
    let home = resolve_home_env()?;
    profile_root_from_home(Some(home.as_os_str()))
}

/// Ensures the isolated Compose Rust profile directory exists with private
/// permissions and is not a symlink.
pub fn prepare_profile() -> io::Result<PathBuf> {
    let root = profile_root()?;
    prepare_profile_at(&root)
}

fn resolve_home_env() -> io::Result<std::ffi::OsString> {
    if let Some(home) = std::env::var_os("HOME").filter(|value| !value.is_empty()) {
        return Ok(home);
    }

    #[cfg(windows)]
    if let Some(profile) = std::env::var_os("USERPROFILE").filter(|value| !value.is_empty()) {
        return Ok(profile);
    }

    Err(io::Error::new(
        ErrorKind::NotFound,
        "HOME environment variable is not set or empty",
    ))
}

fn profile_root_from_home(home: Option<&OsStr>) -> io::Result<PathBuf> {
    let home = match home {
        Some(value) if !value.is_empty() => value,
        _ => {
            return Err(io::Error::new(
                ErrorKind::NotFound,
                "HOME environment variable is not set or empty",
            ))
        }
    };

    Ok(PathBuf::from(home).join(PROFILE_DIR_NAME))
}

fn prepare_profile_at(root: &Path) -> io::Result<PathBuf> {
    match fs::symlink_metadata(root) {
        Ok(meta) => {
            validate_existing_dir(root, &meta)?;
            ensure_private_permissions(root, &meta)?;
            return Ok(root.to_path_buf());
        }
        Err(err) if err.kind() == ErrorKind::NotFound => {}
        Err(err) => return Err(err),
    }

    if let Some(parent) = root.parent() {
        if !parent.as_os_str().is_empty() {
            fs::create_dir_all(parent)?;
        }
    }

    let mut builder = DirBuilder::new();
    #[cfg(unix)]
    builder.mode(PRIVATE_DIR_MODE);

    match builder.create(root) {
        Ok(()) => {}
        Err(err) if err.kind() == ErrorKind::AlreadyExists => {
            let meta = fs::symlink_metadata(root)?;
            validate_existing_dir(root, &meta)?;
            ensure_private_permissions(root, &meta)?;
            return Ok(root.to_path_buf());
        }
        Err(err) => return Err(err),
    }

    let meta = fs::symlink_metadata(root)?;
    validate_existing_dir(root, &meta)?;
    ensure_private_permissions(root, &meta)?;
    Ok(root.to_path_buf())
}

fn validate_existing_dir(root: &Path, meta: &fs::Metadata) -> io::Result<()> {
    let file_type = meta.file_type();
    if file_type.is_symlink() {
        return Err(io::Error::new(
            ErrorKind::InvalidInput,
            format!("refusing symlink profile root: {}", root.display()),
        ));
    }
    if !file_type.is_dir() {
        return Err(io::Error::new(
            ErrorKind::AlreadyExists,
            format!(
                "profile root exists and is not a directory: {}",
                root.display()
            ),
        ));
    }
    Ok(())
}

#[cfg(unix)]
fn ensure_private_permissions(root: &Path, meta: &fs::Metadata) -> io::Result<()> {
    if (meta.permissions().mode() & 0o777) != PRIVATE_DIR_MODE {
        // Re-check right before chmod so we never follow a concurrently swapped symlink.
        let latest = fs::symlink_metadata(root)?;
        validate_existing_dir(root, &latest)?;
        fs::set_permissions(root, fs::Permissions::from_mode(PRIVATE_DIR_MODE))?;

        let verified = fs::symlink_metadata(root)?;
        validate_existing_dir(root, &verified)?;
        if (verified.permissions().mode() & 0o777) != PRIVATE_DIR_MODE {
            return Err(io::Error::new(
                ErrorKind::PermissionDenied,
                format!(
                    "failed to enforce private permissions on profile root: {}",
                    root.display()
                ),
            ));
        }
    }
    Ok(())
}

#[cfg(not(unix))]
fn ensure_private_permissions(_root: &Path, _meta: &fs::Metadata) -> io::Result<()> {
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::ffi::OsString;
    use std::sync::atomic::{AtomicU64, Ordering};
    use std::sync::Mutex;

    static ENV_LOCK: Mutex<()> = Mutex::new(());
    static NEXT_TEST_ID: AtomicU64 = AtomicU64::new(1);

    struct TempDir {
        path: PathBuf,
    }

    impl TempDir {
        fn new(prefix: &str) -> io::Result<Self> {
            let id = NEXT_TEST_ID.fetch_add(1, Ordering::Relaxed);
            let dir = std::env::temp_dir().join(format!(
                "compose-engine-test-{prefix}-{}-{id}",
                std::process::id()
            ));
            fs::create_dir_all(&dir)?;
            Ok(Self { path: dir })
        }

        fn path(&self) -> &Path {
            &self.path
        }
    }

    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.path);
        }
    }

    struct EnvGuard {
        key: &'static str,
        previous: Option<OsString>,
    }

    impl EnvGuard {
        fn set(key: &'static str, value: &OsStr) -> Self {
            let previous = std::env::var_os(key);
            std::env::set_var(key, value);
            Self { key, previous }
        }

        fn remove(key: &'static str) -> Self {
            let previous = std::env::var_os(key);
            std::env::remove_var(key);
            Self { key, previous }
        }
    }

    impl Drop for EnvGuard {
        fn drop(&mut self) {
            match &self.previous {
                Some(value) => std::env::set_var(self.key, value),
                None => std::env::remove_var(self.key),
            }
        }
    }

    #[test]
    fn profile_root_from_home_joins_compose_rust_dir() {
        let temp = TempDir::new("root-helper").expect("temp dir");
        let root = profile_root_from_home(Some(temp.path().as_os_str())).expect("profile root");
        assert_eq!(root, temp.path().join(".compose-rust"));
    }

    #[test]
    fn profile_root_from_home_rejects_missing_or_empty() {
        let missing = profile_root_from_home(None).expect_err("missing HOME should fail");
        assert_eq!(missing.kind(), ErrorKind::NotFound);

        let empty =
            profile_root_from_home(Some(OsStr::new(""))).expect_err("empty HOME should fail");
        assert_eq!(empty.kind(), ErrorKind::NotFound);
    }

    #[test]
    fn profile_root_ignores_compose_home_and_uses_home() {
        let _lock = ENV_LOCK.lock().expect("env lock");
        let home = TempDir::new("env-home").expect("home temp dir");
        let compose_home = TempDir::new("env-compose-home").expect("compose home temp dir");

        let _home_guard = EnvGuard::set("HOME", home.path().as_os_str());
        let _compose_guard = EnvGuard::set("COMPOSE_HOME", compose_home.path().as_os_str());

        let root = profile_root().expect("profile_root should succeed");
        assert_eq!(root, home.path().join(".compose-rust"));
        assert!(!root.starts_with(compose_home.path()));
    }

    #[test]
    fn profile_root_errors_when_home_unset() {
        let _lock = ENV_LOCK.lock().expect("env lock");
        let compose_home = TempDir::new("env-only-compose-home").expect("compose home temp dir");

        let _home_guard = EnvGuard::remove("HOME");
        #[cfg(windows)]
        let _userprofile_guard = EnvGuard::remove("USERPROFILE");
        let _compose_guard = EnvGuard::set("COMPOSE_HOME", compose_home.path().as_os_str());

        let err = profile_root().expect_err("profile_root should fail when HOME is unset");
        assert_eq!(err.kind(), ErrorKind::NotFound);
    }

    #[test]
    fn prepare_profile_creates_dir_with_private_permissions() {
        let _lock = ENV_LOCK.lock().expect("env lock");
        let home = TempDir::new("prepare-home").expect("home temp dir");
        let compose_home = TempDir::new("prepare-compose-home").expect("compose home temp dir");

        let _home_guard = EnvGuard::set("HOME", home.path().as_os_str());
        let _compose_guard = EnvGuard::set("COMPOSE_HOME", compose_home.path().as_os_str());

        let prepared = prepare_profile().expect("prepare_profile should succeed");
        let expected = home.path().join(".compose-rust");
        assert_eq!(prepared, expected);
        assert!(!compose_home.path().join(".compose-rust").exists());

        let meta = fs::symlink_metadata(&prepared).expect("profile metadata");
        assert!(meta.file_type().is_dir());
        assert!(!meta.file_type().is_symlink());

        #[cfg(unix)]
        assert_eq!(meta.permissions().mode() & 0o777, 0o700);
    }

    #[cfg(unix)]
    #[test]
    fn prepare_profile_at_tightens_existing_directory_permissions() {
        let temp = TempDir::new("tighten-perms").expect("temp dir");
        let root = temp.path().join(".compose-rust");
        fs::create_dir(&root).expect("create initial dir");
        fs::set_permissions(&root, fs::Permissions::from_mode(0o755)).expect("set 0o755");

        let prepared = prepare_profile_at(&root).expect("prepare_profile_at should succeed");
        assert_eq!(prepared, root);

        let meta = fs::symlink_metadata(&root).expect("metadata");
        assert_eq!(meta.permissions().mode() & 0o777, 0o700);
    }

    #[test]
    fn prepare_profile_at_refuses_non_directory_root() {
        let temp = TempDir::new("non-dir").expect("temp dir");
        let root = temp.path().join(".compose-rust");
        fs::write(&root, b"not a directory").expect("create file");

        let err = prepare_profile_at(&root).expect_err("file root should fail");
        assert_eq!(err.kind(), ErrorKind::AlreadyExists);
    }

    #[cfg(unix)]
    #[test]
    fn prepare_profile_at_refuses_symlink_to_directory() {
        use std::os::unix::fs::symlink;

        let temp = TempDir::new("symlink-dir").expect("temp dir");
        let target = temp.path().join("target-dir");
        fs::create_dir(&target).expect("create target dir");
        fs::set_permissions(&target, fs::Permissions::from_mode(0o755)).expect("set 0o755");

        let root = temp.path().join(".compose-rust");
        symlink(&target, &root).expect("create symlink");

        let err = prepare_profile_at(&root).expect_err("symlink root should be refused");
        assert_eq!(err.kind(), ErrorKind::InvalidInput);

        // Target directory permissions must remain untouched.
        let target_meta = fs::symlink_metadata(&target).expect("target metadata");
        assert_eq!(target_meta.permissions().mode() & 0o777, 0o755);
    }

    #[cfg(unix)]
    #[test]
    fn prepare_profile_at_refuses_dangling_symlink() {
        use std::os::unix::fs::symlink;

        let temp = TempDir::new("dangling-symlink").expect("temp dir");
        let missing_target = temp.path().join("does-not-exist");
        let root = temp.path().join(".compose-rust");
        symlink(&missing_target, &root).expect("create dangling symlink");

        let err = prepare_profile_at(&root).expect_err("dangling symlink should be refused");
        assert_eq!(err.kind(), ErrorKind::InvalidInput);
        assert!(!missing_target.exists());
    }
}
