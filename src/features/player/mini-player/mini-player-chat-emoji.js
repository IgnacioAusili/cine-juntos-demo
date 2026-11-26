import { dom } from "../../../core/dom.js";
import { focusChatInput } from "../../chat/composer/chat-input-focus.js";
import { getRichEditorSelection, insertRichEditorText } from "../../chat/composer/chat-rich-editor.js";
import { toggleMessageReaction } from "../../chat/messages/chat-reactions.js";
import { traceMiniPlayer } from "./mini-player-debug.js";

const EMOJI_POPOVER_TAIL_INSET_PX = 12;
const EMOJI_POPOVER_TRANSITION_MS = 150;
const MOBILE_CHAT_LAYOUT_QUERY = "(max-width: 980px)";
const miniEmojiPopoverHideTimers = new WeakMap();
const miniEmojiSelections = new WeakMap();
const miniEmojiPopoverStates = new WeakMap();

function isMobileChatLayout() { return Boolean(window.matchMedia && window.matchMedia(MOBILE_CHAT_LAYOUT_QUERY).matches); }
function getMirrorChatInput(element) { return element.querySelector("#overlayMessageInput, [data-proxy-for=\"overlayMessageInput\"]"); }

export function toggleMiniEmojiPicker(element) {
  const surface = element.closest(".mini-player-surface");
  const input = getMirrorChatInput(element);
  if (!surface || !input) {
    traceMiniPlayer("emoji-toggle-failed", { hasSurface: Boolean(surface), hasInput: Boolean(input) });
    return;
  }

  const popover = getMiniEmojiPopover(surface);
  if (!popover.hidden) {
    traceMiniPlayer("emoji-popover-close-request", {
      optionCount: popover.querySelectorAll(".emoji-popover__option").length,
      hasTrack: Boolean(popover.querySelector(".emoji-popover__track")),
    });
    hideMiniEmojiPopover(popover);
    return;
  }

  resetMiniEmojiPopoverPosition(popover);
  popover.dataset.mode = "insert";
  popover.setAttribute("aria-label", "Selector de emojis");
  setMiniEmojiOptionLabels(popover, "Insertar");
  const savedSelection = miniEmojiSelections.get(element)
    || (input.isContentEditable ? getRichEditorSelection(input) : null);
  const selectionStart = savedSelection?.start ?? input.selectionStart ?? input.value.length;
  const selectionEnd = savedSelection?.end ?? input.selectionEnd ?? input.value.length;
  const hideTimer = miniEmojiPopoverHideTimers.get(popover);
  if (hideTimer) {
    window.clearTimeout(hideTimer);
    miniEmojiPopoverHideTimers.delete(popover);
  }
  popover.hidden = false;
  popover.classList.remove('emoji-popover--closing');
  const anchor = element.querySelector(
    "#overlayEmojiButton, [data-proxy-for=\"overlayEmojiButton\"]",
  );
  if (anchor) {
    const popoverRect = popover.getBoundingClientRect();
    const anchorRect = anchor.getBoundingClientRect();
    const anchorOffset = Math.min(
      popoverRect.width - EMOJI_POPOVER_TAIL_INSET_PX,
      Math.max(
        EMOJI_POPOVER_TAIL_INSET_PX,
        anchorRect.left + anchorRect.width / 2 - popoverRect.left,
      ),
    );
    popover.dataset.placement = popoverRect.bottom <= anchorRect.top
      ? "top"
      : "bottom";
    popover.style.setProperty("--emoji-popover-anchor-x", `${anchorOffset}px`);
  }
  window.requestAnimationFrame(() => {
    if (popover.hidden || popover.classList.contains('emoji-popover--closing')) return;
    popover.classList.add('emoji-popover--open');
  });
  if (!isMobileChatLayout()) {
    requestAnimationFrame(() => focusChatInput(input, selectionStart, selectionEnd));
  }
  const track = popover.querySelector(".emoji-popover__track");
  const rect = popover.getBoundingClientRect();
  traceMiniPlayer("emoji-popover-opened", {
    hidden: popover.hidden,
    className: popover.className,
    optionCount: popover.querySelectorAll(".emoji-popover__option").length,
    hasTrack: Boolean(track),
    trackClientWidth: track?.clientWidth ?? null,
    trackScrollWidth: track?.scrollWidth ?? null,
    bounds: { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) },
    background: window.getComputedStyle(popover).backgroundColor,
  });
  window.requestAnimationFrame(() => {
    if (popover.hidden || popover.classList.contains('emoji-popover--closing')) return;
    const renderedRect = popover.getBoundingClientRect();
    traceMiniPlayer("emoji-popover-render-frame", {
      hidden: popover.hidden,
      className: popover.className,
      optionCount: popover.querySelectorAll(".emoji-popover__option").length,
      trackClientWidth: track?.clientWidth ?? null,
      trackScrollWidth: track?.scrollWidth ?? null,
      bounds: { x: Math.round(renderedRect.x), y: Math.round(renderedRect.y), width: Math.round(renderedRect.width), height: Math.round(renderedRect.height) },
    });
  });
}

