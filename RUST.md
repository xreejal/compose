# Compose Rust on macOS

This development build runs the existing React client in a Tauri window. The Rust launcher sets up a separate profile and hands service supervision to the existing Node dev runner. Providers, Teams, Git, persistence and the WebSocket protocol still run on the existing server. Electron-only integrations may be unavailable.

## Start from the repository root

Use Node 26.14.0, pnpm, Xcode Command Line Tools and Rust 1.95.0. Run `pnpm install --frozen-lockfile` once in a fresh checkout. If your shell selects an older Node, use the project's Vite+ runtime first.

Double-click **Compose Rust.command** in Finder or run this from the repository root.

```sh
./"Compose Rust.command"
```

The macOS debug client starts the isolated service runner and waits for its local one-time pairing link. It passes the link to the WebView through the standard pairing route. The token stays out of command arguments and the launcher filters pairing links from its output. Quit with Command-Q to stop the managed services.

For manual debugging, start the services separately with `cargo +1.95.0 run --locked --manifest-path crates/compose-dev/Cargo.toml` using Node 26.14.0. In another terminal run `cargo +1.95.0 run --locked --manifest-path apps/desktop-rust/Cargo.toml -- --external-server`. This mode leaves the services running until you stop them and may require pasting the one-time token from the first terminal.

The client uses http://127.0.0.1:51874 with the API on 127.0.0.1:59914. The profile lives under `~/.compose-rust`. The app identifier is `com.xreejal.compose.rustdev`. Provider CLIs can still access their regular credentials and any projects you choose to open. The inherited Electron commands in README.md use the original app defaults, so use the commands above for this prototype.

## Verify

```sh
cargo +1.95.0 test --locked --manifest-path crates/compose-engine/Cargo.toml
cargo +1.95.0 test --locked --manifest-path crates/compose-dev/Cargo.toml
cargo +1.95.0 build --locked --manifest-path apps/desktop-rust/Cargo.toml
```

With services running, request `http://127.0.0.1:51874/.well-known/compose/environment` to check the proxy and backend together.
