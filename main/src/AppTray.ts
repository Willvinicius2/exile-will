import path from "path";
import { app, Tray, Menu, shell, nativeImage, dialog } from "electron";
import type { MenuItemConstructorOptions } from "electron";
import type { ServerEvents } from "./server";
import type { AppUpdater } from "./AppUpdater";

const DOWNLOADS_URL =
  "https://github.com/Willvinicius2/exile-will/releases/latest";

export class AppTray {
  public overlayKey = "Shift + Space";
  private tray: Tray;
  private updater: AppUpdater | null = null;
  /** asked for in the menu, so the answer is shown in a window */
  private isAsked = false;
  serverPort = 0;

  constructor(server: ServerEvents) {
    let trayImage = nativeImage.createFromPath(
      path.join(
        __dirname,
        process.env.STATIC!,
        process.platform === "win32" ? "icon.ico" : "icon.png",
      ),
    );

    if (process.platform === "darwin") {
      // Mac image size needs to be smaller, or else it looks huge. Size
      // guideline is from https://iconhandbook.co.uk/reference/chart/osx/
      trayImage = trayImage.resize({ width: 22, height: 22 });
    }

    this.tray = new Tray(trayImage);
    this.tray.setToolTip(`Exile Play v${app.getVersion()}`);
    this.rebuildMenu();

    server.onEventAnyClient("CLIENT->MAIN::user-action", ({ action }) => {
      if (action === "quit") {
        app.quit();
      }
    });
  }

  /** The menu follows the update: looking, downloading, ready. */
  setUpdater(updater: AppUpdater) {
    this.updater = updater;
    updater.onChange = () => {
      this.rebuildMenu();
    };
    this.rebuildMenu();
  }

  private updateItem(): MenuItemConstructorOptions {
    const info = this.updater?.info ?? { state: "initial" };
    switch (info.state) {
      case "checking-for-update":
        return { label: "Procurando atualização…", enabled: false };
      case "update-downloaded":
        return {
          label: `Atualizar para a ${info.version} agora`,
          click: () => this.updater?.install(),
        };
      case "update-available":
        return info.noDownloadReason
          ? {
              label: `Baixar a versão ${info.version}`,
              click: () => {
                shell.openExternal(DOWNLOADS_URL);
              },
            }
          : { label: `Baixando a versão ${info.version}…`, enabled: false };
      default:
        return {
          label: "Procurar atualização",
          click: () => {
            this.checkForUpdate();
          },
        };
    }
  }

  /** Looks for a new version and says what it found. */
  private async checkForUpdate() {
    if (!this.updater || this.isAsked) return;
    this.isAsked = true;
    try {
      const info = await this.updater.checkNow();
      const title = "Atualização do Exile Play";
      if (info.state === "update-not-available") {
        await dialog.showMessageBox({
          title,
          message: `Você já tem a versão mais nova, a ${app.getVersion()}.`,
        });
      } else if (info.state === "update-available") {
        await dialog.showMessageBox({
          title,
          message: info.noDownloadReason
            ? `Saiu a versão ${info.version}. Baixe pelo item "Baixar a versão ${info.version}" deste menu.`
            : `Saiu a versão ${info.version} e ela já está baixando. Quando terminar, este menu e a lista de preços mostram o botão para atualizar.`,
        });
      } else if (info.state === "update-downloaded") {
        const { response } = await dialog.showMessageBox({
          title,
          message: `A versão ${info.version} está pronta. O Exile Play fecha, instala e abre de novo sozinho.`,
          buttons: ["Atualizar agora", "Depois"],
          defaultId: 0,
          cancelId: 1,
        });
        if (response === 0) this.updater.install();
      } else {
        await dialog.showMessageBox({
          title,
          type: "warning",
          message:
            "Não consegui procurar a atualização. Confira a internet e tente de novo.",
        });
      }
    } finally {
      this.isAsked = false;
    }
  }

  rebuildMenu() {
    const contextMenu = Menu.buildFromTemplate([
      { label: `Exile Play ${app.getVersion()}`, enabled: false },
      this.updateItem(),
      { type: "separator" },
      {
        label: "Configurações e liga",
        click: () => {
          dialog.showMessageBox({
            title: "Configurações",
            message: `Abra o Path of Exile 2 e aperte "${this.overlayKey}". Depois clique no botão com a engrenagem.`,
          });
        },
      },
      {
        label: "Abrir no navegador",
        click: () => {
          shell.openExternal(`http://localhost:${this.serverPort}`);
        },
      },
      { type: "separator" },
      {
        label: "Abrir pasta de configurações",
        click: () => {
          shell.openPath(path.join(app.getPath("userData"), "apt-data"));
        },
      },
      {
        label: "Sair",
        click: () => {
          app.quit();
        },
      },
    ]);

    this.tray.setContextMenu(contextMenu);
  }
}
