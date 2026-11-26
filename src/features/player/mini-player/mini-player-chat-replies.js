import { setReplyTarget } from "../../chat/messages/chat-reply.js";
import { registerReplyPreviewContainer } from "../../chat/messages/chat-reply-preview.js";
import {
  createMiniMessageMenu,
  getActiveMessageMenuElement,
  hideMessageMenu,
} from "../../chat/messages/message-menu.js";
import { wireMessageInteractions } from "../../chat/messages/chat-message-interactions.js";
import { handleMessageMenuAction } from "../../chat/composer/chat-composer-events.js";
import { setMiniSystemGroupVisibility, animateMiniSystemGroupTransition } from "./mini-player-chat-groups.js";
import { openMiniMessageReactionPicker } from "./mini-player-chat-emoji.js";
import { state } from "../../../core/state.js";

const miniReplyPreviewRegistrations = new WeakMap();

export function wireMiniMessageReplies(sourceMessages, mirrorMessages, surfaceElement) {
  const mirrorInput = surfaceElement.querySelector("#overlayMessageInput, [data-proxy-for=\"overlayMessageInput\"]");
  if (!mirrorInput) return;
  const mirrorPreview = surfaceElement.querySelector("#overlayReplyPreview, [data-proxy-for=\"overlayReplyPreview\"]");
  const currentRegistration = miniReplyPreviewRegistrations.get(surfaceElement);
  if (mirrorPreview && currentRegistration?.container !== mirrorPreview) {
    currentRegistration?.unregister();
    miniReplyPreviewRegistrations.set(surfaceElement, {
      container: mirrorPreview,
      unregister: registerReplyPreviewContainer(
        "mini",
        mirrorPreview,
        mirrorMessages,
        (replyTarget) => scrollMiniMirrorToMessage(replyTarget.id, mirrorMessages),
      ),
    });
  }
  wireMiniMessageMenu(createMiniMessageMenu(surfaceElement.ownerDocument), mirrorMessages);

  mirrorMessages.querySelectorAll(".message").forEach((mirrorItem) => {
    if (mirrorItem.classList.contains('message--system-group-member') && mirrorItem.dataset.groupClickWired !== "true") {
      mirrorItem.dataset.groupClickWired = "true";
      mirrorItem.addEventListener("click", (event) => {
        if (event.target.closest?.("button, input, textarea, select, [contenteditable='true']")) return;
        const toggle = findMiniGroupToggle(mirrorItem);
        if (!toggle || toggle.classList.contains('u-transitioning')) return;
        event.stopPropagation();
        const expanded = toggle.getAttribute("aria-expanded") !== "true";
        toggle.setAttribute("aria-expanded", String(expanded));
        setMiniSystemGroupVisibility(toggle, expanded);
        animateMiniSystemGroupTransition(toggle, expanded);
      });
    }
    const sourceItem = sourceMessages.querySelector(`[data-message-id="${CSS.escape(mirrorItem.dataset.messageId || "")}"]`);
    const message = sourceItem?._chatMessage;
    const isMediaOnly = mirrorItem.classList.contains("message--media-only");
    const bubble = mirrorItem.querySelector('.message__bubble, .message__media-strip');
    const hint = mirrorItem.querySelector('.message__swipe-reply-hint');
    const row = mirrorItem.querySelector('.message__bubble-row, .message__media-row');
    if (!message || !bubble || !hint || !row || mirrorItem.dataset.replyWired === "true") return;
    mirrorItem.dataset.replyWired = "true";
    wireMessageInteractions(bubble, message, hint, {
      setReplyTarget,
      replyInput: mirrorInput,
      companions: isMediaOnly
        ? [mirrorItem.querySelector('.message__meta'), mirrorItem.querySelector('.message__time-anchor')].filter(Boolean)
        : [mirrorItem.querySelector('.message__meta')].filter(Boolean),
      interactionTarget: mirrorItem,
      interactionBand: mirrorItem,
      allowSwipeInsideBubble: true,
    });
  });
}

