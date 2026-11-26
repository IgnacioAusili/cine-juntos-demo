import { dom } from "../../../core/dom.js";
import { isMobileKeyboardDiagnosticsEnabled } from "../../../core/debug-mode.js";
import { getDisplayName, logEvent, state } from "../../../core/state.js";
import { autoResizeMessageInput, handlePasteEvent, hideEmojiPicker, normalizeEmojiShortcodesInput, repositionEmojiPicker, submitMessageFrom, toggleEmojiPicker, updateCharCounter, wireComposerScrollbar } from "./chat-input.js";
import { setReplyTarget } from "../messages/chat-reply.js";
import { openMessageReactionPicker, pinMessageReactionHoverAtPointer, releasePinnedMessageReactionHover } from "../messages/chat-reactions.js";
import { copyMessageText, getActiveMessageMenuElement, getCurrentMessageMenuQuoteSelection, hideMessageMenu, openMessageMenuAudioAction, openMessageMenuImage, openMessageMenuImageAction, openMessageMenuLink, selectMessageText } from "../messages/message-menu.js";
import { focusChatInput } from "./chat-input-focus.js";
import { isMobileChatLayout } from "../chat-event-helpers.js";
import { wireChatFormatMenu } from "./chat-format-menu.js";
import { deleteRichEditorBackward, deleteRichEditorForward, getRichEditorSelection, insertRichEditorText, installRichEditor, moveRichEditorCaretOutOfQuote, normalizeRichEditorAutolinks, normalizeRichEditorMarkup, normalizeRichEditorTimecodes } from "./chat-rich-editor.js";
import { wireChatLinkConfirmation } from "../messages/chat-link-confirmation.js";
import { wireChatComposerDropTargets } from "./chat-composer-drag-drop.js";
import { getParticipantAccent } from "../messages/chat-participant-color.js";

export function handleMessageMenuAction(action) {
  const message = state.chat.menuMessage;
  if (!action || !message) return;

  if (action === "react") {
    const replyInput = state.chat.menuReplyInput;
    hideMessageMenu();
    window.requestAnimationFrame(() => openMessageReactionPicker(message, replyInput));
    return;
  }
  if (action === "copy") copyMessageText(message);
  if (action === "select-all") {
    selectMessageText(message, state.chat.menuReplyInput);
    hideMessageMenu();
    return;
  }
  if (action === "reply") setReplyTarget(message, state.chat.menuReplyInput);
  if (action === "quote-selection") {
    setReplyTarget(
      message,
      state.chat.menuReplyInput,
      getCurrentMessageMenuQuoteSelection(),
    );
  }
  if (action === "open-link") {
    openMessageMenuLink();
    return;
  }
  if (action === "open-image") {
    openMessageMenuImage();
    return;
  }
  if (["download-image", "expand-image"].includes(action)) {
    openMessageMenuImageAction(action);
    return;
  }
  if (["download-audio", "open-audio", "expand-audio"].includes(action)) {
    openMessageMenuAudioAction(action);
    return;
  }
  hideMessageMenu();
}

export function processComposerInput(input, {
  isOverlay = input === dom.overlayMessageInput,
  messagesContainer = isOverlay ? dom.overlayMessages : dom.messages,
  counter,
  form,
  sendButton,
  syncPinnedScroll = true,
} = {}) {
  normalizeRichEditorMarkup(input);
  normalizeRichEditorAutolinks(input);
  normalizeRichEditorTimecodes(input);
  normalizeEmojiShortcodesInput(input);
  autoResizeMessageInput(input, { isOverlay, messagesContainer, syncPinnedScroll });
  updateCharCounter(input, isOverlay, { counter, form, sendButton });
}

export function wireChatComposerEvents() {
  installRichEditor(dom.messageInput);
  installRichEditor(dom.overlayMessageInput);
  [dom.messageInput, dom.overlayMessageInput].filter(Boolean).forEach((input) => {
    input.style.setProperty("--participant-accent", getParticipantAccent(getDisplayName()));
  });
  wireChatComposerDropTargets();
  wireChatLinkConfirmation();
  const emojiSelections = new WeakMap();
  dom.messageEmojiButton.addEventListener("pointerdown", () => {
    emojiSelections.set(dom.messageEmojiButton, getRichEditorSelection(dom.messageInput));
  });
  dom.overlayEmojiButton.addEventListener("pointerdown", () => {
    emojiSelections.set(dom.overlayEmojiButton, getRichEditorSelection(dom.overlayMessageInput));
  });
dom.messageEmojiButton.addEventListener("click", () => {
  if (isMobileKeyboardDiagnosticsEnabled() && dom.sessionView?.dataset.chatDock === "bottom") {
    logEvent("mobile-keyboard-debug", `emoji:trigger-click ${JSON.stringify({ button: dom.messageEmojiButton.id, activeElement: document.activeElement?.id || document.activeElement?.tagName || null, inputFocused: document.activeElement === dom.messageInput })}`);
  }
  toggleEmojiPicker(dom.messageInput, dom.messageEmojiButton, emojiSelections.get(dom.messageEmojiButton));
});

dom.overlayEmojiButton.addEventListener("click", () => {
  toggleEmojiPicker(dom.overlayMessageInput, dom.overlayEmojiButton, emojiSelections.get(dom.overlayEmojiButton));
});

[dom.emojiPopover].forEach((popover) => {
  popover?.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();
      event.stopPropagation();
    },
    { passive: false },
  );

  popover?.addEventListener(
    "touchmove",
    (event) => {
      if (popover.classList.contains('emoji-popover--paged')) return;
      event.preventDefault();
      event.stopPropagation();
    },
    { passive: false },
  );
});

