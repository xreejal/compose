#!/usr/bin/env node
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Logger from "effect/Logger";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as PlatformError from "effect/PlatformError";
import * as Schema from "effect/Schema";
import { Command, Flag } from "effect/cli";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import * as HostProcess from "@compose/shared/HostProcess";
import { fromYaml } from "@compose/shared/schemaYaml";
import { resolveSpawnCommand } from "@compose/shared/shell";
import rootPackageJson from "../package.json" with { type: "json" };
import serverPackageJson from "../apps/server/package.json" with { type: "json" };
import { selectCliRuntimeExternalDependencies } from "./lib/cli-external-packages.ts";
import { resolveCatalogDependencies } from "./lib/resolve-catalog.ts";

const BuildArch = Schema.Literals(["arm64", "x64"]);
type BuildArch = typeof BuildArch.Type;

const WorkspaceConfig = Schema.Struct({
  catalog: Schema.optional(Schema.Record(Schema.String, Schema.String)),
  overrides: Schema.optional(Schema.Record(Schema.String, Schema.String)),
  patchedDependencies: Schema.optional(Schema.Record(Schema.String, Schema.String)),
  allowBuilds: Schema.optional(Schema.Record(Schema.String, Schema.Boolean)),
});
const decodeWorkspaceConfig = Schema.decodeEffect(fromYaml(WorkspaceConfig));
const encodeJsonString = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));
const StageWorkspaceConfig = Schema.Struct({
  enableGlobalVirtualStore: Schema.optional(Schema.Boolean),
  supportedArchitectures: Schema.Struct({
    os: Schema.Array(Schema.String),
    cpu: Schema.Array(Schema.String),
  }),
  allowBuilds: Schema.optional(Schema.Record(Schema.String, Schema.Boolean)),
  patchedDependencies: Schema.optional(Schema.Record(Schema.String, Schema.String)),
  overrides: Schema.optional(Schema.Record(Schema.String, Schema.String)),
  nodeLinker: Schema.optional(Schema.Literals(["hoisted"])),
});
const encodeStageWorkspaceConfig = Schema.encodeEffect(fromYaml(StageWorkspaceConfig));

const MacSignIdentityConfig = Config.String("COMPOSE_MAC_SIGN_IDENTITY").pipe(Config.option);

const RepoRoot = Effect.service(Path.Path).pipe(
  Effect.flatMap((path) => path.fromFileUrl(new URL("..", import.meta.url))),
);

class MacReleaseError extends Schema.TaggedError<MacReleaseError>()("MacReleaseError", {
  messageText: Schema.String,
}) {
  override get message(): string {
    return this.messageText;
  }
}

const runCommand = Effect.fn("runCommand")(function* (
  command: ChildProcess.Command,
  label: string,
) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const child = yield* spawner.spawn(
    ChildProcess.isStandardCommand(command)
      ? ChildProcess.make(command.command, command.args, {
          ...command.options,
          stdout: "inherit",
          stderr: "inherit",
        })
      : command,
  );
  const exitCode = Number(yield* child.exitCode);
  if (exitCode !== 0) {
    return yield* new MacReleaseError({
      messageText: `${label} exited with code ${exitCode}.`,
    });
  }
});

function rustTargetForArch(arch: BuildArch): string {
  return arch === "arm64" ? "aarch64-apple-darwin" : "x86_64-apple-darwin";
}

function getPatchedDependencyPackageName(patchKey: string): string {
  const versionSeparator = patchKey.lastIndexOf("@");
  return versionSeparator > 0 ? patchKey.slice(0, versionSeparator) : patchKey;
}

const removeNestedBinDirectories = Effect.fn("removeNestedBinDirectories")(function* (
  fs: FileSystem.FileSystem,
  path: Path.Path,
  root: string,
): Effect.fn.Return<void, PlatformError.PlatformError> {
  const entries = yield* fs.readDirectoryEntries(root).pipe(Effect.orElseSucceed(() => []));
  for (const { name: entry, type } of entries) {
    const child = path.join(root, entry);
    if (entry === ".bin") {
      yield* fs.remove(child, { recursive: true, force: true });
      continue;
    }
    const kind =
      type === "Unknown"
        ? yield* fs.lstat(child).pipe(
            Effect.map((info) => info.type),
            Effect.orElseSucceed(() => undefined),
          )
        : type;
    if (kind === "Directory") {
      yield* removeNestedBinDirectories(fs, path, child);
    }
  }
});

