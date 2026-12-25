# compose

compose is a minimal GUI for coding agents with a Tauri/Rust macOS shell (`apps/desktop-rust`), Rust workspace utilities (`crates/`), React/Vite web client (`apps/web`), and Node/Effect orchestration server (`apps/server`).

## Layout

- `apps/desktop-rust` - Tauri desktop shell (macOS).
- `apps/web` - React + Vite frontend.
- `apps/server` - WebSocket server, event-sourced orchestration, providers, terminals, Git, MCP, checkpoints.
- `crates/compose-engine` - Rust profile and runtime helpers.
- `crates/compose-dev` - Rust dev service supervisor.
- `native/libghostty-vt`, `native/resource-monitor` - native terminal and process telemetry helpers.
- `packages/` - shared contracts, runtime state, provider adapters, and terminal integration.

## Verification

- Rust: `cargo +1.95.0 test --locked --manifest-path crates/compose-engine/Cargo.toml`, `cargo +1.95.0 test --locked --manifest-path crates/compose-dev/Cargo.toml`, `cargo +1.95.0 build --locked --manifest-path apps/desktop-rust/Cargo.toml`
- Web build: `vp run --filter @compose/web build`
- Checks: `effect-tsgo vp check <paths>`
- Tests: `vp test run <files>`
