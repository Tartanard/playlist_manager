/**
 * Prepares what the application embeds, in desktop/build/ (run it on the system the application is for:
 * the yt-dlp and ffmpeg binaries are those of the machine that runs it).
 *
 *   build/frontend  Next.js standalone server
 *   build/backend   the API with its production dependencies
 *   build/bin       yt-dlp, ffmpeg, ffprobe
 */
import { spawnSync } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const desktop = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const root = path.resolve(desktop, "..");
const build = path.join(desktop, "build");
const windows = process.platform === "win32";

function run(command, args, options = {}) {
  console.log(`\n$ ${command} ${args.join(" ")}`);
  // shell: npm and npx are .cmd files on Windows
  const result = spawnSync(command, args, { stdio: "inherit", shell: windows, ...options });
  if (result.status !== 0) throw new Error(`"${command} ${args.join(" ")}" failed`);
}

/** No secret of the developer's machine goes into the application */
function removeEnvFiles(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true, recursive: true })) {
    if (entry.isFile() && /^\.env(\.|$)/.test(entry.name) && entry.name !== ".env.example") {
      rmSync(path.join(entry.parentPath, entry.name));
    }
  }
}

rmSync(build, { recursive: true, force: true });
mkdirSync(build, { recursive: true });

// --- frontend
const frontend = path.join(root, "frontend");
if (!existsSync(path.join(frontend, "node_modules"))) run("npm", ["ci"], { cwd: frontend });
// the routes are evaluated during the build and want a secret: a dummy one, not kept
run("npm", ["run", "build"], {
  cwd: frontend,
  env: { ...process.env, NEXT_OUTPUT: "standalone", NEXTAUTH_SECRET: "build-only", NEXT_TELEMETRY_DISABLED: "1" },
});
const standalone = path.join(frontend, ".next", "standalone");
// server.js is at the top, or in a sub-folder when Next.js takes a parent folder as the root of the project
const serverDir = [standalone, path.join(standalone, "frontend")].find((dir) => existsSync(path.join(dir, "server.js")));
if (!serverDir) throw new Error("server.js not found in .next/standalone");
cpSync(standalone, path.join(build, "frontend"), { recursive: true });
const target = path.join(build, "frontend", path.relative(standalone, serverDir));
cpSync(path.join(frontend, ".next", "static"), path.join(target, ".next", "static"), { recursive: true });
if (existsSync(path.join(frontend, "public"))) cpSync(path.join(frontend, "public"), path.join(target, "public"), { recursive: true });
removeEnvFiles(path.join(build, "frontend"));
// where the application finds server.js, relative to build/
writeFileSync(
  path.join(build, "manifest.json"),
  JSON.stringify({ frontendDir: path.relative(build, target).split(path.sep).join("/") }),
);

// --- backend
const backend = path.join(build, "backend");
mkdirSync(backend);
cpSync(path.join(root, "backend", "src"), path.join(backend, "src"), { recursive: true });
for (const file of ["package.json", "package-lock.json"]) cpSync(path.join(root, "backend", file), path.join(backend, file));
// --ignore-scripts: better-sqlite3 would compile itself (node-gyp, Visual Studio on Windows) although it ships
// Node-API binaries for every platform, which run on the Node of Electron as they are
run("npm", ["ci", "--omit=dev", "--ignore-scripts"], { cwd: backend });

// --- bin
const bin = path.join(build, "bin");
mkdirSync(bin);
const exe = windows ? ".exe" : "";
cpSync(require("ffmpeg-static"), path.join(bin, `ffmpeg${exe}`));
cpSync(require("ffprobe-static").path, path.join(bin, `ffprobe${exe}`));
const ytdlpAsset = { win32: "yt-dlp.exe", linux: "yt-dlp_linux", darwin: "yt-dlp_macos" }[process.platform];
if (!ytdlpAsset) throw new Error(`No yt-dlp build for ${process.platform}`);
console.log(`\nDownloading ${ytdlpAsset}`);
const response = await fetch(`https://github.com/yt-dlp/yt-dlp/releases/latest/download/${ytdlpAsset}`);
if (!response.ok) throw new Error(`yt-dlp download failed: HTTP ${response.status}`);
writeFileSync(path.join(bin, `yt-dlp${exe}`), Buffer.from(await response.arrayBuffer()));
for (const name of readdirSync(bin)) chmodSync(path.join(bin, name), 0o755);

console.log(`\nStaged in ${build}`);
