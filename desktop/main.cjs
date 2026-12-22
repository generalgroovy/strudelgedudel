const { app, BrowserWindow, Menu, ipcMain, protocol, session, shell } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

const origin = "atlas://studio";
const home = origin + "/index.html";
const dist = path.join(__dirname, "..", "dist");
const contentTypes = { ".html": "text/html; charset=utf-8", ".js": "application/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
protocol.registerSchemesAsPrivileged([{ scheme: "atlas", privileges: { standard: true, secure: true,
  supportFetchAPI: true, corsEnabled: true, stream: true } }]);
// Existing installations store their songs and drafts under this Electron profile.
// Keep its Chromium origin and on-disk store together, including the instance lock.
const previousProfile = path.join(app.getPath("appData"), "Strudel Atlas");
if (!app.commandLine.hasSwitch("user-data-dir") &&
    !fs.existsSync(path.join(app.getPath("userData"), "Local Storage")) &&
    fs.existsSync(path.join(previousProfile, "Local Storage"))) {
  app.setPath("userData", previousProfile);
  app.setPath("sessionData", previousProfile);
}
app.setAppUserModelId("org.strudelgedudel.studio");
let studio;

function serveAssets() {
  const assets = new Map();
  function walk(folder) {
    for (const file of fs.readdirSync(folder, { withFileTypes: true })) {
      const absolute = path.join(folder, file.name);
      if (file.isDirectory()) walk(absolute);
      else if (file.isFile()) assets.set("/" + path.relative(dist, absolute).split(path.sep).join("/"), absolute);
    }
  }
  walk(dist);
  const studioPolicy = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' blob:; frame-src 'self' https://strudel.cc; object-src 'none'; base-uri 'none'; form-action 'none'";
  const enginePolicy = "default-src 'none'; script-src atlas: blob: data: 'unsafe-eval'; worker-src atlas: blob: data:; style-src 'unsafe-inline'; connect-src atlas: https: data: blob:; media-src atlas: https: blob: data:; object-src 'none'; base-uri 'none'";
  protocol.handle("atlas", async request => {
    const url = new URL(request.url);
    const file = url.host === "studio" && assets.get(url.pathname);
    if (!file || request.method !== "GET") return new Response(null, { status: 404 });
    const headers = { "Content-Type": contentTypes[path.extname(file)] || "application/octet-stream",
      "Access-Control-Allow-Origin": "*", "X-Content-Type-Options": "nosniff" };
    if (url.pathname.endsWith(".html")) headers["Content-Security-Policy"] = url.pathname === "/engine.html" ? enginePolicy : studioPolicy;
    return new Response(await fs.promises.readFile(file), { headers });
  });
}
function openStudio() {
  studio = new BrowserWindow({ title: app.getName(), width: 1360, height: 850, minWidth: 740, minHeight: 500,
    backgroundColor: "#141a1c", show: false, ...(process.platform === "win32" ? { icon: path.join(__dirname, app.isPackaged ? "." : "../scripts", "strudelgedudel.ico") } : {}),
    webPreferences: { preload: path.join(__dirname, "preload.cjs"), sandbox: true, contextIsolation: true, nodeIntegration: false,
      autoplayPolicy: "no-user-gesture-required" } });
  studio.webContents.on("will-navigate", event => event.preventDefault());
  studio.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  studio.once("ready-to-show", () => studio?.show());
  studio.on("closed", () => { studio = undefined; });
  void studio.loadURL(home);
}
function menu() {
  const action = (label, command) => ({ label, click: () => studio?.webContents.send("studio-command", command) });
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: "File", submenu: [{ ...action("New song…", "new-song"), accelerator: "CmdOrCtrl+N" }, { type: "separator" }, action("Import project…", "import-project"), action("Export project…", "export-project"), { type: "separator" }, { role: "quit" }] },
    { role: "editMenu" },
    { label: "Playback", submenu: [action("Play / apply edits", "play"), action("Stop", "stop"), action("Inspect events", "inspect")] },
    { label: "View", submenu: [action("Make", "build-loop"), action("Rework", "rework-song"), action("Player and code", "studio-layout"), action("Songs", "show-registry"), { type: "separator" },
      { role: "resetZoom" }, { role: "zoomIn" }, { role: "zoomOut" }, { role: "togglefullscreen" }] },
  ]));
}
function configureControllerAccess() {
  const isStudioPage = url => typeof url === "string" && url.split("#")[0] === home;
  // Chromium uses midiSysex for its Web MIDI prompt even for requestMIDIAccess({ sysex: false }).
  const isControllerPermission = permission => ["midi", "midiSysex", "usb"].includes(permission);
  const studioSession = session.defaultSession;
  studioSession.setPermissionRequestHandler((contents, permission, answer, details) => {
    answer(contents === studio?.webContents && details.isMainFrame &&
      isStudioPage(details.requestingUrl) && isControllerPermission(permission));
  });
  studioSession.setPermissionCheckHandler((contents, permission, requestingOrigin, details) =>
    contents === studio?.webContents && details.isMainFrame && (requestingOrigin === origin || requestingOrigin === origin + "/") &&
      isControllerPermission(permission));
  studioSession.on("select-usb-device", (event, details, select) => {
    event.preventDefault();
    const fromStudio = details.frame === studio?.webContents.mainFrame && isStudioPage(details.frame?.url);
    const x1 = fromStudio && details.deviceList.find(device => device.vendorId === 0x17cc && device.productId === 0x2305);
    select(x1 ? x1.deviceId : undefined);
  });
}
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => { if (studio) { if (studio.isMinimized()) studio.restore(); studio.show(); studio.focus(); } });
  app.whenReady().then(() => {
    configureControllerAccess();
    ipcMain.on("open-reference", (event, value) => {
      if (!studio || event.sender !== studio.webContents || event.senderFrame !== studio.webContents.mainFrame ||
          !event.senderFrame.url.startsWith(home) || typeof value !== "string" || value.length > 200000) return;
      const url = URL.parse(value);
      if (url?.protocol === "https:" && !url.username && !url.password) void shell.openExternal(url.href);
    });
    serveAssets();
    menu();
    openStudio();
    app.on("activate", () => { if (!studio) openStudio(); });
  });
  app.on("window-all-closed", () => app.quit());
}
