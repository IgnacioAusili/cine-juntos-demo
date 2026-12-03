"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");

const projectRoot = path.resolve(__dirname, "..");
const nodeMajorVersion = Number(process.versions.node.split(".")[0]);
const portIndex = process.argv.indexOf("--port");
const port = Number(process.env.PORT || (portIndex >= 0 ? process.argv[portIndex + 1] : 8080));

if (nodeMajorVersion < 22) {
  console.error(`Este proyecto requiere Node.js 22 o superior. Se encontró ${process.version}.`);
  process.exit(1);
}

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error("El puerto debe ser un número entre 1 y 65535.");
  process.exit(1);
}

function runNpm(args) {
  const command = process.platform === "win32" ? "npm.cmd" : "npm";
  const result = spawnSync(command, args, {
    cwd: projectRoot,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  if (result.error) throw new Error(`No se pudo ejecutar npm: ${result.error.message}`);
  if (result.status !== 0) throw new Error(`npm terminó con el código ${result.status ?? "desconocido"}.`);
}

function installDependenciesIfNeeded() {
  if (fs.existsSync(path.join(projectRoot, "node_modules"))) return;
  console.log("Instalando las dependencias del proyecto...");
  runNpm(["ci", "--no-audit", "--no-fund"]);
}

function configureFirewall() {
  console.log(`Configurando el acceso del Firewall para la red local (TCP ${port})...`);
  const result = spawnSync(process.execPath, [
    path.join(projectRoot, "scripts", "configure-lan-firewall.js"),
    "--port",
    String(port),
  ], { cwd: projectRoot, stdio: "inherit" });
  if (result.error || result.status !== 0) {
    console.warn("No se pudo configurar el Firewall automáticamente. Si otros dispositivos no conectan, ejecutá npm run firewall:lan.");
  }
}

function printAddresses() {
  console.log("");
  console.log(`En esta computadora: http://localhost:${port}`);
  for (const [interfaceName, addresses] of Object.entries(os.networkInterfaces())) {
    for (const address of addresses || []) {
      const isIPv4 = address.family === "IPv4" || address.family === 4;
      if (isIPv4 && !address.internal && !address.address.startsWith("169.254.")) {
        console.log(`En la red local (${interfaceName}): http://${address.address}:${port}`);
      }
    }
  }
  console.log("Dejá esta terminal abierta mientras uses la página. Presioná Ctrl+C para detener el servidor.");
}

try {
  installDependenciesIfNeeded();
  configureFirewall();
  printAddresses();

  const server = spawn(process.execPath, [
    path.join(projectRoot, "scripts", "dev-server.js"),
    "--port",
    String(port),
  ], { cwd: projectRoot, stdio: "inherit" });

  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, () => server.kill(signal));
  }
  server.on("error", (error) => {
    console.error(`No se pudo iniciar el servidor: ${error.message}`);
    process.exitCode = 1;
  });
  server.on("exit", (code) => {
    process.exitCode = code ?? 1;
  });
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
