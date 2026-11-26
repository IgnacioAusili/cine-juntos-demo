// Menu contextual del mensaje: posicion, ocultado y copiado de texto.
import { dom } from "../../../core/dom.js";
import { state, logEvent } from "../../../core/state.js";
import { openChatLinkInNewWindow } from "./chat-link-confirmation.js";
import { openMediaPreviewTab } from "./media-preview-tab.js";
import { openLightboxForImage } from "./image-lightbox.js";
import { getRenderableMessageAudio, runMessageAudioMenuAction } from "./message-audio-player.js";

let currentLinkHref = "";
let currentQuoteSelection = null;
let currentImageSource = "";
let currentImageAlt = "";
let currentImageElement = null;
let currentCopyImage = false;
let activeMessageMenuElement = dom.messageMenu;
let currentMessageMenuSource = null;

export function showMessageMenu(message, x, y, replyInput = null, linkHref = "", imageSource = "", imageAlt = "") {
  const menu = getMessageMenuForInput(replyInput);
  hideMessageMenu();
  wireMessageMenuContextToggle(menu);
  state.chat.menuMessage = message;
  state.chat.menuReplyInput = replyInput;
  currentLinkHref = imageSource ? "" : getOpenableLinkHref(linkHref);
  currentCopyImage = Boolean(imageSource);
  currentQuoteSelection = getSelectedQuoteFragment(message, replyInput);
  const messageSource = getMessageMenuSource(message, replyInput);
  const renderedImage = messageSource?.querySelector(".message__media");
  currentImageSource = imageSource || renderedImage?.currentSrc || renderedImage?.src || "";
  currentImageAlt = imageAlt || renderedImage?.alt || "Imagen adjunta";
  currentImageElement = [...(messageSource?.querySelectorAll(".message__media") || [])]
    .find((image) => image.currentSrc === currentImageSource || image.src === currentImageSource)
    || (imageSource ? null : renderedImage)
    || null;
  const quoteButton = menu.querySelector('[data-action="quote-selection"]');
  if (quoteButton) quoteButton.hidden = !currentQuoteSelection;
  const openLinkButton = menu.querySelector('[data-action="open-link"]');
  if (openLinkButton) openLinkButton.hidden = !currentLinkHref;
  const openImageButton = menu.querySelector('[data-action="open-image"]');
  if (openImageButton) openImageButton.hidden = !currentImageSource;
  menu.querySelectorAll('[data-action="download-image"], [data-action="expand-image"]')
    .forEach((button) => { button.hidden = !currentImageSource; });
  const reactionButton = menu.querySelector('[data-action="react"]');
  if (reactionButton) reactionButton.hidden = Boolean(message.system);
  const hasAudio = Boolean(getRenderableMessageAudio(message, message?.text || ""));
  menu.querySelectorAll('[data-action="download-audio"], [data-action="open-audio"], [data-action="expand-audio"]')
    .forEach((button) => { button.hidden = !hasAudio; });
  state.chat.messageMenuOpenedAt = Date.now();
  activeMessageMenuElement = menu;
  menu.hidden = false;
  const menuWindow = menu.ownerDocument.defaultView || window;
  const rect = menu.getBoundingClientRect();
  const left = Math.min(menuWindow.innerWidth - rect.width - 8, Math.max(8, x));
  const top = Math.min(menuWindow.innerHeight - rect.height - 8, Math.max(8, y));
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
  markMessageMenuSource(message, replyInput);
}

export function hideMessageMenu() {
  clearMessageMenuSourceState();
  state.chat.menuMessage = null;
  state.chat.menuReplyInput = null;
  currentLinkHref = "";
  currentQuoteSelection = null;
  currentImageSource = "";
  currentImageAlt = "";
  currentImageElement = null;
  currentCopyImage = false;
  if (activeMessageMenuElement) activeMessageMenuElement.hidden = true;
  dom.messageMenu.hidden = true;
  activeMessageMenuElement = dom.messageMenu;
}

export function getActiveMessageMenuElement() {
  return activeMessageMenuElement;
}

export function createMiniMessageMenu(targetDocument) {
  const existing = targetDocument.querySelector('[data-mini-player-message-menu="true"]');
  if (existing) return existing;
  if (!dom.messageMenu || !targetDocument.body) return dom.messageMenu;

  const menu = targetDocument.importNode(dom.messageMenu, true);
  menu.id = "miniPlayerMessageMenu";
  menu.dataset.miniPlayerMessageMenu = "true";
  delete menu.dataset.contextToggleBound;
  menu.hidden = true;
  targetDocument.body.append(menu);
  return menu;
}

export function getCurrentMessageMenuQuoteSelection() {
  return currentQuoteSelection;
}

export function openMessageMenuLink() {
  if (!currentLinkHref) return;
  openChatLinkInNewWindow(currentLinkHref);
  hideMessageMenu();
}