function hideMiniEmojiPopover(popover, { immediate = false } = {}) {
  if (!popover) return;
  const isClosing = popover.classList.contains('emoji-popover--closing');
  if ((popover.hidden && !isClosing) || (isClosing && !immediate)) return;
  const pickerState = miniEmojiPopoverStates.get(popover);
  if (pickerState?.anchor) setMiniReactionTriggerState(pickerState.anchor, false);
  miniEmojiPopoverStates.delete(popover);
  const hideTimer = miniEmojiPopoverHideTimers.get(popover);
  if (hideTimer) {
    window.clearTimeout(hideTimer);
    miniEmojiPopoverHideTimers.delete(popover);
  }

  const finishHide = () => {
    popover.hidden = true;
    popover.classList.remove('emoji-popover--closing');
    popover.dataset.placement = "";
    popover.dataset.mode = "";
    popover.style.removeProperty("--emoji-popover-anchor-x");
    resetMiniEmojiPopoverPosition(popover);
    miniEmojiPopoverHideTimers.delete(popover);
  };
  if (immediate) {
    popover.classList.remove('emoji-popover--open');
    finishHide();
    return;
  }
  popover.classList.remove('emoji-popover--open');
  popover.classList.add('emoji-popover--closing');
  const nextHideTimer = window.setTimeout(() => {
    finishHide();
  }, EMOJI_POPOVER_TRANSITION_MS);
  miniEmojiPopoverHideTimers.set(popover, nextHideTimer);
}

export function closeMiniEmojiPicker(surface) {
  const popover = surface?.querySelector('.emoji-popover--mini');
  if (popover) hideMiniEmojiPopover(popover, { immediate: true });
}

function getMiniEmojiPopover(surface) {
  let popover = surface.querySelector('.emoji-popover--mini');
  if (popover) return popover;

  popover = surface.ownerDocument.createElement("div");
  popover.className = 'emoji-popover emoji-popover--mini';
  popover.hidden = true;
  popover.setAttribute("aria-label", "Selector de emojis");
  const fog = surface.ownerDocument.createElement("span");
  fog.className = 'emoji-popover__fog';
  fog.setAttribute("aria-hidden", "true");
  popover.append(fog);
  const sourcePopover = dom.emojiPopover;
  const sourceTrack = sourcePopover?.querySelector(".emoji-popover__track");
  if (sourceTrack) {
    popover.classList.toggle(
      "emoji-popover--paged",
      sourcePopover.classList.contains("emoji-popover--paged"),
    );
    popover.append(surface.ownerDocument.importNode(sourceTrack, true));
  }
  popover.addEventListener("mousedown", (event) => event.preventDefault());
  popover.addEventListener("click", (event) => {
    const option = event.target.closest?.(".emoji-popover__option");
    const pickerState = miniEmojiPopoverStates.get(popover);
    if (!option) return;
    if (pickerState?.mode === "reaction") {
      toggleMessageReaction(pickerState.sourceMessage, option.textContent);
      hideMiniEmojiPopover(popover);
      return;
    }
    insertMiniEmoji(surface, option);
  });
  surface.append(popover);
  return popover;
}

export function handleMiniMessageReaction(element, target) {
  const pickerButton = target.closest?.(".message__reaction-picker");
  if (pickerButton) {
    toggleMiniMessageReactionPicker(element, pickerButton);
    return true;
  }

  const reactionChip = target.closest?.(".message__reaction-chip");
  if (!reactionChip) return false;

  toggleMessageReaction(
    findSourceMessage(reactionChip.closest(".message")),
    reactionChip.dataset.emoji,
  );
  return true;
}

export function openMiniMessageReactionPicker(mirrorMessage) {
  const anchor = mirrorMessage?.querySelector(".message__reaction-picker");
  if (!anchor) return;
  toggleMiniMessageReactionPicker(mirrorMessage, anchor);
}

