import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { resolveLayout } from "./lib/layout.mjs";
import { systemdInstallCommands, systemdUnits, windowsPlan, windowsTaskFileBytes } from "./lib/service-plan.mjs";

/**
 * Installs, inspects and removes the OS integration of the installation:
 * the app at boot, a 5-minute watchdog and a daily backup.
 *
 *   node tools/service.mjs install [--dry-run]
 *   node tools/service.mjs status
 *   node tools/service.mjs uninstall
 *
 * Windows: Task Scheduler from XML definitions written under data/tasks
 * (needs an elevated shell). Linux: systemd unit files are written under
 * data/systemd and the `sudo` commands are printed — the installer never
 * elevates silently.
 */
function run(step) {
  const result = spawnSync(step.command, step.args, { windowsHide: true, stdio: "ignore" });
  if (result.error) return { ok: false, error: result.error.message };
  return { ok: result.status === 0, status: result.status };
}

/**
 * The Node shipped in the package (`runtime/node`), so the service does not
 * depend on whichever Node ran the installer; the current one otherwise.
 */
function bundledNode(appDir) {
  const candidate = join(appDir, "runtime", "node", process.platform === "win32" ? "node.exe" : "node");
  return existsSync(candidate) ? candidate : process.execPath;
}

export function plan(layout) {
  const nodeExe = bundledNode(layout.appDir);
  const startScript = join(layout.appDir, "tools", "start.mjs");
  const watchdogScript = join(layout.appDir, "tools", "watchdog.mjs");
  const backupScript = join(layout.appDir, "tools", "backup.mjs");
  if (process.platform === "win32") {
    return windowsPlan({ nodeExe, startScript, watchdogScript, backupScript, appDir: layout.appDir, tasksDir: join(layout.dataDir, "tasks") });
  }
  const units = systemdUnits({
    nodeExe,
    startScript,
    backupScript,
    appDir: layout.appDir,
    dataDir: layout.dataDir,
    slug: process.env.SHOP_SLUG ?? "barbearia",
  });
  const filesDir = join(layout.dataDir, "systemd");
  return { ...units, filesDir, installCommands: systemdInstallCommands({ filesDir }) };
}

/** Writes the task definitions (Windows) or unit files (Linux) the plan refers to. */
export function writeServiceFiles(servicePlan) {
  if (servicePlan.platform === "win32") {
    mkdirSync(servicePlan.tasksDir, { recursive: true });
    for (const task of servicePlan.tasks) writeFileSync(task.xmlFile, windowsTaskFileBytes(task.xml));
    return;
  }
  mkdirSync(servicePlan.filesDir, { recursive: true });
  for (const [name, content] of Object.entries(servicePlan.files)) {
    writeFileSync(join(servicePlan.filesDir, name), content, { encoding: "utf8" });
  }
}

/** Creates the Windows tasks; returns the names that failed (usually: shell not elevated). */
export function createWindowsTasks(servicePlan) {
  writeServiceFiles(servicePlan);
  return servicePlan.tasks.map((task) => ({ name: task.name, ...run(task.create) }));
}

async function main() {
  const layout = resolveLayout();
  const command = process.argv[2] ?? "status";
  const dryRun = process.argv.includes("--dry-run");
  const servicePlan = plan(layout);

  if (command === "status") {
    if (servicePlan.platform === "win32") {
      const tasks = servicePlan.tasks.map((task) => ({ name: task.name, registered: run(task.query).ok }));
      return console.log(JSON.stringify({ platform: "win32", tasks }, null, 2));
    }
    return console.log(JSON.stringify({ platform: servicePlan.platform, files: Object.keys(servicePlan.files), install: servicePlan.installCommands }, null, 2));
  }

  if (command === "uninstall") {
    if (servicePlan.platform === "win32") {
      const results = servicePlan.tasks.map((task) => ({ name: task.name, ...run(task.delete) }));
      return console.log(JSON.stringify({ removed: results }, null, 2));
    }
    return console.log(
      [
        "sudo systemctl disable --now barbearia-backup.timer barbearia-web.service",
        "sudo rm -f /etc/systemd/system/barbearia-web.service /etc/systemd/system/barbearia-backup.service /etc/systemd/system/barbearia-backup.timer",
        "sudo systemctl daemon-reload",
      ].join("\n"),
    );
  }

  if (command !== "install") throw new Error(`Comando desconhecido: ${command}`);

  if (servicePlan.platform === "win32") {
    if (dryRun) return console.log(JSON.stringify(servicePlan, null, 2));
    const results = createWindowsTasks(servicePlan);
    console.log(JSON.stringify({ tasks: results }, null, 2));
    if (results.some((item) => !item.ok)) {
      console.error("Não foi possível criar todas as tarefas. Abra um PowerShell como Administrador e repita `node tools/service.mjs install`.");
      process.exitCode = 1;
    }
    return;
  }

  writeServiceFiles(servicePlan);
  console.log(JSON.stringify({ platform: servicePlan.platform, filesDir: servicePlan.filesDir, files: Object.keys(servicePlan.files) }, null, 2));
  console.log("\nRode estes comandos (uma vez) para ativar o serviço:\n");
  console.log(servicePlan.installCommands.join("\n"));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
