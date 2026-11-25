const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { buildHtml, sourceRoot } = require("./build-html.js");

const root = path.resolve(__dirname, "..");
const portArgIndex = process.argv.indexOf("--port");
const port = Number(process.env.PORT || (portArgIndex >= 0 ? process.argv[portArgIndex + 1] : 8080));

let routeBaseCspHash;
try {
  ({ routeBaseCspHash } = buildHtml());
} catch (error) {
  console.error(`No se pudo preparar index.html: ${error.message}`);
  process.exit(1);
}

const csp = [
  "default-src 'self'",
  `script-src 'self' ${routeBaseCspHash} https://unpkg.com https://www.gstatic.com https://apis.google.com https://cinecompartidopagina-default-rtdb.firebaseio.com https://*.firebaseio.com https://*.firebasedatabase.app`,
  `script-src-elem 'self' ${routeBaseCspHash} https://unpkg.com https://www.gstatic.com https://apis.google.com https://cinecompartidopagina-default-rtdb.firebaseio.com https://*.firebaseio.com https://*.firebasedatabase.app`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "style-src-elem 'self' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob: https:",
  "media-src 'self' http: https: blob: data:",
  "frame-src 'self' https://cinecompartidopagina.firebaseapp.com https://*.firebaseapp.com https://*.firebaseio.com",
  "connect-src 'self' http: https: http://localhost:* http://127.0.0.1:* https://*.googleapis.com https://*.firebaseio.com wss://*.firebaseio.com https://*.firebasedatabase.app wss://*.firebasedatabase.app https://identitytoolkit.googleapis.com https://securetoken.googleapis.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const mimeTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".mp4": "video/mp4",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webm": "video/webm",
};

const LOCAL_RELAY_MAX_BODY_BYTES = 15 * 1024 * 1024;
const LOCAL_RELAY_STALE_MEMBER_TIMEOUT_MS = 35 * 1000;
const localRelayRooms = new Map();

function getLocalRelayRoom(roomCode, create = false) {
  if (!localRelayRooms.has(roomCode) && create) localRelayRooms.set(roomCode, new Map());
  return localRelayRooms.get(roomCode);
}

function sendLocalRelayPacket(response, packet) {
  if (response.destroyed || response.writableEnded) return;
  response.write(`data: ${JSON.stringify(packet)}\n\n`);
}

function broadcastLocalRelayPacket(roomCode, packet, excludedClientId = "") {
  const members = getLocalRelayRoom(roomCode);
  if (!members) return;
  members.forEach((member, clientId) => {
    if (clientId !== excludedClientId) sendLocalRelayPacket(member.response, packet);
  });
}

function handleLocalRelayStream(url, req, res) {
  const roomCode = url.searchParams.get("room") || "";
  const clientId = url.searchParams.get("client") || "";
  const name = (url.searchParams.get("name") || "Invitado").slice(0, 40);
  if (!/^[A-Z0-9]{1,12}$/i.test(roomCode) || !/^[\w-]{1,80}$/.test(clientId)) {
    res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Invalid room or client");
    return;
  }

  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.flushHeaders?.();
  res.write(": connected\n\n");

  const members = getLocalRelayRoom(roomCode, true);
  const previous = members.get(clientId);
  if (previous && previous.response !== res) previous.response.end();

  const existingMembers = [...members.entries()].filter(([id]) => id !== clientId);
  const member = { id: clientId, name, response: res, lastSeenAt: Date.now() };
  members.set(clientId, member);

  existingMembers.forEach(([, existing]) => {
    sendLocalRelayPacket(res, {
      kind: "member",
      from: existing.id,
      payload: { id: existing.id, name: existing.name, lastSeenAt: existing.lastSeenAt },
    });
  });
  broadcastLocalRelayPacket(roomCode, {
    kind: "member",
    from: clientId,
    payload: { id: clientId, name, lastSeenAt: member.lastSeenAt },
  }, clientId);

  res.on("close", () => {
    if (members.get(clientId) !== member) return;
    members.delete(clientId);
    if (members.size === 0) localRelayRooms.delete(roomCode);
    broadcastLocalRelayPacket(roomCode, {
      kind: "member-left",
      from: clientId,
      payload: { id: clientId },
      createdAt: Date.now(),
    });
  });
}