const pruneOnnxBindings = Effect.fn("pruneOnnxBindings")(function* (
  stageDir: string,
  arch: BuildArch,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const binDir = path.join(stageDir, "node_modules/onnxruntime-node/bin/napi-v6");
  if (!(yield* fs.exists(binDir))) return;

  for (const system of yield* fs.readDirectory(binDir)) {
    const sysDir = path.join(binDir, system);
    if (system !== "darwin") {
      yield* fs.remove(sysDir, { recursive: true, force: true });
      continue;
    }
    for (const machine of yield* fs.readDirectory(sysDir)) {
      const machineDir = path.join(sysDir, machine);
      if (machine !== arch) {
        yield* fs.remove(machineDir, { recursive: true, force: true });
        continue;
      }
      const library = path.join(machineDir, "libonnxruntime.1.dylib");
      if ((yield* fs.exists(library)) && (yield* fs.realPath(library)) === library) {
        for (const file of yield* fs.readDirectory(machineDir)) {
          if (/^libonnxruntime\.1\.\d+\.\d+\.dylib$/.test(file)) {
            yield* fs.remove(path.join(machineDir, file), { force: true });
          }
        }
      }
    }
  }
});

const stageRuntimeExternals = Effect.fn("stageRuntimeExternals")(function* (input: {
  readonly repoRoot: string;
  readonly stageDir: string;
  readonly arch: BuildArch;
  readonly version: string;
}) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const workspace = yield* decodeWorkspaceConfig(
    yield* fs.readFileString(path.join(input.repoRoot, "pnpm-workspace.yaml")),
  );
  const catalog = workspace.catalog ?? {};
  const serverDependencies = resolveCatalogDependencies(
    serverPackageJson.dependencies,
    catalog,
    "apps/server",
  );
  const fffNodeVersion = serverDependencies["@ff-labs/fff-node"];
  if (fffNodeVersion === undefined) {
    return yield* new MacReleaseError({
      messageText: "Missing @ff-labs/fff-node dependency in apps/server/package.json.",
    });
  }
  const dependencies = {
    ...selectCliRuntimeExternalDependencies(serverDependencies),
    [`@ff-labs/fff-bin-darwin-${input.arch}`]: fffNodeVersion,
  };
  const patchedDependencies = Object.fromEntries(
    Object.entries(workspace.patchedDependencies ?? {}).filter(([patchKey]) =>
      Object.hasOwn(dependencies, getPatchedDependencyPackageName(patchKey)),
    ),
  );

  yield* fs.writeFileString(
    path.join(input.stageDir, "package.json"),
    `${yield* encodeJsonString({
      name: "compose-runtime",
      version: input.version,
      private: true,
      packageManager: rootPackageJson.packageManager,
      dependencies,
    })}\n`,
  );
  yield* fs.writeFileString(
    path.join(input.stageDir, "pnpm-workspace.yaml"),
    yield* encodeStageWorkspaceConfig({
      enableGlobalVirtualStore: false,
      supportedArchitectures: {
        os: ["darwin"],
        cpu: [input.arch],
      },
      ...(workspace.allowBuilds ? { allowBuilds: workspace.allowBuilds } : {}),
      ...(Object.keys(patchedDependencies).length > 0 ? { patchedDependencies } : {}),
      overrides: resolveCatalogDependencies(workspace.overrides ?? {}, catalog, "apps/server"),
      nodeLinker: "hoisted",
    }),
  );
  if (Object.keys(patchedDependencies).length > 0) {
    yield* fs.copy(path.join(input.repoRoot, "patches"), path.join(input.stageDir, "patches"));
  }

  const install = yield* resolveSpawnCommand("vp", ["install", "--prod", "--prefer-offline"]);
  yield* runCommand(
    ChildProcess.make(install.command, install.args, {
      cwd: input.stageDir,
      shell: install.shell,
    }),
    "vp install --prod (runtime externals)",
  );

  yield* pruneOnnxBindings(input.stageDir, input.arch);
  const prebuildsDir = path.join(input.stageDir, "node_modules/node-pty/prebuilds");
  const keepKey = `darwin-${input.arch}`;
  const foreignPrebuilds = (yield* fs
    .readDirectory(prebuildsDir)
    .pipe(Effect.orElseSucceed((): ReadonlyArray<string> => []))).filter(
    (entry) => entry !== keepKey,
  );
  for (const entry of [
    "package.json",
    "pnpm-workspace.yaml",
    "pnpm-lock.yaml",
    "patches",
    "node_modules/.pnpm",
    "node_modules/.modules.yaml",
    "node_modules/.pnpm-workspace-state-v1.json",
    "node_modules/.bin",
    ...foreignPrebuilds.map((entry) => `node_modules/node-pty/prebuilds/${entry}`),
  ]) {
    yield* fs.remove(path.join(input.stageDir, entry), { recursive: true, force: true });
  }
  yield* removeNestedBinDirectories(fs, path, path.join(input.stageDir, "node_modules"));
});

