// Cableado de interacciones del mensaje: listeners de puntero, long-press y contextmenu.
// El motor de gesto vive en swipe-reply.js.
import { state } from "../../../core/state.js";
import { createSwipeReply } from "./swipe-reply.js";
import { getActiveMessageMenuElement, hideMessageMenu, showMessageMenu } from "./message-menu.js";
import { revealMessageReactionPicker } from "./chat-reactions.js";

const LONG_PRESS_DELAY = 560;
const messageSelectionWatcherDocuments = new WeakSet();

function watchMessageTextSelection(targetDocument = document) {
  if (messageSelectionWatcherDocuments.has(targetDocument)) return;
  messageSelectionWatcherDocuments.add(targetDocument);

  targetDocument.addEventListener("selectionchange", () => {
    targetDocument.querySelectorAll(".message--text-selected").forEach((item) => {
      item.classList.remove("message--text-selected");
    });

    const selection = targetDocument.defaultView?.getSelection();
    if (!selection || selection.isCollapsed || !selection.rangeCount) return;

    [selection.anchorNode, selection.focusNode].forEach((node) => {
      const element = node?.nodeType === 1 ? node : node?.parentElement;
      const item = element?.closest?.(".message__bubble")?.closest(".message");
      item?.classList.add("message--text-selected");
    });
  });
}

function getContextImage(event) {
  const image = event.target?.nodeType === 1
    ? event.target.closest(".message__media-link")?.querySelector(":scope > .message__media")
    : null;
  return {
    source: image?.currentSrc || image?.src || "",
    alt: image?.alt || "",
  };
}

export function extendMessageHitArea(item, container) {
  const containerStyle = container.ownerDocument.defaultView.getComputedStyle(container);
  const startInset = Number.parseFloat(containerStyle.paddingInlineStart) || 0;
  const endInset = Number.parseFloat(containerStyle.paddingInlineEnd) || 0;
  const totalInset = startInset + endInset;
  if (totalInset <= 0) return;

  // Keep message content in place while extending its hit area into the
  // container padding, so edge swipes still target the message article.
  item.classList.add("message--edge-hit-area");
  item.style.width = `calc(100% + ${totalInset}px)`;
  item.style.maxWidth = `calc(100% + ${totalInset}px)`;
  item.style.marginInlineStart = `${-startInset}px`;
  item.style.marginInlineEnd = `${-endInset}px`;
  item.style.paddingInlineStart = `${startInset}px`;
  item.style.paddingInlineEnd = `${endInset}px`;
}