export function openMessageMenuImage() {
  if (!currentImageSource) return;
  const opened = openMediaPreviewTab({
    kind: "image",
    src: currentImageSource,
    title: currentImageAlt,
    alt: currentImageAlt,
  });
  if (opened) hideMessageMenu();
}

export function openMessageMenuImageAction(action) {
  if (!currentImageSource) return false;

  if (action === "download-image") {
    void downloadMessageImage(currentImageSource, currentImageAlt);
    hideMessageMenu();
    return true;
  }
  if (action === "expand-image") {
    const opened = openLightboxForImage({
      image: currentImageElement,
      src: currentImageSource,
      alt: currentImageAlt,
    });
    if (opened) hideMessageMenu();
    return opened;
  }
  return false;
}

export function openMessageMenuAudioAction(action) {
  const message = state.chat.menuMessage;
  if (!message) return false;
  const replyInput = state.chat.menuReplyInput;
  const player = getMessageMenuSource(message, replyInput)?.querySelector(".message__audio-player");
  const handled = runMessageAudioMenuAction(action, message, player);
  if (handled) hideMessageMenu();
  return handled;
}

function getOpenableLinkHref(value) {
  const candidate = String(value || "").trim();
  if (!candidate) return "";

  try {
    const url = new URL(candidate, window.location.href);
    return ["http:", "https:"].includes(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
}

async function downloadMessageImage(source, alt) {
  let objectUrl = "";
  try {
    const response = await fetch(source);
    if (!response.ok) throw new Error("No se pudo descargar la imagen.");
    const blob = await response.blob();
    objectUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = getImageDownloadName(source, alt, blob.type);
    link.click();
  } catch {
    const link = document.createElement("a");
    link.href = source;
    link.download = getImageDownloadName(source, alt);
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.click();
  } finally {
    if (objectUrl) window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  }
}

function getImageDownloadName(source, alt, mimeType = "") {
  try {
    const filename = decodeURIComponent(new URL(source, window.location.href).pathname.split("/").pop() || "");
    if (filename && /\.[a-z\d]{2,6}$/i.test(filename)) return sanitizeImageDownloadName(filename);
  } catch {
    // Las fuentes data: no incluyen un nombre de archivo descargable.
  }

  const extension = String(mimeType).split("/")[1]?.toLowerCase().replace("jpeg", "jpg").replace("svg+xml", "svg");
  const baseName = String(alt || "imagen").replace(/\.[^.]+$/, "");
  return `${sanitizeImageDownloadName(baseName)}.${extension || "png"}`;
}

function sanitizeImageDownloadName(value) {
  return String(value || "imagen").trim().replace(/[\\/:*?"<>|]+/g, "_") || "imagen";
}

function markMessageMenuSource(message, replyInput) {
  currentMessageMenuSource = getMessageMenuSource(message, replyInput);
  currentMessageMenuSource?.classList.add('message-menu--open');
}

function getMessageMenuSource(message, replyInput = state.chat.menuReplyInput) {
  const container = getMessageMenuContainer(replyInput);
  return Array.from(container?.children || []).find(
    (candidate) => candidate._chatMessage === message || candidate.dataset.messageId === message?.id,
  );
}

function getMessageMenuForInput(replyInput) {
  const miniSurface = replyInput?.closest?.(".mini-player-surface")
    || (replyInput?.ownerDocument !== document
      ? replyInput?.ownerDocument?.querySelector?.(".mini-player-surface")
      : null);
  return miniSurface ? createMiniMessageMenu(miniSurface.ownerDocument) : dom.messageMenu;
}

function getMessageMenuContainer(replyInput) {
  const miniSurface = replyInput?.closest?.(".mini-player-surface")
    || (replyInput?.ownerDocument !== document
      ? replyInput?.ownerDocument?.querySelector?.(".mini-player-surface")
      : null);
  if (miniSurface) {
    return miniSurface.querySelector("#overlayMessages, .chat-message-list.chat-message-list--overlay");
  }
  return replyInput === dom.overlayMessageInput || replyInput?.id === "overlayMessageInput"
    ? dom.overlayMessages
    : dom.messages;
}

function wireMessageMenuContextToggle(menu) {
  if (!menu || menu.dataset.contextToggleBound === "true") return;
  menu.dataset.contextToggleBound = "true";
  menu.addEventListener("contextmenu", (event) => {
    event.preventDefault();
    if (activeMessageMenuElement === menu) hideMessageMenu();
  });
}

function getSelectedQuoteFragment(message, replyInput) {
  const content = getMessageMenuSource(message, replyInput)?.querySelector(".message__content");
  const selection = replyInput?.ownerDocument?.defaultView?.getSelection() || window.getSelection();
  if (!content || !selection?.rangeCount || selection.isCollapsed) return null;
  const range = selection.getRangeAt(0);
  if (!content.contains(range.startContainer) || !content.contains(range.endContainer)) return null;

  let start = getTextOffset(content, range.startContainer, range.startOffset);
  let end = getTextOffset(content, range.endContainer, range.endOffset);
  if (end < start) [start, end] = [end, start];
  const selectedText = content.textContent.slice(start, end);
  const leadingSpace = selectedText.length - selectedText.trimStart().length;
  const text = selectedText.trim();
  if (!text) return null;

  start += leadingSpace;
  end = start + text.length;
  return { text: text.slice(0, 180), start, end };
}

function getTextOffset(root, target, targetOffset) {
  let textOffset = 0;
  let result = 0;
  let found = false;
  const visit = (node) => {
    if (found) return;
    if (node === target) {
      if (node.nodeType === Node.TEXT_NODE) {
        result = textOffset + Math.max(0, Math.min(node.nodeValue.length, targetOffset));
      } else {
        for (let index = 0; index < Math.min(node.childNodes.length, targetOffset); index += 1) {
          textOffset += node.childNodes[index].textContent?.length || 0;
        }
        result = textOffset;
      }
      found = true;
      return;
    }
    if (node.nodeType === Node.TEXT_NODE) {
      textOffset += node.nodeValue.length;
      return;
    }
    for (const child of node.childNodes) visit(child);
  };
  visit(root);
  return result;
}

function clearMessageMenuSourceState() {
  currentMessageMenuSource?.classList.remove('message-menu--open');
  currentMessageMenuSource = null;
  document.querySelectorAll('.message-menu--open').forEach((item) => {
    item.classList.remove('message-menu--open');
  });
}

export function copyMessageText(message) {
  if (currentCopyImage && currentImageSource) {
    const imageDocument = currentImageElement?.ownerDocument || document;
    void copyMessageImageToClipboard(currentImageSource, imageDocument).then(
      () => logEvent("chat", "Imagen copiada."),
      () => logEvent("chat", "No se pudo copiar la imagen."),
    );
    return;
  }

  navigator.clipboard?.writeText(message.text || "").catch(() => {});
  logEvent("chat", "Mensaje copiado.");
}

function copyMessageImageToClipboard(source, targetDocument) {
  const targetWindow = targetDocument.defaultView || window;
  const clipboard = targetWindow.navigator.clipboard;
  const ClipboardItemConstructor = targetWindow.ClipboardItem;
  if (!clipboard?.write || !ClipboardItemConstructor) {
    return Promise.reject(new Error("El portapapeles de imágenes no está disponible."));
  }

  const imageBlob = getClipboardImageBlob(source, targetWindow, targetDocument);
  return clipboard.write([
    new ClipboardItemConstructor({ "image/png": imageBlob }),
  ]);
}

async function getClipboardImageBlob(source, targetWindow, targetDocument) {
  const sourceBlob = source.startsWith("data:")
    ? decodeMessageImageDataUrl(source, targetWindow)
    : await fetchMessageImageBlob(source, targetWindow);
  if (sourceBlob.type === "image/png") return sourceBlob;

  if (typeof targetWindow.createImageBitmap !== "function") {
    throw new Error("No se pudo convertir la imagen al formato del portapapeles.");
  }

  const bitmap = await targetWindow.createImageBitmap(sourceBlob);
  try {
    const canvas = targetDocument.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("No se pudo preparar la imagen para copiar.");
    context.drawImage(bitmap, 0, 0);
    return await new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error("No se pudo convertir la imagen para copiar."));
      }, "image/png");
    });
  } finally {
    bitmap.close?.();
  }
}