async function handleLocalRelayPost(url, req, res) {
  const roomCode = url.searchParams.get("room") || "";
  const clientId = url.searchParams.get("client") || "";
  const members = getLocalRelayRoom(roomCode);
  const member = members?.get(clientId);
  if (!member) {
    res.writeHead(409, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Local relay session is not connected");
    return;
  }

  try {
    const body = await readBody(req, LOCAL_RELAY_MAX_BODY_BYTES);
    const packet = JSON.parse(body);
    const allowedKinds = new Set(["state", "state-request", "message", "message-reaction", "member", "member-left"]);
    if (!packet || packet.from !== clientId || !allowedKinds.has(packet.kind)) {
      res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Invalid relay packet");
      return;
    }
    member.lastSeenAt = Date.now();
    if (packet.kind === "member" && packet.payload?.id === clientId) {
      member.name = String(packet.payload.name || member.name).slice(0, 40);
      packet.payload.lastSeenAt = member.lastSeenAt;
    }
    broadcastLocalRelayPacket(roomCode, packet, clientId);
    res.writeHead(204);
    res.end();
  } catch (error) {
    const statusCode = error.code === "BODY_TOO_LARGE" ? 413 : 400;
    res.writeHead(statusCode, { "Content-Type": "text/plain; charset=utf-8" });
    res.end(statusCode === 413 ? "Relay packet is too large" : "Invalid relay packet");
  }
}

function setSecurityHeaders(res) {
  res.setHeader("Content-Security-Policy", csp);
  res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-Content-Type-Options", "nosniff");
  // Este servidor solo se usa para desarrollo. Evita que el navegador
  // conserve versiones anteriores de HTML, CSS o módulos ES.
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
}

function readBody(req, maximumBytes = 20_000) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let bodyBytes = 0;
    let tooLarge = false;
    req.on("data", (chunk) => {
      if (tooLarge) return;
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      bodyBytes += buffer.length;
      if (bodyBytes > maximumBytes) {
        tooLarge = true;
        chunks.length = 0;
        return;
      }
      chunks.push(buffer);
    });
    req.on("end", () => {
      if (tooLarge) {
        const error = new Error("Request body is too large");
        error.code = "BODY_TOO_LARGE";
        reject(error);
        return;
      }
      resolve(Buffer.concat(chunks).toString("utf8"));
    });
    req.on("error", reject);
  });
}

