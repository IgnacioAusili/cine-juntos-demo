const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const args = process.argv.slice(2);
const remove = args.some((arg) => ["--remove", "-Remove"].includes(arg));
const portIndex = args.findIndex((arg) => ["--port", "-Port"].includes(arg));
const port = Number(portIndex >= 0 ? args[portIndex + 1] : 8080);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error("El puerto debe ser un número entre 1 y 65535.");
  process.exit(1);
}

function run(command, commandArgs, { capture = false } = {}) {
  const result = spawnSync(command, commandArgs, {
    encoding: "utf8",
    stdio: capture ? ["ignore", "pipe", "pipe"] : "inherit",
  });
  if (result.error) throw new Error(`No se pudo ejecutar ${command}: ${result.error.message}`);
  return result;
}

function requireSuccess(result, description) {
  if (result.status !== 0) {
    throw new Error(`${description} terminó con el código ${result.status ?? "desconocido"}.`);
  }
}

function commandExists(command) {
  const result = spawnSync("which", [command], { stdio: "ignore" });
  return !result.error && result.status === 0;
}

function runPrivileged(command, commandArgs, options) {
  if (typeof process.getuid === "function" && process.getuid() === 0) {
    return run(command, commandArgs, options);
  }
  if (!commandExists("sudo")) {
    throw new Error("Se necesitan permisos de administrador y no se encontró sudo.");
  }
  return run("sudo", [command, ...commandArgs], options);
}

function getStatePath() {
  const stateRoot = process.env.XDG_STATE_HOME || path.join(os.homedir(), ".local", "state");
  return path.join(stateRoot, "cine-juntos", `firewall-lan-${port}.json`);
}

function readState() {
  try {
    return JSON.parse(fs.readFileSync(getStatePath(), "utf8"));
  } catch {
    return null;
  }
}

