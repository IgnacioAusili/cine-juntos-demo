import { dom } from "../../../core/dom.js";
import { wireTouchHover } from "../../../core/touch-interactions.js";
import {
  getMirrorChatDraft,
  normalizeMiniSystemGroupState,
  restoreMirrorChatDraft,
  resetMiniReplyGesturePresentation,
  syncMiniChatAutoExpand,
  syncMirroredChatMessages,
  toggleMiniChatOverlay,
  unwireMiniMessageReplies,
  wireMiniMessageReplies,
  wireMirrorChatScrollbar,
} from "./mini-player-chat-mirror.js";
import { wireMiniPlayerMirrorInteractions } from "./mini-player-interface-mirror-interactions.js";
import {
  copyControlState,
  copyDynamicButtonPresentation,
  copyPlayerTimeLabels,
  copySeekProgressPresentation,
  copyVolumeProgressPresentation,
  isRangeBeingDragged,
  markProxyControls,
  syncMirrorComposerState,
} from "./mini-player-interface-mirror-sync.js";

const REPLY_GESTURE_CLASSES = new Set([
  "message--reply-gesture-active",
  "message--swipe-dragging",
  "message--swipe-settling",
  "message--swipe-ready",
  "message--swipe-confirmed",
]);
const REPLY_GESTURE_STYLE_PROPERTIES = new Set([
  "opacity",
  "top",
  "transform",
  "transition",
]);

function getMutationTargetElement(target) {
  return target?.nodeType === 1 ? target : target?.parentElement;
}

function hasOnlyReplyGestureClassChanges(record) {
  const previousClasses = new Set(String(record.oldValue || "").split(/\s+/).filter(Boolean));
  const currentClasses = new Set(record.target.classList);
  const changedClasses = [...new Set([...previousClasses, ...currentClasses])]
    .filter((className) => previousClasses.has(className) !== currentClasses.has(className));
  return changedClasses.length > 0
    && changedClasses.every((className) => REPLY_GESTURE_CLASSES.has(className));
}

function hasOnlyReplyGestureStyleChanges(record) {
  const previousStyle = record.target.ownerDocument.createElement("span").style;
  previousStyle.cssText = record.oldValue || "";
  const currentStyle = record.target.style;
  const properties = new Set();
  for (let index = 0; index < previousStyle.length; index += 1) properties.add(previousStyle.item(index));
  for (let index = 0; index < currentStyle.length; index += 1) properties.add(currentStyle.item(index));
  const changedProperties = [...properties].filter((property) => (
    previousStyle.getPropertyValue(property) !== currentStyle.getPropertyValue(property)
    || previousStyle.getPropertyPriority(property) !== currentStyle.getPropertyPriority(property)
  ));
  return changedProperties.length > 0
    && changedProperties.every((property) => REPLY_GESTURE_STYLE_PROPERTIES.has(property));
}

function shouldSyncChatMessageMutation(record) {
  const target = getMutationTargetElement(record.target);
  if (!target?.closest?.(".chat-message-list--overlay")) return false;
  if (record.type !== "attributes") return true;

  const message = target.closest(".message");
  if (!message) return true;
  if (record.attributeName === "data-reply-swipe-state") return false;
  if (record.attributeName === "class") return !hasOnlyReplyGestureClassChanges(record);
  if (record.attributeName === "style") return !hasOnlyReplyGestureStyleChanges(record);
  return true;
}

export function createInteractiveMirror(source, targetDocument) {
  const keepIds = targetDocument !== source.ownerDocument;
  const element = targetDocument.importNode(source, true);
  let isSyncing = false;
  let initialMiniSystemStateNormalized = false;
  let removeTouchVolumeHovers = [];

  const observer = new MutationObserver((records) => {
    if (source === dom.playerChat) {
      if (records.some(shouldSyncChatMessageMutation)) {
        syncMirroredChatMessages(source, element);
      } else if (records.some((record) => record.target.closest?.('.message-form.message-form--overlay'))) {
        syncMirrorComposerState(source, element);
      }
      return;
    }
    if (source === dom.playerBottomActions || source === dom.playerCenterActions) {
      syncState();
      return;
    }
    sync();
  });

  function sync() {
    if (isSyncing || isRangeBeingDragged(element)) return;
    isSyncing = true;
    const draft = getMirrorChatDraft(source, element);
    element.className = source.className;
    element.innerHTML = source.innerHTML;
    element.hidden = source.hidden;
    if (source.hasAttribute("aria-hidden")) {
      element.setAttribute("aria-hidden", source.getAttribute("aria-hidden"));
    } else {
      element.removeAttribute("aria-hidden");
    }
    if (source === dom.playerChat && !initialMiniSystemStateNormalized) {
      normalizeMiniSystemGroupState(element);
      initialMiniSystemStateNormalized = true;
    }
    if (source === dom.playerChat) {
      resetMiniReplyGesturePresentation(element.querySelector('.chat-message-list.chat-message-list--overlay'));
    }
    markProxyControls(element, keepIds);
    copyControlState(source, element);
    copyVolumeProgressPresentation(source, element);
    if (source === dom.playerBottomActions || source === dom.playerCenterActions) {
      copyDynamicButtonPresentation(source, element);
    }
    removeTouchVolumeHovers.forEach((removeTouchHover) => removeTouchHover());
    removeTouchVolumeHovers = source === dom.playerBottomActions
      ? Array.from(element.querySelectorAll(".player-volume-group"), (volumeGroup) => (
        wireTouchHover(volumeGroup, { activeClass: "volume-hovered" })
      ))
      : [];
    if (source === dom.playerActions) {
      const surface = element.closest(".mini-player-surface");
      if (surface) {
        toggleMiniChatOverlay(surface, surface.classList.contains('u-chat-inside-open'));
      }
    }
    restoreMirrorChatDraft(source, element, draft);
    wireMirrorChatScrollbar(element);
    if (source === dom.playerChat) {
      const sourceMessages = source.querySelector('.chat-message-list.chat-message-list--overlay');
      const mirrorMessages = element.querySelector('.chat-message-list.chat-message-list--overlay');
      if (sourceMessages && mirrorMessages) wireMiniMessageReplies(sourceMessages, mirrorMessages, element);
      syncMiniChatAutoExpand(element.closest(".mini-player-surface"));
    }
    isSyncing = false;
  }

  function syncState() {
    copyControlState(source, element);
    copyPlayerTimeLabels(source, element);
    copySeekProgressPresentation(source, element);
    copyVolumeProgressPresentation(source, element);
    if (source === dom.playerBottomActions || source === dom.playerCenterActions) {
      copyDynamicButtonPresentation(source, element);
    }
  }

  const removeInteractions = wireMiniPlayerMirrorInteractions({
    source,
    element,
    sync,
    syncState,
  });
  observer.observe(source, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeOldValue: true,
    characterData: true,
  });
  sync();

  return {
    element,
    source,
    sync,
    syncState,
    restore() {
      observer.disconnect();
      if (source === dom.playerChat) unwireMiniMessageReplies(element);
      removeTouchVolumeHovers.forEach((removeTouchHover) => removeTouchHover());
      removeInteractions();
      element.remove();
    },
  };
}
