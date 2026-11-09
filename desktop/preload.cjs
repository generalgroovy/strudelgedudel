const { contextBridge, ipcRenderer } = require("electron");
if (process.isMainFrame) {
  document.addEventListener("click", event => {
    const link = event.target.closest?.('a[target="_blank"][href]');
    if (event.isTrusted && link && link.protocol === "https:") {
      event.preventDefault();
      ipcRenderer.send("open-reference", link.href);
    }
  });
  contextBridge.exposeInMainWorld("atlasDesktop", {
    onCommand(callback) {
      ipcRenderer.on("studio-command", (_event, name) => callback(name));
    },
  });
}