function writeState(state) {
  const statePath = getStatePath();
  fs.mkdirSync(path.dirname(statePath), { recursive: true });
  fs.writeFileSync(statePath, `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600 });
}

function clearState() {
  try {
    fs.unlinkSync(getStatePath());
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

function runWindows() {
  const scriptPath = path.join(__dirname, "configure-lan-firewall.ps1");
  const scriptArgs = [
    "-NoProfile",
    "-ExecutionPolicy",
    "Bypass",
    "-File",
    scriptPath,
    "-Port",
    String(port),
  ];
  if (remove) scriptArgs.push("-Remove");
  requireSuccess(run("powershell.exe", scriptArgs), "La configuración del Firewall de Windows");
}

function runMacOS() {
  const firewallTool = "/usr/libexec/ApplicationFirewall/socketfilterfw";
  if (!fs.existsSync(firewallTool)) {
    throw new Error("No se encontró el Firewall de aplicaciones de macOS.");
  }

  const savedState = readState();
  const programPath = savedState?.platform === "darwin" && savedState.program
    ? savedState.program
    : process.execPath;

  if (remove) {
    requireSuccess(
      runPrivileged(firewallTool, ["--remove", programPath]),
      "La eliminación de Node.js del Firewall de macOS",
    );
    clearState();
    console.log("Se quitó Node.js de las aplicaciones permitidas del Firewall de macOS.");
    return;
  }

  requireSuccess(
    runPrivileged(firewallTool, ["--add", programPath]),
    "El agregado de Node.js al Firewall de macOS",
  );
  requireSuccess(
    runPrivileged(firewallTool, ["--unblockapp", programPath]),
    "La autorización de Node.js en el Firewall de macOS",
  );
  writeState({ platform: "darwin", program: programPath });
  console.log("Node.js quedó permitido en el Firewall de aplicaciones de macOS.");
  console.log("Esa excepción es para la aplicación Node.js, no solo para este puerto o subred.");
}

function isPrivateIPv4(cidr) {
  const address = cidr.split("/")[0];
  const octets = address.split(".").map(Number);
  if (octets.length !== 4 || octets.some((octet) => !Number.isInteger(octet) || octet < 0 || octet > 255)) {
    return false;
  }
  return octets[0] === 10
    || (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31)
    || (octets[0] === 192 && octets[1] === 168)
    || (octets[0] === 100 && octets[1] >= 64 && octets[1] <= 127);
}

function getLinuxSubnets() {
  const result = run("ip", ["-o", "-4", "addr", "show", "scope", "global"], { capture: true });
  requireSuccess(result, "La detección de redes IPv4 locales");
  const subnets = [...result.stdout.matchAll(/\binet\s+([0-9.]+\/\d+)/g)]
    .map((match) => match[1])
    .filter(isPrivateIPv4);
  return [...new Set(subnets)];
}

function detectLinuxFirewall() {
  if (commandExists("firewall-cmd")) {
    const state = run("firewall-cmd", ["--state"], { capture: true });
    if (state.status === 0 && state.stdout.trim() === "running") return "firewalld";
  }
  if (commandExists("ufw")) return "ufw";
  throw new Error("No encontré UFW ni un firewalld activo. No se modificó el Firewall.");
}

function firewalldRule(cidr) {
  return `rule family="ipv4" source address="${cidr}" port port="${port}" protocol="tcp" accept`;
}

function changeLinuxRule(backend, cidr, shouldRemove) {
  if (backend === "ufw") {
    const ruleArgs = [
      "allow", "from", cidr, "to", "any", "port", String(port), "proto", "tcp",
      "comment", `CineJuntos-LAN-TCP-${port}`,
    ];
    const result = shouldRemove
      ? runPrivileged("ufw", ["--force", "delete", ...ruleArgs])
      : runPrivileged("ufw", ruleArgs);
    requireSuccess(result, shouldRemove ? "La eliminación de la regla UFW" : "La creación de la regla UFW");
    return;
  }

  const rule = firewalldRule(cidr);
  if (shouldRemove) {
    const query = run("firewall-cmd", ["--permanent", "--query-rich-rule", rule], { capture: true });
    if (query.status !== 0) return;
    requireSuccess(
      runPrivileged("firewall-cmd", ["--permanent", `--remove-rich-rule=${rule}`]),
      "La eliminación de la regla firewalld",
    );
    return;
  }

  const query = run("firewall-cmd", ["--permanent", "--query-rich-rule", rule], { capture: true });
  if (query.status === 0) return;
  requireSuccess(
    runPrivileged("firewall-cmd", ["--permanent", `--add-rich-rule=${rule}`]),
    "La creación de la regla firewalld",
  );
}

function runLinux() {
  const savedState = readState();
  const backend = savedState?.platform === "linux" ? savedState.backend : detectLinuxFirewall();
  const subnets = savedState?.platform === "linux" && remove
    ? savedState.subnets
    : getLinuxSubnets();

  if (!subnets?.length) {
    throw new Error("No detecté una subred IPv4 privada. No se modificó el Firewall.");
  }

  if (remove) {
    for (const subnet of subnets) changeLinuxRule(backend, subnet, true);
    clearState();
    console.log(`Se quitaron las reglas LAN de TCP ${port} de ${backend}.`);
    return;
  }

  const previousSubnets = savedState?.platform === "linux" && savedState.backend === backend
    ? savedState.subnets
    : [];
  for (const oldSubnet of previousSubnets) {
    if (!subnets.includes(oldSubnet)) changeLinuxRule(backend, oldSubnet, true);
  }
  for (const subnet of subnets) changeLinuxRule(backend, subnet, false);
  if (backend === "firewalld") {
    requireSuccess(runPrivileged("firewall-cmd", ["--reload"]), "La recarga de firewalld");
  }
  writeState({ platform: "linux", backend, subnets });
  console.log(`Se permitió TCP ${port} desde estas redes locales: ${subnets.join(", ")}.`);
}

try {
  if (process.platform === "win32") runWindows();
  else if (process.platform === "darwin") runMacOS();
  else if (process.platform === "linux") runLinux();
  else throw new Error(`El sistema ${process.platform} no está soportado.`);
} catch (error) {
  console.error(`No se pudo configurar el Firewall: ${error.message}`);
  process.exitCode = 1;
}
