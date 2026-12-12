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

const xmlEscape = (value) =>
  String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

/** Fixed start boundary: the schedule only needs a date in the past. */
const START_BOUNDARY = "2026-01-01";

const TRIGGERS = {
  boot: "<BootTrigger><Enabled>true</Enabled><Delay>PT1M</Delay></BootTrigger>",
  // Repetition without Duration repeats indefinitely.
  every5min: `<TimeTrigger><StartBoundary>${START_BOUNDARY}T00:00:00</StartBoundary><Enabled>true</Enabled><Repetition><Interval>PT5M</Interval><StopAtDurationEnd>false</StopAtDurationEnd></Repetition></TimeTrigger>`,
  daily3am: `<CalendarTrigger><StartBoundary>${START_BOUNDARY}T03:00:00</StartBoundary><Enabled>true</Enabled><ScheduleByDay><DaysInterval>1</DaysInterval></ScheduleByDay></CalendarTrigger>`,
};

/**
 * Task Scheduler definition. Created from XML because the `schtasks /Create`
 * switches keep the Windows defaults, which a shop's notebook cannot live
 * with: no start on battery, stop when unplugged, and every task killed after
 * 72 hours. Runs as SYSTEM (S-1-5-18), without a stored password.
 */
export function windowsTaskXml({ description, trigger, nodeExe, script, args = [], workingDirectory, timeLimit, restartOnFailure = false }) {
  const argumentsText = [quote(script), ...args].join(" ");
  return [
    '<?xml version="1.0" encoding="UTF-16"?>',
    '<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">',
    `  <RegistrationInfo><Description>${xmlEscape(description)}</Description></RegistrationInfo>`,
    `  <Triggers>${TRIGGERS[trigger]}</Triggers>`,
    '  <Principals><Principal id="Author"><UserId>S-1-5-18</UserId><RunLevel>HighestAvailable</RunLevel></Principal></Principals>',
    "  <Settings>",
    "    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>",
    "    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>",
    "    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>",
    "    <AllowHardTerminate>true</AllowHardTerminate>",
    "    <StartWhenAvailable>true</StartWhenAvailable>",
    "    <RunOnlyIfNetworkAvailable>false</RunOnlyIfNetworkAvailable>",
    "    <IdleSettings><StopOnIdleEnd>false</StopOnIdleEnd><RestartOnIdle>false</RestartOnIdle></IdleSettings>",
    "    <AllowStartOnDemand>true</AllowStartOnDemand>",
    "    <Enabled>true</Enabled>",
    "    <Hidden>false</Hidden>",
    "    <RunOnlyIfIdle>false</RunOnlyIfIdle>",
    "    <WakeToRun>false</WakeToRun>",
    `    <ExecutionTimeLimit>${timeLimit}</ExecutionTimeLimit>`,
    "    <Priority>7</Priority>",
    ...(restartOnFailure ? ["    <RestartOnFailure><Interval>PT1M</Interval><Count>999</Count></RestartOnFailure>"] : []),
    "  </Settings>",
    '  <Actions Context="Author">',
    "    <Exec>",
    `      <Command>${xmlEscape(nodeExe)}</Command>`,
    `      <Arguments>${xmlEscape(argumentsText)}</Arguments>`,
    `      <WorkingDirectory>${xmlEscape(workingDirectory)}</WorkingDirectory>`,
    "    </Exec>",
    "  </Actions>",
    "</Task>",
    "",
  ].join("\r\n");
}

function windowsTask({ name, xml, tasksDir }) {
  const xmlFile = `${tasksDir}\\${name}.xml`;
  return {
    name,
    xml,
    xmlFile,
    create: { command: "schtasks.exe", args: ["/Create", "/TN", name, "/XML", xmlFile, "/F"] },
    run: { command: "schtasks.exe", args: ["/Run", "/TN", name] },
    end: { command: "schtasks.exe", args: ["/End", "/TN", name] },
    delete: { command: "schtasks.exe", args: ["/Delete", "/TN", name, "/F"] },
    query: { command: "schtasks.exe", args: ["/Query", "/TN", name, "/FO", "LIST"] },
  };
}

/**
 * The app at boot (no time limit, restarted by Windows if it fails), the
 * watchdog every 5 minutes and the daily backup. The XML files are written
 * under `tasksDir` before `schtasks /Create /XML` reads them.
 */
export function windowsPlan({ nodeExe, startScript, watchdogScript, backupScript, appDir, tasksDir }) {
  const common = { nodeExe, workingDirectory: appDir };
  const app = windowsTask({
    name: TASK_NAMES.app,
    tasksDir,
    xml: windowsTaskXml({ ...common, description: "Barbearia Web", trigger: "boot", script: startScript, timeLimit: "PT0S", restartOnFailure: true }),
  });
  const watchdog = windowsTask({
    name: TASK_NAMES.watchdog,
    tasksDir,
    xml: windowsTaskXml({ ...common, description: "Barbearia Web: watchdog", trigger: "every5min", script: watchdogScript, timeLimit: "PT4M" }),
  });
  const backup = windowsTask({
    name: TASK_NAMES.backup,
    tasksDir,
    xml: windowsTaskXml({ ...common, description: "Barbearia Web: backup diario", trigger: "daily3am", script: backupScript, args: ["--keep", "30"], timeLimit: "PT2H" }),
  });
  return { platform: "win32", tasksDir, tasks: [app, watchdog, backup] };
}

/** Task Scheduler reads the XML as UTF-16 LE with a byte order mark. */
export function windowsTaskFileBytes(xml) {
  return Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(xml, "utf16le")]);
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