function toggleMiniMessageReactionPicker(element, anchor) {
  const surface = element.closest(".mini-player-surface");
  const sourceMessage = findSourceMessage(anchor.closest(".message"));
  if (!surface || !sourceMessage) return;

  const popover = getMiniEmojiPopover(surface);
  const currentState = miniEmojiPopoverStates.get(popover);
  if (!popover.hidden && currentState?.anchor === anchor) {
    hideMiniEmojiPopover(popover);
    return;
  }

  const hideTimer = miniEmojiPopoverHideTimers.get(popover);
  if (hideTimer) {
    window.clearTimeout(hideTimer);
    miniEmojiPopoverHideTimers.delete(popover);
  }
  if (currentState?.anchor) setMiniReactionTriggerState(currentState.anchor, false);

  popover.hidden = false;
  popover.classList.remove("emoji-popover--closing");
  popover.dataset.mode = "reaction";
  popover.setAttribute("aria-label", "Selector de reacciones");
  setMiniEmojiOptionLabels(popover, "Reaccionar con");
  miniEmojiPopoverStates.set(popover, { mode: "reaction", anchor, sourceMessage });
  setMiniReactionTriggerState(anchor, true);
  positionMiniReactionPopover(popover, anchor, surface);
  window.requestAnimationFrame(() => {
    if (!popover.hidden && !popover.classList.contains("emoji-popover--closing")) {
      popover.classList.add("emoji-popover--open");
    }
  });
}

function findSourceMessage(mirrorMessage) {
  const messageId = mirrorMessage?.dataset.messageId;
  if (!messageId || !dom.overlayMessages) return null;
  return [...dom.overlayMessages.querySelectorAll(".message")]
    .find((item) => item.dataset.messageId === messageId) || null;
}

function setMiniReactionTriggerState(button, active) {
  button.classList.toggle("message__reaction-picker--open", active);
  button.setAttribute("aria-expanded", String(active));
}

function positionMiniReactionPopover(popover, anchor, surface) {
  const surfaceRect = surface.getBoundingClientRect();
  const anchorRect = anchor.getBoundingClientRect();
  const edge = 8;
  const width = popover.offsetWidth;
  const height = popover.offsetHeight;
  const desiredLeft = anchorRect.left - surfaceRect.left + (anchorRect.width - width) / 2;
  const maxLeft = Math.max(edge, surface.clientWidth - width - edge);
  const left = Math.min(maxLeft, Math.max(edge, desiredLeft));
  const aboveTop = anchorRect.top - surfaceRect.top - height - edge;
  const opensBelow = aboveTop < edge;
  const desiredTop = opensBelow
    ? anchorRect.bottom - surfaceRect.top + edge
    : aboveTop;
  const maxTop = Math.max(edge, surface.clientHeight - height - edge);
  const top = Math.min(maxTop, Math.max(edge, desiredTop));
  const anchorOffset = Math.min(
    Math.max(edge, width - edge),
    Math.max(edge, anchorRect.left - surfaceRect.left + anchorRect.width / 2 - left),
  );

  popover.style.setProperty("--mini-player-reaction-popover-left", `${left}px`);
  popover.style.setProperty("--mini-player-reaction-popover-top", `${top}px`);
  popover.style.setProperty("--emoji-popover-anchor-x", `${anchorOffset}px`);
  popover.dataset.placement = opensBelow ? "bottom" : "top";
}

function resetMiniEmojiPopoverPosition(popover) {
  ["--mini-player-reaction-popover-left", "--mini-player-reaction-popover-top"].forEach((property) => {
    popover.style.removeProperty(property);
  });
}

function setMiniEmojiOptionLabels(popover, action) {
  popover.querySelectorAll(".emoji-popover__option").forEach((option) => {
    option.setAttribute("aria-label", `${action} ${option.textContent}`);
  });
}

function insertMiniEmoji(surface, target) {
  const option = target.closest?.('.emoji-popover__option');
  const input = surface.querySelector("#overlayMessageInput, [data-proxy-for=\"overlayMessageInput\"]");
  if (!option || !input) {
    traceMiniPlayer("emoji-insert-failed", { hasOption: Boolean(option), hasInput: Boolean(input) });
    return;
  }
  traceMiniPlayer("emoji-selected", {
    emoji: option.textContent,
    inputKind: input.isContentEditable ? "contenteditable" : input.type || input.tagName.toLowerCase(),
    inputLengthBefore: input.isContentEditable ? input.textContent.length : input.value.length,
  });

  if (input.isContentEditable) {
    insertRichEditorText(input, option.textContent, miniEmojiSelections.get(surface));
    miniEmojiSelections.delete(surface);
    hideMiniEmojiPopover(surface.querySelector('.emoji-popover--mini'));
    return;
  }

  const start = input.selectionStart ?? input.value.length;
  const end = input.selectionEnd ?? input.value.length;
  input.value = `${input.value.slice(0, start)}${option.textContent}${input.value.slice(end)}`;
  const position = start + option.textContent.length;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  if (isMobileChatLayout()) {
    input.setSelectionRange?.(position, position);
  } else {
    focusChatInput(input, position, position);
  }
  hideMiniEmojiPopover(surface.querySelector('.emoji-popover--mini'));
}

export function captureMiniEmojiSelection(element) {
  const input = element?.querySelector("#overlayMessageInput, [data-proxy-for=\"overlayMessageInput\"]");
  if (input?.isContentEditable) miniEmojiSelections.set(element, getRichEditorSelection(input));
}