function decodeMessageImageDataUrl(source, targetWindow) {
  const match = /^data:([^,]*?),(.*)$/s.exec(source);
  if (!match) throw new Error("La imagen del mensaje tiene un formato de datos inválido.");

  const [, metadata, payload] = match;
  const mimeType = metadata.split(";")[0] || "text/plain";
  if (metadata.split(";").includes("base64")) {
    const binary = targetWindow.atob(payload);
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    return new targetWindow.Blob([bytes], { type: mimeType });
  }

  const bytes = new targetWindow.TextEncoder().encode(decodeURIComponent(payload));
  return new targetWindow.Blob([bytes], { type: mimeType });
}

async function fetchMessageImageBlob(source, targetWindow) {
  const response = await targetWindow.fetch(source);
  if (!response.ok) throw new Error("No se pudo obtener la imagen del mensaje.");
  return response.blob();
}

export function selectMessageText(message, replyInput = state.chat.menuReplyInput) {
  const bubble = getMessageMenuSource(message, replyInput)?.querySelector(".message__bubble");
  const selection = bubble?.ownerDocument?.defaultView?.getSelection() || window.getSelection();
  if (!bubble || !selection) return false;

  const textRoots = [...bubble.querySelectorAll(".message__text, .message__system-text, .message__link")]
    .filter((element) => {
      if (element.closest(".message__reply")) return false;
      return !element.parentElement?.closest(".message__text, .message__system-text");
    });
  if (!textRoots.length) return false;

  const range = bubble.ownerDocument.createRange();
  range.setStartBefore(textRoots[0]);
  range.setEndAfter(textRoots.at(-1));
  selection.removeAllRanges();
  selection.addRange(range);
  return true;
}