const buildIcns = Effect.fn("buildIcns")(function* (
  sourcePng: string,
  targetIcns: string,
  workDir: string,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const iconsetDir = path.join(workDir, "compose.iconset");
  yield* fs.makeDirectory(iconsetDir, { recursive: true });

  const sizes: ReadonlyArray<readonly [number, string]> = [
    [16, "icon_16x16.png"],
    [32, "icon_16x16@2x.png"],
    [32, "icon_32x32.png"],
    [64, "icon_32x32@2x.png"],
    [128, "icon_128x128.png"],
    [256, "icon_128x128@2x.png"],
    [256, "icon_256x256.png"],
    [512, "icon_256x256@2x.png"],
    [512, "icon_512x512.png"],
    [1024, "icon_512x512@2x.png"],
  ];

  for (const [pixels, filename] of sizes) {
    yield* runCommand(
      ChildProcess.make("sips", [
        "-z",
        String(pixels),
        String(pixels),
        sourcePng,
        "--out",
        path.join(iconsetDir, filename),
      ]),
      `sips ${filename}`,
    );
  }

  yield* runCommand(
    ChildProcess.make("iconutil", ["-c", "icns", iconsetDir, "-o", targetIcns]),
    "iconutil",
  );
});

function buildInfoPlist(version: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>en</string>
  <key>CFBundleDisplayName</key>
  <string>compose</string>
  <key>CFBundleExecutable</key>
  <string>compose</string>
  <key>CFBundleIconFile</key>
  <string>compose</string>
  <key>CFBundleIdentifier</key>
  <string>com.xreejal.compose</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleName</key>
  <string>compose</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>${version}</string>
  <key>CFBundleVersion</key>
  <string>${version}</string>
  <key>LSMinimumSystemVersion</key>
  <string>13.0</string>
  <key>NSHighResolutionCapable</key>
  <true/>
  <key>NSSupportsAutomaticGraphicsSwitching</key>
  <true/>
</dict>
</plist>
`;
}

const codesignTarget = Effect.fn("codesignTarget")(function* (input: {
  readonly target: string;
  readonly identity: string;
  readonly entitlements?: string;
}) {
  const args = [
    "--force",
    "--sign",
    input.identity,
    ...(input.identity === "-" ? [] : ["--options", "runtime", "--timestamp"]),
    ...(input.entitlements ? ["--entitlements", input.entitlements] : []),
    input.target,
  ];
  yield* runCommand(ChildProcess.make("codesign", args), `codesign ${input.target}`);
});

function createSanitizedReleaseEnv(version: string): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined) env[key] = value;
  }
  for (const key of [
    "VITE_HTTP_URL",
    "VITE_WS_URL",
    "VITE_DEV_SERVER_URL",
    "COMPOSE_DEV_ALLOWED_ORIGINS",
    "COMPOSE_DEV_AUTH_TOKEN",
    "COMPOSE_DESKTOP_DEV",
    "COMPOSE_DESKTOP_HOST_SCOPE",
    "COMPOSE_DESKTOP_PROTOCOL_REGISTRATION_MANAGED",
    "COMPOSE_DESKTOP_APP_USER_MODEL_ID",
    "COMPOSE_HOME",
    "COMPOSE_PORT",
    "COMPOSE_PORT_OFFSET",
    "NODE_PATH",
  ]) {
    delete env[key];
  }
  for (const key of Object.keys(env)) {
    if (key.startsWith("T3CODE_") || key.startsWith("T3_")) {
      delete env[key];
    }
  }
  env.NODE_ENV = "production";
  env.APP_VERSION = version;
  return env;
}

const buildMacRelease = Effect.fn("buildMacRelease")(function* (options: {
  readonly arch: BuildArch;
  readonly version: string;
  readonly outputDir: string;
  readonly skipBuild: boolean;
  readonly keepApp: boolean;
}) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const repoRoot = yield* RepoRoot;
  const hostPlatform = yield* HostProcess.Platform;
  if (hostPlatform !== "darwin") {
    return yield* new MacReleaseError({
      messageText: "macOS DMG packaging must run on macOS.",
    });
  }

  const hostArch = yield* HostProcess.Architecture;
  const rustTarget = rustTargetForArch(options.arch);
  const cargoCmd = yield* resolveSpawnCommand("cargo", []);
  const vpCmd = yield* resolveSpawnCommand("vp", []);
  const releaseEnv = createSanitizedReleaseEnv(options.version);

  if (!options.skipBuild) {
    yield* Effect.log("[release-mac] Building web frontend...");
    yield* runCommand(
      ChildProcess.make(
        vpCmd.command,
        [...vpCmd.args, "run", "--filter", "@compose/web", "build"],
        {
          cwd: repoRoot,
          shell: vpCmd.shell,
          env: releaseEnv,
        },
      ),
      "vp run --filter @compose/web build",
    );

    yield* Effect.log("[release-mac] Building server bundle...");
    yield* runCommand(
      ChildProcess.make(vpCmd.command, [...vpCmd.args, "run", "--filter", "compose", "build"], {
        cwd: repoRoot,
        shell: vpCmd.shell,
        env: releaseEnv,
      }),
      "vp run --filter compose build",
    );

    yield* Effect.log("[release-mac] Building single-executable server...");
    const exeArgs = [
      "apps/server/scripts/cli.ts",
      "build-exe",
      ...(hostArch === options.arch ? [] : ["--target", `darwin-${options.arch}`]),
    ];
    yield* runCommand(
      ChildProcess.make(process.execPath, exeArgs, {
        cwd: repoRoot,
        env: releaseEnv,
      }),
      "node apps/server/scripts/cli.ts build-exe",
    );

    yield* Effect.log("[release-mac] Building Rust resource monitor...");
    yield* runCommand(
      ChildProcess.make(
        cargoCmd.command,
        [
          ...cargoCmd.args,
          "build",
          "--locked",
          "--release",
          "--target",
          rustTarget,
          "--manifest-path",
          "native/resource-monitor/Cargo.toml",
        ],
        { cwd: repoRoot, shell: cargoCmd.shell },
      ),
      "cargo build resource-monitor",
    );

    yield* Effect.log("[release-mac] Building Rust Tauri desktop shell...");
    yield* runCommand(
      ChildProcess.make(
        cargoCmd.command,
        [
          ...cargoCmd.args,
          "build",
          "--locked",
          "--release",
          "--target",
          rustTarget,
          "--manifest-path",
          "apps/desktop-rust/Cargo.toml",
        ],
        { cwd: repoRoot, shell: cargoCmd.shell },
      ),
      "cargo build compose-desktop-rust",
    );
  }

  const desktopBin = path.join(
    repoRoot,
    "apps/desktop-rust/target",
    rustTarget,
    "release/compose-desktop-rust",
  );
  const resourceMonitorBin = path.join(
    repoRoot,
    "native/resource-monitor/target",
    rustTarget,
    "release/compose-resource-monitor",
  );
  const suffixedServerBin = path.join(
    repoRoot,
    "apps/server/dist-exe",
    `compose-darwin-${options.arch}`,
  );
  const plainServerBin = path.join(repoRoot, "apps/server/dist-exe/compose");
  const serverBin = (yield* fs.exists(suffixedServerBin)) ? suffixedServerBin : plainServerBin;
  const webClientDir = path.join(repoRoot, "apps/server/dist/client");

  for (const required of [
    desktopBin,
    resourceMonitorBin,
    serverBin,
    path.join(webClientDir, "index.html"),
  ]) {
    if (!(yield* fs.exists(required))) {
      return yield* new MacReleaseError({
        messageText: `Missing build artifact: ${required}`,
      });
    }
  }

  const stageRoot = yield* fs.makeTempDirectoryScoped({ prefix: "compose-mac-dmg-" });
  const dmgRoot = path.join(stageRoot, "dmg-root");
  const appDir = path.join(dmgRoot, "compose.app");
  const contentsDir = path.join(appDir, "Contents");
  const macOsDir = path.join(contentsDir, "MacOS");
  const resourcesDir = path.join(contentsDir, "Resources");
  const serverResourcesDir = path.join(resourcesDir, "server");
  const resourceMonitorDir = path.join(serverResourcesDir, "resource-monitor");
  const clientResourcesDir = path.join(serverResourcesDir, "client");

  yield* fs.makeDirectory(macOsDir, { recursive: true });
  yield* fs.makeDirectory(resourceMonitorDir, { recursive: true });

  const bundledDesktopBin = path.join(macOsDir, "compose");
  yield* fs.copyFile(desktopBin, bundledDesktopBin);
  yield* fs.chmod(bundledDesktopBin, 0o755);

  yield* fs.writeFileString(path.join(contentsDir, "Info.plist"), buildInfoPlist(options.version));
  yield* buildIcns(
    path.join(repoRoot, "assets/prod/compose-quill.png"),
    path.join(resourcesDir, "compose.icns"),
    stageRoot,
  );

  const bundledServerBin = path.join(serverResourcesDir, "compose");
  yield* fs.copyFile(serverBin, bundledServerBin);
  yield* fs.chmod(bundledServerBin, 0o755);

  const bundledResourceMonitor = path.join(resourceMonitorDir, "compose-resource-monitor");
  yield* fs.copyFile(resourceMonitorBin, bundledResourceMonitor);
  yield* fs.chmod(bundledResourceMonitor, 0o755);

  yield* fs.copy(webClientDir, clientResourcesDir);
  for (const entry of yield* fs.readDirectory(clientResourcesDir, { recursive: true })) {
    if (entry.endsWith(".map")) {
      yield* fs.remove(path.join(clientResourcesDir, entry), { force: true });
      continue;
    }
    if (entry.endsWith(".js") || entry.endsWith(".mjs")) {
      const content = yield* fs.readFileString(path.join(clientResourcesDir, entry));
      if (/VITE_HTTP_URL:`https?:|VITE_WS_URL:`wss?:|VITE_DEV_SERVER_URL:`https?:/.test(content)) {
        return yield* new MacReleaseError({
          messageText: `Refusing release bundle with baked dev URL in ${entry}`,
        });
      }
    }
  }

  yield* stageRuntimeExternals({
    repoRoot,
    stageDir: serverResourcesDir,
    arch: options.arch,
    version: options.version,
  });

  const signIdentity = Option.getOrUndefined(yield* MacSignIdentityConfig)?.trim() || "-";
  const serverEntitlements = path.join(repoRoot, "apps/server/resources/cli-entitlements.plist");
  const nativeLibraries = (yield* fs.readDirectory(serverResourcesDir, { recursive: true }))
    .filter(
      (entry) =>
        entry.endsWith(".node") || entry.endsWith(".dylib") || entry.endsWith("spawn-helper"),
    )
    .map((entry) => path.join(serverResourcesDir, entry));

  for (const lib of [...nativeLibraries, bundledResourceMonitor]) {
    yield* codesignTarget({ target: lib, identity: signIdentity });
  }
  yield* codesignTarget({
    target: bundledServerBin,
    identity: signIdentity,
    entitlements: serverEntitlements,
  });
  yield* codesignTarget({ target: bundledDesktopBin, identity: signIdentity });
  yield* codesignTarget({ target: appDir, identity: signIdentity });

  yield* fs.symlink("/Applications", path.join(dmgRoot, "Applications"));

  const outputDir = path.resolve(repoRoot, options.outputDir);
  yield* fs.makeDirectory(outputDir, { recursive: true });
  if (options.keepApp) {
    const keptAppDir = path.join(outputDir, "compose.app");
    yield* fs.remove(keptAppDir, { recursive: true, force: true });
    yield* fs.copy(appDir, keptAppDir);
  }
  const dmgName = `compose-${options.version}-${options.arch}.dmg`;
  const dmgPath = path.join(outputDir, dmgName);
  yield* fs.remove(dmgPath, { force: true });

  yield* runCommand(
    ChildProcess.make("hdiutil", [
      "create",
      "-volname",
      `compose ${options.version}`,
      "-srcfolder",
      dmgRoot,
      "-ov",
      "-format",
      "UDZO",
      dmgPath,
    ]),
    "hdiutil create",
  );

  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const shaOutput = yield* spawner.string(
    ChildProcess.make("shasum", ["-a", "256", dmgName], { cwd: outputDir }),
  );
  yield* fs.writeFileString(`${dmgPath}.sha256`, shaOutput);

  yield* Effect.log(`[release-mac] Created ${dmgPath}`);
});

const buildMacReleaseCli = Command.make("build-mac-release", {
  arch: Flag.Literals("arch", ["arm64", "x64"] as const).pipe(Flag.withDefault("arm64")),
  version: Flag.String("version").pipe(Flag.withDefault("0.1.0")),
  outputDir: Flag.String("output-dir").pipe(Flag.withDefault("release")),
  skipBuild: Flag.Boolean("skip-build").pipe(Flag.withDefault(false)),
  keepApp: Flag.Boolean("keep-app").pipe(Flag.withDefault(false)),
}).pipe(Command.withHandler((options) => buildMacRelease(options).pipe(Effect.scoped)));

Command.run(buildMacReleaseCli, { version: "0.1.0" }).pipe(
  Effect.provide(Layer.mergeAll(Logger.layer([Logger.consolePretty()]), NodeServices.layer)),
  NodeRuntime.runMain,
);
