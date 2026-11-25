import { focusDialogLabel } from "../../core/dialog-focus.js";
import { dom } from "../../core/dom.js";
import { hideTooltip, suppressTooltipForNextFocus } from "../tooltip/tooltip-behavior.js";

export function wireLobbyAppInstall() {
  const card = document.querySelector("#lobbyAppInvite");
  const button = dom.lobbyAppInstallButton;
  const dialog = document.querySelector("#lobbyAppInstallDialog");

  if (!card || !button || !dialog) return;

  const isStandalone = window.matchMedia("(display-mode: standalone)").matches
    || navigator.standalone === true;

  if (isStandalone) {
    card.hidden = true;
    return;
  }

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
  });

  button.addEventListener("click", () => {
    if (!dialog.open) {
      dialog.showModal();
      focusDialogLabel(dialog);
    }
    button.setAttribute("aria-expanded", "true");
  });

  dialog.querySelectorAll("[data-lobby-install-close]").forEach((closeButton) => {
    closeButton.addEventListener("click", () => {
      suppressTooltipForNextFocus(button);
      dialog.close();
    });
  });

  dialog.addEventListener("cancel", () => {
    suppressTooltipForNextFocus(button);
  });

  dialog.addEventListener("click", (event) => {
    if (event.detail === 0) return;

    const bounds = dialog.getBoundingClientRect();
    const clickedOutside = event.clientX < bounds.left
      || event.clientX > bounds.right
      || event.clientY < bounds.top
      || event.clientY > bounds.bottom;

    if (clickedOutside) {
      suppressTooltipForNextFocus(button);
      dialog.close();
    }
  });

  dialog.addEventListener("close", () => {
    button.setAttribute("aria-expanded", "false");
    suppressTooltipForNextFocus(button);
    hideTooltip();
  });

  window.addEventListener("appinstalled", () => {
    card.hidden = true;
    if (dialog.open) {
      suppressTooltipForNextFocus(button);
      dialog.close();
    }
  });
}
