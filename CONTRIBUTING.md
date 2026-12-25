# Contributing

Thank you for your interest in contributing to **compose**!

Bug reports, documentation improvements, and focused pull requests are welcome. Please open an issue or start a discussion before taking on large changes so we can align on direction.

## Prerequisites

- Node `26.14.0`
- `pnpm` (`12.26.0`) / Vite+ (`vp`)
- Rust `1.95.0`
- Xcode Command Line Tools (macOS)

## Local development

```sh
pnpm install --frozen-lockfile
./"Compose Rust.command"
```

See [RUST.md](./RUST.md) for manual two-terminal debugging and Rust target details.

## Verification

Before opening a pull request, run the checks relevant to your change:

```sh
pnpm check
pnpm test:rust
pnpm build:rust
```

Keep each pull request scoped to a single problem and describe how you verified the change.

## Community & Licensing

- Participation is governed by our [Code of Conduct](./CODE_OF_CONDUCT.md).
- Source code is licensed under the [MIT License](./LICENSE). That license covers source code only and grants no rights to upstream trademarks or artwork. See [TRADEMARK.md](./TRADEMARK.md).
