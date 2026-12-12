/**
 * Plan of the OS integration of one installation: the app itself, a watchdog
 * that restarts it, and a daily backup. Pure so the commands and unit files
 * are reviewed in tests instead of being discovered on a shop's machine.
 *
 * Windows: Task Scheduler (a Node process is not a Windows service, and using
 * `sc create` on one would fail to start). Linux: systemd, whose Restart=always
 * is the watchdog.
 */

export const TASK_NAMES = {
  app: "BarbeariaWeb",
  watchdog: "BarbeariaWebWatchdog",
  backup: "BarbeariaWebBackup",
};

const quote = (value) => `"${value}"`;

function windowsTask({ name, command, schedule, runAs = "SYSTEM" }) {
  const create = {
    command: "schtasks.exe",
    args: ["/Create", "/TN", name, "/TR", command, ...schedule, "/RU", runAs, "/RL", "HIGHEST", "/F"],
  };
  return {
    name,
    create,
    run: { command: "schtasks.exe", args: ["/Run", "/TN", name] },
    end: { command: "schtasks.exe", args: ["/End", "/TN", name] },
    delete: { command: "schtasks.exe", args: ["/Delete", "/TN", name, "/F"] },
    query: { command: "schtasks.exe", args: ["/Query", "/TN", name, "/FO", "LIST"] },
  };
}

/**
 * `nodeExe` and `startScript` are absolute paths with spaces on most Windows
 * machines, so every path is quoted inside /TR.
 */
export function windowsPlan({ nodeExe, startScript, watchdogScript, backupScript }) {
  const app = windowsTask({
    name: TASK_NAMES.app,
    command: `${quote(nodeExe)} ${quote(startScript)}`,
    schedule: ["/SC", "ONSTART", "/DELAY", "0001:00"],
  });
  const watchdog = windowsTask({
    name: TASK_NAMES.watchdog,
    command: `${quote(nodeExe)} ${quote(watchdogScript)}`,
    schedule: ["/SC", "MINUTE", "/MO", "5"],
  });
  const backup = windowsTask({
    name: TASK_NAMES.backup,
    command: `${quote(nodeExe)} ${quote(backupScript)}`,
    schedule: ["/SC", "DAILY", "/ST", "03:00"],
  });
  return { platform: "win32", tasks: [app, watchdog, backup] };
}

function unit({ description, execStart, extraService = [], wants = [] }) {
  return [
    "[Unit]",
    `Description=${description}`,
    "After=network-online.target",
    "Wants=network-online.target",
    ...wants,
    "",
    "[Service]",
    "Type=simple",
    "WorkingDirectory=@APP_DIR@",
    "EnvironmentFile=@DATA_DIR@/app.env",
    `ExecStart=${execStart}`,
    "Restart=always",
    "RestartSec=5",
    "KillSignal=SIGTERM",
    "TimeoutStopSec=30",
    "NoNewPrivileges=true",
    ...extraService,
    "",
    "[Install]",
    "WantedBy=multi-user.target",
    "",
  ].join("\n");
}

export function systemdUnits({ nodeExe, startScript, backupScript, appDir, dataDir, slug }) {
  const service = unit({
    description: `Barbearia Web (${slug})`,
    execStart: `${quote(nodeExe)} ${quote(startScript)}`,
  })
    .replaceAll("@APP_DIR@", appDir)
    .replaceAll("@DATA_DIR@", dataDir);

  const backupService = [
    "[Unit]",
    "Description=Backup diario da Barbearia Web",
    "After=network-online.target",
    "",
    "[Service]",
    "Type=oneshot",
    "WorkingDirectory=@APP_DIR@",
    "EnvironmentFile=@DATA_DIR@/app.env",
    `ExecStart=${quote(nodeExe)} ${quote(backupScript)} --keep 30`,
    "NoNewPrivileges=true",
    "",
  ]
    .join("\n")
    .replaceAll("@APP_DIR@", appDir)
    .replaceAll("@DATA_DIR@", dataDir);

  const backupTimer = [
    "[Unit]",
    "Description=Backup diario as 03:00",
    "",
    "[Timer]",
    "OnCalendar=*-*-* 03:00:00",
    "Persistent=true",
    "RandomizedDelaySec=300",
    "",
    "[Install]",
    "WantedBy=timers.target",
    "",
  ].join("\n");

  return {
    platform: "linux",
    serviceName: "barbearia-web.service",
    backupName: "barbearia-backup.service",
    timerName: "barbearia-backup.timer",
    files: {
      "barbearia-web.service": service,
      "barbearia-backup.service": backupService,
      "barbearia-backup.timer": backupTimer,
    },
  };
}

/** Commands the installer runs with sudo; printed when it cannot elevate. */
export function systemdInstallCommands({ filesDir, sudo = "sudo" }) {
  return [
    `${sudo} cp ${filesDir}/barbearia-web.service /etc/systemd/system/barbearia-web.service`,
    `${sudo} cp ${filesDir}/barbearia-backup.service /etc/systemd/system/barbearia-backup.service`,
    `${sudo} cp ${filesDir}/barbearia-backup.timer /etc/systemd/system/barbearia-backup.timer`,
    `${sudo} systemctl daemon-reload`,
    `${sudo} systemctl enable --now barbearia-web.service`,
    `${sudo} systemctl enable --now barbearia-backup.timer`,
  ];
}
