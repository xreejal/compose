<p align="center">
  <img src="./assets/prod/compose-quill.png" width="96" height="96" alt="compose icon" />
</p>

<h1 align="center">compose</h1>

<p align="center">A quiet, notebook-inspired macOS desktop workspace for coding agents, built with Tauri and Rust.</p>

## Overview Video

https://github.com/user-attachments/assets/d23eee10-56fd-482d-8362-337b4bcf8a19

## Highlights

- **Writing-desk aesthetic** — warm near-black canvas, faint paper grain, soft serif typography, handwritten timestamps, and calm monochrome controls.
- **Quiet mode & evening warmth** — surrounding chrome gently fades while you type, and colors shift warmer at night.
- **Default dark & light toggle** — minimal Cursor-style settings locked to compose's dark and light appearances.
- **Single-team isolated memory** — run coordinated agent hierarchies per project with strict project-isolated persistent memory, Org chart, and Chat log views.
- **Citations & keyboard-first editing** — `⌘L` cites selected text straight into the composer; built-in diffs, code editor, file tree, and terminal stay one shortcut away.
- **Tauri + Rust shell** — native macOS window (`com.xreejal.compose`) with isolated profile storage under `~/.compose-rust`.

## Install (macOS Apple Silicon)

1. Download the latest `compose-*-arm64.dmg` from [Releases](https://github.com/xreejal/compose/releases).
2. Open the DMG and drag **compose** into **Applications**.
3. Open **compose** from **Applications**. This beta isn’t notarized by Apple.
4. If macOS says it can’t verify the developer, click **Done**. Only continue if you trust the download.
5. Go to **System Settings → Privacy & Security**, scroll to **Security**, click **Open Anyway** next to compose, and confirm when prompted.

**Terminal alternative** for a trusted download only. This removes the quarantine flag from the installed app. Run it once, then open **compose** again.

```sh
xattr -d com.apple.quarantine /Applications/compose.app
```

If macOS reports malware or a damaged app, stop. See [Apple’s security guidance](https://support.apple.com/en-us/102445).

## Building & running from source

Prerequisites:

- Node `26.14.0`
- `pnpm` (`12.26.0`) / Vite+ (`vp`)
- Rust `1.95.0` (pinned in [rust-toolchain.toml](./rust-toolchain.toml))
- Xcode Command Line Tools (macOS)

```sh
pnpm install --frozen-lockfile
./"Compose Rust.command"
```

Building the macOS installer requires Swift and Python 3 with venv. The packaging script installs dmgbuild in a temporary virtual environment.

```sh
./scripts/package-compose-mac.sh arm64 0.1.2
```

See [RUST.md](./RUST.md) for manual two-terminal debugging and architecture notes.

## Verify

```sh
pnpm test:rust
pnpm build:rust
pnpm fmt:check
```

## Contributing & License

- See [CONTRIBUTING.md](./CONTRIBUTING.md) and [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md).
- Report security issues privately via [GitHub Security Advisories](https://github.com/xreejal/compose/security/advisories/new) (see [SECURITY.md](./SECURITY.md)).
- Source code is licensed under the [MIT License](./LICENSE). Artwork and trademarks are covered separately in [TRADEMARK.md](./TRADEMARK.md).
