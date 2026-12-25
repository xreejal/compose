<p align="center">
  <img src="./assets/prod/compose-quill.png" width="96" height="96" alt="compose icon" />
</p>

<h1 align="center">compose</h1>

<p align="center">A quiet, notebook-inspired macOS desktop workspace for coding agents, built with Tauri and Rust.</p>

## Highlights

- **Writing-desk aesthetic** — warm near-black canvas, faint paper grain, soft serif typography, handwritten timestamps, and calm monochrome controls.
- **Quiet mode & evening warmth** — surrounding chrome gently fades while you type, and colors shift warmer at night.
- **Default dark & light toggle** — minimal Cursor-style settings locked to compose's dark and light appearances.
- **Single-team isolated memory** — run coordinated agent hierarchies per project with strict project-isolated persistent memory, Org chart, and Chat log views.
- **Citations & keyboard-first editing** — `⌘L` cites selected text straight into the composer; built-in diffs, code editor, file tree, and terminal stay one shortcut away.
- **Tauri + Rust shell** — native macOS window supervised by `crates/compose-dev` and `crates/compose-engine` under its own isolated profile (`~/.compose-rust`, identifier `com.xreejal.compose.dev`).

## Prerequisites

- Node `26.14.0`
- `pnpm` (`12.26.0`)
- Xcode Command Line Tools
- Rust `1.95.0`

## Quick start

```sh
pnpm install --frozen-lockfile
./"Compose Rust.command"
```

The desktop launcher starts the isolated local server (`127.0.0.1:59914`) and web client (`127.0.0.1:51874`), pairs automatically via a one-time token, and stops managed services on quit (`⌘Q`).

For manual development:

```sh
# Start services
cargo +1.95.0 run --locked --manifest-path crates/compose-dev/Cargo.toml

# Start desktop shell against the running server
cargo +1.95.0 run --locked --manifest-path apps/desktop-rust/Cargo.toml -- --external-server
```

## Verify

```sh
pnpm test:rust
pnpm build:rust
pnpm check
```

## License

Source code is licensed under the [MIT License](./LICENSE).
