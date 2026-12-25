#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="$HOME/.local/share/vite-plus/js_runtime/node/26.14.0/bin:$HOME/.local/share/vite-plus/bin:$HOME/.cargo/bin:$PATH"
exec cargo +1.95.0 run --locked --manifest-path apps/desktop-rust/Cargo.toml