export function wireMessageInteractions(
  bubble,
  message,
  hint,
  {
    setReplyTarget,
    replyInput,
    companions = [],
    interactionTarget = bubble,
    interactionBand = interactionTarget,
    interactionBands = [],
    allowSwipeInsideBubble = false,
  },
) {
  watchMessageTextSelection(interactionTarget.ownerDocument);
  const interactionDocument = interactionTarget.ownerDocument;
  const messageItem = interactionTarget.closest(".message");
  const isEmojiOnlyBubble = bubble.classList.contains("message__bubble--emoji-only");
  const swipeBands = [interactionBand, ...interactionBands].filter(Boolean);
  const swipe = createSwipeReply(bubble, hint, {
    onReply: () => setReplyTarget?.(message, replyInput),
    companions,
    pointerCaptureTarget: interactionTarget,
  });
  const imageClickSuppressionClass = "message--image-click-suppressed";
  let imagePressCandidate = null;
  let imageClickSuppressionTimer = null;
  let longPressPointerId = null;
  let longPressStart = null;
  let longPressTriggered = false;
  let textSelectionPointerId = null;
  let touchTapCandidate = null;

  function clearImageClickSuppression() {
    window.clearTimeout(imageClickSuppressionTimer);
    imageClickSuppressionTimer = null;
    messageItem?.classList.remove(imageClickSuppressionClass);
  }

  function suppressImageClick() {
    messageItem?.classList.add(imageClickSuppressionClass);
  }

  function trackImagePressMovement(event, finish = false) {
    if (imagePressCandidate?.pointerId === event.pointerId) {
      const movedX = event.clientX - imagePressCandidate.x;
      const movedY = event.clientY - imagePressCandidate.y;
      if (Math.hypot(movedX, movedY) > 10) suppressImageClick();
      if (finish) imagePressCandidate = null;
    }
  }

  function scheduleImageClickSuppressionClear() {
    if (!messageItem?.classList.contains(imageClickSuppressionClass)) return;
    window.clearTimeout(imageClickSuppressionTimer);
    imageClickSuppressionTimer = window.setTimeout(clearImageClickSuppression, 700);
  }

  function clearLongPress() {
    window.clearTimeout(state.chat.longPressTimer);
    state.chat.longPressTimer = null;
    state.chat.longPressStart = null;
    longPressPointerId = null;
    longPressStart = null;
  }

  function armLongPress(event) {
    longPressTriggered = false;
    longPressPointerId = event.pointerId;
    longPressStart = { x: event.clientX, y: event.clientY };
    const link = event.target.closest?.("a[href]");
    const linkHref = link && bubble.contains(link) ? link.href : "";
    state.chat.longPressStart = { x: event.clientX, y: event.clientY, message };
    window.clearTimeout(state.chat.longPressTimer);
    state.chat.longPressTimer = window.setTimeout(() => {
      if (
        longPressPointerId === event.pointerId
        && longPressStart
      ) {
        longPressTriggered = true;
        if (imagePressCandidate?.pointerId === event.pointerId) suppressImageClick();
        const image = getContextImage(event);
        showMessageMenu(message, event.clientX, event.clientY, replyInput, linkHref, image.source, image.alt);
      }
    }, LONG_PRESS_DELAY);
  }

  function isWithinInteractionBand(event) {
    if (swipeBands.includes(interactionTarget)) return true;
    return swipeBands.some((band) => {
      const rect = band.getBoundingClientRect();
      return event.clientY >= rect.top && event.clientY <= rect.bottom;
    });
  }

  // --- listeners ---

  interactionTarget.addEventListener("contextmenu", (event) => {
    if (!isWithinInteractionBand(event)) return;
    event.preventDefault();
    const activeMenu = getActiveMessageMenuElement();
    if (activeMenu && !activeMenu.hidden && activeMenu.ownerDocument === interactionTarget.ownerDocument) {
      hideMessageMenu();
      return;
    }
    const link = event.target.closest?.("a[href]");
    const linkHref = link && bubble.contains(link) ? link.href : "";
    const image = getContextImage(event);
    showMessageMenu(message, event.clientX, event.clientY, replyInput, linkHref, image.source, image.alt);
  });

  interactionTarget.addEventListener("dragstart", (event) => {
    const selection = interactionDocument.defaultView?.getSelection();
    if (
      selection
      && !selection.isCollapsed
      && (
        bubble.contains(selection.anchorNode)
        || bubble.contains(selection.focusNode)
      )
    ) {
      // El texto del chat se puede seleccionar, pero no convertir en arrastre nativo.
      event.preventDefault();
      return;
    }
    if (bubble.contains(event.target)) return;
    event.preventDefault();
  });

  interactionTarget.addEventListener("click", (event) => {
    if (longPressTriggered || messageItem?.classList.contains(imageClickSuppressionClass)) {
      longPressTriggered = false;
      clearImageClickSuppression();
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (!swipe.blockClick) return;
    swipe.blockClick = false;
    event.preventDefault();
    event.stopPropagation();
  }, true);

  interactionTarget.addEventListener("pointerdown", (event) => {
    longPressTriggered = false;
    clearImageClickSuppression();
    touchTapCandidate = null;
    if (event.button && event.button !== 0) return;
    if (!isWithinInteractionBand(event)) return;
    if (event.target?.nodeType === 1 && event.target.closest("button, input, textarea, select, [contenteditable='true']")) {
      return;
    }
    imagePressCandidate = event.target?.nodeType === 1 && event.target.closest(".message__media-link")
      ? { pointerId: event.pointerId, x: event.clientX, y: event.clientY }
      : null;
    if (event.target?.nodeType === 1 && event.target.closest(".message__audio-player")) {
      if (event.pointerType === "touch") {
        touchTapCandidate = {
          pointerId: event.pointerId,
          x: event.clientX,
          y: event.clientY,
        };
        armLongPress(event);
      }
      return;
    }
    if (event.pointerType === "touch") {
      touchTapCandidate = {
        pointerId: event.pointerId,
        x: event.clientX,
        y: event.clientY,
      };
    }
    if (event.pointerType !== "touch" && event.target?.nodeType === 1) {
      const contentTarget = event.target.closest(".message__content");
      // El bloque emoji-only también es zona de swipe, incluidos sus espacios vacíos.
      if (contentTarget && bubble.contains(contentTarget) && !isEmojiOnlyBubble) {
        // Deja que el navegador inicie la selección nativa en el texto del chat.
        textSelectionPointerId = event.pointerId;
        return;
      }
      const textMetaTarget = event.target.closest(".message__meta, .message__time-anchor");
      if (textMetaTarget && (textMetaTarget.matches(".message__meta") || bubble.contains(textMetaTarget))) {
        textSelectionPointerId = null;
        return;
      }
    }
    const horizontalMediaStrip = event.target?.nodeType === 1
      ? event.target.closest(".message__media-strip")
      : null;
    if (
      event.pointerType === "touch"
      && horizontalMediaStrip
      && horizontalMediaStrip.scrollWidth > horizontalMediaStrip.clientWidth
    ) {
      armLongPress(event);
      return;
    }
    if (!allowSwipeInsideBubble && bubble.contains(event.target)) {
      if (event.pointerType === "touch") armLongPress(event);
      return;
    }
    if (event.pointerType !== "touch") {
      event.preventDefault();
    }
    swipe.beginSwipe(event);
    if (event.pointerType === "touch") {
      armLongPress(event);
    } else {
      clearLongPress();
    }
  });

  interactionTarget.addEventListener("pointermove", (event) => {
    trackImagePressMovement(event);
    if (touchTapCandidate?.pointerId === event.pointerId) {
      const movedX = event.clientX - touchTapCandidate.x;
      const movedY = event.clientY - touchTapCandidate.y;
      if (Math.hypot(movedX, movedY) > 10) touchTapCandidate = null;
    }
    if (longPressStart && longPressPointerId === event.pointerId) {
      const movedX = event.clientX - longPressStart.x;
      const movedY = event.clientY - longPressStart.y;
      if (Math.hypot(movedX, movedY) > 10) clearLongPress();
    }
    if (!swipe.tracking || event.pointerId !== swipe.pointerId) return;
    swipe.updateSwipe(event.clientX, event.clientY);
    // Una vez confirmado el eje horizontal, impedir que el desplazamiento
    // diagonal siga propagándose al scroll de la página.
    if (swipe.directionLocked) event.preventDefault();
  });

  interactionTarget.addEventListener("pointerup", (event) => {
    trackImagePressMovement(event, true);
    const isTouchTap = touchTapCandidate?.pointerId === event.pointerId
      && Math.hypot(event.clientX - touchTapCandidate.x, event.clientY - touchTapCandidate.y) <= 10
      && !longPressTriggered
      && !swipe.blockClick;
    touchTapCandidate = null;
    clearLongPress();
    if (textSelectionPointerId === event.pointerId) {
      textSelectionPointerId = null;
      const timeTarget = event.target?.nodeType === 1
        ? event.target.closest(".message__time-anchor")
        : null;
      if (timeTarget && bubble.contains(timeTarget)) {
        const selection = interactionDocument.defaultView?.getSelection();
        if (selection) {
          const range = interactionDocument.createRange();
          range.selectNodeContents(bubble);
          selection.removeAllRanges();
          selection.addRange(range);
        }
      }
    }
    if (event.pointerId === swipe.pointerId) swipe.endSwipe();
    if (isTouchTap) revealMessageReactionPicker(interactionTarget.closest(".message") || interactionTarget);
    scheduleImageClickSuppressionClear();
  });

  interactionTarget.addEventListener("pointercancel", (event) => {
    trackImagePressMovement(event, true);
    if (touchTapCandidate?.pointerId === event.pointerId) touchTapCandidate = null;
    clearLongPress();
    if (textSelectionPointerId === event.pointerId) textSelectionPointerId = null;
    if (event.pointerId === swipe.pointerId) swipe.cancelSwipe(swipe.offset > 0);
    scheduleImageClickSuppressionClear();
  });

  interactionTarget.addEventListener("lostpointercapture", (event) => {
    trackImagePressMovement(event, true);
    touchTapCandidate = null;
    clearLongPress();
    textSelectionPointerId = null;
    if (swipe.tracking) {
      swipe.cancelSwipe(swipe.offset > 0);
    }
    scheduleImageClickSuppressionClear();
  });
}