const server = http.createServer(async (req, res) => {
  setSecurityHeaders(res);

  const requestUrl = new URL(req.url, "http://localhost");
  if (requestUrl.pathname === "/__local-relay" && req.method === "GET") {
    handleLocalRelayStream(requestUrl, req, res);
    return;
  }
  if (requestUrl.pathname === "/__local-relay" && req.method === "POST") {
    await handleLocalRelayPost(requestUrl, req, res);
    return;
  }

  if (req.method === "POST" && req.url === "/__client-log") {
    const body = await readBody(req).catch(() => "");
    try {
      const log = JSON.parse(body);
      const room = log.room ? ` room=${log.room}` : "";
      console.log(`[client:${log.client || "unknown"}] [${log.kind}]${room} ${log.message}`);
    } catch {
      console.log(`[client] ${body}`);
    }
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method === "GET" && req.url === "/__client-log-ready") {
    res.writeHead(204, { "Cache-Control": "no-store" });
    res.end();
    return;
  }

  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405);
    res.end("Method not allowed");
    return;
  }

  const url = new URL(req.url, "http://localhost");
  if (url.pathname === "/console" || url.pathname === "/console/") {
    url.pathname = "/index.html";
    url.searchParams.set("console", "1");
    res.writeHead(302, {
      Location: `${url.pathname}?${url.searchParams.toString()}`,
      "Cache-Control": "no-store",
    });
    res.end();
    return;
  }
  if (url.pathname === "/public/dev-runtime.js") {
    res.writeHead(200, {
      "Content-Type": "text/javascript; charset=utf-8",
      "Cache-Control": "no-store",
    });
    res.end("window.CINE_JUNTOS_TERMINAL_LOGS = true;\nwindow.CINE_JUNTOS_LOCAL_RELAY = true;\n");
    return;
  }

  // Las rutas de testeo son rutas virtuales de la SPA.
  const isTestRoute = /^\/test\/(?:dialog|player)\/[^/]+\/?$/.test(url.pathname);
  let testRouteBaseHref = "";
  if (isTestRoute) {
    const routeDirectoryDepth = url.pathname.split("/").filter(Boolean).length
      - (url.pathname.endsWith("/") ? 0 : 1);
    testRouteBaseHref = "../".repeat(routeDirectoryDepth);
    url.pathname = "/index.html";
  }

  const safePath = path
    .normalize(decodeURIComponent(url.pathname))
    .replace(/^(\.\.[/\\])+/, "")
    .replace(/^[/\\]/, "");
  const filePath = path.join(root, safePath || "index.html");
  const resolved = fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()
    ? path.join(filePath, "index.html")
    : filePath;

  if (!resolved.startsWith(root) || !fs.existsSync(resolved)) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return;
  }

  const ext = path.extname(resolved).toLowerCase();
  res.writeHead(200, { "Content-Type": mimeTypes[ext] || "application/octet-stream" });
  if (req.method === "HEAD") {
    res.end();
    return;
  }
  if (testRouteBaseHref) {
    const html = fs.readFileSync(resolved, "utf8").replace(
      /(<base\s+href=")\.\/("\s*\/?>)/,
      `$1${testRouteBaseHref}$2`,
    );
    res.end(html);
    return;
  }
  fs.createReadStream(resolved).pipe(res);
});

const localRelayHeartbeat = setInterval(() => {
  const now = Date.now();
  localRelayRooms.forEach((members, roomCode) => {
    members.forEach((member, clientId) => {
      if (now - member.lastSeenAt <= LOCAL_RELAY_STALE_MEMBER_TIMEOUT_MS) return;
      members.delete(clientId);
      member.response.end();
      broadcastLocalRelayPacket(roomCode, {
        kind: "member-left",
        from: clientId,
        payload: { id: clientId },
        createdAt: now,
      });
    });
    if (members.size === 0) localRelayRooms.delete(roomCode);
  });
}, 10_000);
localRelayHeartbeat.unref();

server.listen(port, () => {
  console.log(`Cine Juntos dev server: http://localhost:${port}`);
  console.log("Client logs require DEBUG_MODE = true in src/core/debug-mode.js.");
});

let htmlBuildTimer;
try {
  const watcher = fs.watch(sourceRoot, { recursive: true }, (_event, filename) => {
    if (filename && path.extname(filename.toString()).toLowerCase() !== ".html") return;
    clearTimeout(htmlBuildTimer);
    htmlBuildTimer = setTimeout(() => {
      try {
        const result = buildHtml();
        if (result.changed) console.log(`HTML actualizado desde ${result.sources.length} fuentes.`);
      } catch (error) {
        console.error(`No se pudo actualizar index.html: ${error.message}`);
      }
    }, 120);
  });
  watcher.on("error", (error) => console.error(`No se pudo observar el HTML fuente: ${error.message}`));
  console.log("HTML fuente observado; index.html se recompone al guardar parciales.");
} catch (error) {
  console.warn(`No se pudo activar la observación del HTML: ${error.message}`);
}