window.addEventListener(
  "scroll",
  (event) => {
    if (event.target.closest?.(".emoji-popover")) return;
    hideEmojiPicker();
  },
  { passive: true, capture: true },
);
window.addEventListener("resize", repositionEmojiPicker, { passive: true });
window.visualViewport?.addEventListener("resize", repositionEmojiPicker, {
  passive: true,
});
document.addEventListener("pointermove", releasePinnedMessageReactionHover, { passive: true });

document.addEventListener(
  "pointerdown",
  (event) => {
    if (dom.emojiPopover.hidden) return;
    if (dom.emojiPopover.contains(event.target)) return;
    if (event.target.closest('.icon-button--emoji-trigger')) return;

    pinMessageReactionHoverAtPointer(event);
    const activeEmojiInput = state.ui.activeEmojiInput;
    hideEmojiPicker();
    if (activeEmojiInput && !isMobileChatLayout()) {
      window.requestAnimationFrame(() => {
        focusChatInput(activeEmojiInput);
      });
    }
    event.preventDefault();
  },
  true,
);

document.addEventListener("click", (event) => {
  if (dom.emojiPopover.hidden) return;
  if (dom.emojiPopover.contains(event.target)) return;
  if (event.target.closest('.icon-button--emoji-trigger')) return;
  hideEmojiPicker();
});

document.addEventListener("keydown", (event) => {
  if (event.key !== "Tab" || dom.emojiPopover.hidden) return;
  hideEmojiPicker();
});

document.addEventListener("pointerdown", (event) => {
  const messageMenu = getActiveMessageMenuElement();
  if (!messageMenu || messageMenu.hidden || messageMenu.contains(event.target) || event.button === 2) return;
  hideMessageMenu();
}, true);

document.addEventListener("click", (event) => {
  const messageMenu = getActiveMessageMenuElement();
  if (!messageMenu || messageMenu.hidden) return;
  if (Date.now() - state.chat.messageMenuOpenedAt < 220) return;
  if (messageMenu.contains(event.target)) return;
  hideMessageMenu();
});

dom.messageMenu.addEventListener("click", (event) => {
  const action = event.target.closest("button")?.dataset.action;
  if (!action || !state.chat.menuMessage) return;
  if (action === "react") {
    event.preventDefault();
    event.stopPropagation();
  }
  handleMessageMenuAction(action);
});

dom.messageForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (isMobileKeyboardDiagnosticsEnabled() && dom.sessionView?.dataset.chatDock === "bottom") {
    logEvent("mobile-keyboard-debug", `submit:event ${JSON.stringify({ form: dom.messageForm.id, submitter: event.submitter?.id || null, activeElement: document.activeElement?.id || document.activeElement?.tagName || null, source: "main-form" })}`);
  }
  submitMessageFrom(dom.messageInput);
});

dom.overlayMessageForm.addEventListener("submit", (event) => {
  event.preventDefault();
  submitMessageFrom(dom.overlayMessageInput, {
    replyScopeOverride: event.currentTarget.dataset.replyScopeOverride || null,
  });
});

[dom.messageInput, dom.overlayMessageInput].forEach((input) => {
  const isOverlay = input === dom.overlayMessageInput;
  wireComposerScrollbar(input);
  input.addEventListener("input", () => {
    processComposerInput(input, { isOverlay });
  });
  input.addEventListener("paste", () =>
    window.setTimeout(() => {
      normalizeEmojiShortcodesInput(input);
      autoResizeMessageInput(input);
      updateCharCounter(input, isOverlay);
    }, 0),
  );
  input.addEventListener("paste", (event) => {
    const items = Array.from(event.clipboardData?.items || []);
    if (items.some((item) => item.type.includes("image") || item.type.startsWith("audio/"))) return;
    const text = event.clipboardData?.getData("text/plain");
    if (!text) return;
    event.preventDefault();
    insertRichEditorText(input, text);
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "Backspace" && !event.isComposing && !event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey) {
      if (deleteRichEditorBackward(input)) {
        event.preventDefault();
        return;
      }
    }
    if (event.key === "Delete" && !event.isComposing && !event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      deleteRichEditorForward(input);
      return;
    }
    if ((event.key === "ArrowLeft" || event.key === "ArrowRight") && !event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const direction = event.key === "ArrowLeft" ? "backward" : "forward";
      if (moveRichEditorCaretOutOfQuote(input, direction)) {
        event.preventDefault();
        return;
      }
    }
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (isMobileKeyboardDiagnosticsEnabled() && input === dom.messageInput && dom.sessionView?.dataset.chatDock === "bottom") {
        logEvent("mobile-keyboard-debug", `submit:enter ${JSON.stringify({ input: input.id, activeElement: document.activeElement?.id || document.activeElement?.tagName || null, isComposing: event.isComposing, valueLength: input.value.length })}`);
      }
      submitMessageFrom(input);
    }
  });
});

dom.videoPlayer?.addEventListener("durationchange", () => {
  [dom.messageInput, dom.overlayMessageInput].filter(Boolean).forEach(normalizeRichEditorTimecodes);
});
wireChatFormatMenu([dom.messageInput, dom.overlayMessageInput]);

dom.messageInput.addEventListener("paste", (event) =>
  handlePasteEvent(event, false),
);
dom.overlayMessageInput.addEventListener("paste", (event) =>
  handlePasteEvent(event, true),
);
}
