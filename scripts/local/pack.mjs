import { cp, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

/**
 * Builds the folder that is copied to the shop's machine:
 *
 *   npm run build
 *   npm run local:pack -- --out dist
 *
 * `dist/` is self-contained: server.js, .next/, node_modules/ (standalone),
 * drizzle/ (migrations), tools/ (db, backup, restore) and public/ when present.
 */
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? fallback : process.argv[index + 1];
}

async function directorySize(path) {
  let total = 0;
  const entries = await import("node:fs/promises").then((fs) => fs.readdir(path, { recursive: true, withFileTypes: true }));
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    total += (await stat(join(entry.parentPath, entry.name))).size;
  }
  return total;
}

async function main() {
  const source = join(root, ".next", "standalone");
  if (!existsSync(join(source, "server.js"))) {
    throw new Error("Build standalone ausente. Rode `npm run build` antes de empacotar.");
  }
  if (!existsSync(join(root, ".next", "static"))) throw new Error("Build sem .next/static");

  const out = resolve(arg("out", join(root, "dist")));
  if (out === root) throw new Error("A saída não pode ser a raiz do projeto");
  await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });

  // Application (Next standalone)
  await cp(source, out, { recursive: true });

  // Static assets and public files are not part of the standalone folder.
  await cp(join(root, ".next", "static"), join(out, ".next", "static"), { recursive: true });
  if (existsSync(join(root, "public"))) await cp(join(root, "public"), join(out, "public"), { recursive: true });

  // Migrations applied by tools/db.mjs and used as the backup reference.
  await cp(join(root, "drizzle"), join(out, "drizzle"), { recursive: true });

  // Local tools, shipped as plain ESM so they run with the bundled Node.
  await cp(join(root, "scripts", "local"), join(out, "tools"), {
    recursive: true,
    filter: (path) => !path.endsWith("pack.mjs"),
  });

  const pkg = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
  const version = {
    name: pkg.name,
    version: pkg.version,
    builtAt: new Date().toISOString(),
  };
  await writeFile(join(out, "VERSION.json"), `${JSON.stringify(version, null, 2)}\n`);

  const required = ["server.js", join(".next", "static"), "drizzle", join("tools", "db.mjs"), join("tools", "migrate.mjs")];
  for (const item of required) {
    if (!existsSync(join(out, item))) throw new Error(`Pacote incompleto: falta ${item}`);
  }

  const size = await directorySize(out);
  console.log(JSON.stringify({ out, version: version.version, sizeMB: Math.round((size / 1024 / 1024) * 10) / 10 }, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