export function unwireMiniMessageReplies(surfaceElement) {
  miniReplyPreviewRegistrations.get(surfaceElement)?.unregister();
  miniReplyPreviewRegistrations.delete(surfaceElement);
  const menu = surfaceElement.ownerDocument.querySelector("[data-mini-player-message-menu=\"true\"]");
  if (!menu) return;
  if (getActiveMessageMenuElement() === menu) hideMessageMenu();
  menu._miniMessageMenuController?.abort();
  menu.remove();
}

function wireMiniMessageMenu(menu, mirrorMessages) {
  if (menu.dataset.miniMessageMenuWired === "true") return;
  menu.dataset.miniMessageMenuWired = "true";
  menu.addEventListener("contextmenu", (event) => {
    event.preventDefault();
    if (getActiveMessageMenuElement() === menu) hideMessageMenu();
  });
  menu.addEventListener("click", (event) => {
    const action = event.target.closest?.("button")?.dataset.action;
    if (!action || !state.chat.menuMessage) return;
    event.preventDefault();
    event.stopPropagation();
    if (action === "react") {
      const messageId = String(state.chat.menuMessage.id || "");
      const mirrorItem = [...mirrorMessages.querySelectorAll(".message")]
        .find((item) => item.dataset.messageId === messageId);
      hideMessageMenu();
      if (mirrorItem) openMiniMessageReactionPicker(mirrorItem);
      return;
    }
    handleMessageMenuAction(action);
  });

  const targetDocument = menu.ownerDocument;
  const controller = new targetDocument.defaultView.AbortController();
  menu._miniMessageMenuController = controller;
  targetDocument.addEventListener("pointerdown", (event) => {
    if (
      getActiveMessageMenuElement() !== menu
      || menu.hidden
      || menu.contains(event.target)
      || event.button === 2
    ) return;
    hideMessageMenu();
  }, { capture: true, signal: controller.signal });
  targetDocument.addEventListener("click", (event) => {
    if (
      getActiveMessageMenuElement() !== menu
      || menu.hidden
      || Date.now() - state.chat.messageMenuOpenedAt < 220
      || menu.contains(event.target)
    ) return;
    hideMessageMenu();
  }, { signal: controller.signal });
}

function scrollMiniMirrorToMessage(messageId, container) {
  const target = Array.from(container?.children || []).find(
    (item) => item.dataset.messageId === messageId,
  );
  if (!target) return;

  if (target.classList.contains('message--system-group-collapsed-item')) {
    const toggle = findMiniGroupToggle(target);
    if (toggle) {
      setMiniSystemGroupVisibility(toggle, true);
      animateMiniSystemGroupTransition(toggle, true);
    }
  }

  const targetTop = target.offsetTop;
  const targetBottom = targetTop + target.offsetHeight;
  const viewTop = container.scrollTop;
  const viewBottom = viewTop + container.clientHeight;
  if (targetTop < viewTop || targetBottom > viewBottom) {
    container.scrollTo({
      top: Math.max(0, targetTop - container.clientHeight / 2 + target.offsetHeight / 2),
      behavior: "smooth",
    });
  }

  highlightMiniOverlayMessage(container, target);
}

function findMiniGroupToggle(item) {
  const items = [item];
  let current = item.previousElementSibling;
  while (current?.classList.contains("message") && current.classList.contains('message--system')) {
    items.unshift(current);
    current = current.previousElementSibling;
  }
  current = item.nextElementSibling;
  while (current?.classList.contains("message") && current.classList.contains('message--system')) {
    items.push(current);
    current = current.nextElementSibling;
  }
  return items.map((groupItem) => groupItem.querySelector('.message__system-group-toggle')).find(Boolean) || null;
}

function highlightMiniOverlayMessage(container, element) {
  container.querySelectorAll(".message-highlight--overlay").forEach((highlight) => highlight.remove());
  const highlight = document.createElement("div");
  highlight.className = "message-highlight message-highlight--overlay";
  highlight.style.top = `${Math.max(0, element.offsetTop - 2)}px`;
  highlight.style.height = `${element.offsetHeight + 4}px`;
  container.append(highlight);
  window.setTimeout(() => highlight.remove(), 2600);
}
