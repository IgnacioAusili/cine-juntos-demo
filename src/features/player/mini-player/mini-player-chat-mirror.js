import { extendMessageHitArea } from "../../chat/messages/chat-message-interactions.js";
import { setInsideChatAutoExpandEnabled } from "../../chat/chat-layout.js";
import { submitMessageFrom } from "../../chat/composer/chat-message-input.js";
import { dom } from "../../../core/dom.js";
import { state } from "../../../core/state.js";
import { traceMiniPlayer } from "./mini-player-debug.js";
import {
  closeMiniEmojiPicker,
  handleMiniMessageReaction,
} from "./mini-player-chat-emoji.js";
import { markProxyControls } from "./mini-player-interface-mirror-sync.js";
import { wireMiniMessageReplies } from "./mini-player-chat-replies.js";
import {
  startSystemRollAnimations,
  SYSTEM_ROLL_INCOMING_FACE_INDEX,
} from "../../chat/system-messages/system-message-roll-visual.js";
import {
  animateMiniSystemGroupTransition,
  mirroredSystemGroupStates,
  normalizeMiniSystemGroupState,
  setMiniSystemGroupVisibility,
} from "./mini-player-chat-groups.js";
export {
  animateMiniSystemGroupTransition,
  normalizeMiniSystemGroupState,
  setMiniSystemGroupVisibility,
};
export { unwireMiniMessageReplies, wireMiniMessageReplies } from "./mini-player-chat-replies.js";
export { handleMiniMessageReaction, toggleMiniEmojiPicker } from "./mini-player-chat-emoji.js";
export { captureMiniEmojiSelection } from "./mini-player-chat-emoji.js";


function getMirrorChatInput(element) {
  return element.querySelector("#overlayMessageInput, [data-proxy-for=\"overlayMessageInput\"]");
}

export function isOverlayMessageInput(source, target) {
  return source.id === "playerChat" && target.id === "overlayMessageInput";
}

export function isOverlayMessageSubmit(source, target) {
  return source.id === "playerChat" && target.id === "overlayMessageSend";
}

export function isOverlayEmojiButton(source, target) {
  return source.id === "playerChat" && target.id === "overlayEmojiButton";
}

export function submitMirrorChat(source, element) {
  const mirrorInput = getMirrorChatInput(element);
  if (!mirrorInput) {
    traceMiniPlayer("chat-submit-failed", {
      hasMirrorInput: Boolean(mirrorInput),
      source: source.id || source.className,
    });
    return;
  }
  const submittedLength = String(mirrorInput.value || "").length;
  traceMiniPlayer("chat-submit-local", {
    submittedLength,
    mirrorInputDisabled: mirrorInput.disabled,
  });
  const composerUi = {
    counter: element.querySelector("#overlayCharCounter, [data-proxy-for=\"overlayCharCounter\"]"),
    form: mirrorInput.closest(".message-form.message-form--overlay"),
    sendButton: element.querySelector("#overlayMessageSend, [data-proxy-for=\"overlayMessageSend\"]"),
    messagesContainer: element.querySelector(".chat-message-list.chat-message-list--overlay"),
    syncPinnedScroll: false,
  };
  void submitMessageFrom(mirrorInput, {
    replyScopeOverride: "mini",
    isOverlay: true,
    composerUi,
    focusInput: false,
  });
}

export function getMirrorChatDraft(source, element) {
  return source.id === "playerChat" ? getMirrorChatInput(element)?.value || "" : "";
}

export function restoreMirrorChatDraft(source, element, draft) {
  if (source.id !== "playerChat") return;
  const input = getMirrorChatInput(element);
  if (input) input.value = draft;
}

export function wireMirrorChatScrollbar(element) {
  const messages = element.querySelector('.chat-message-list.chat-message-list--overlay');
  const shell = messages?.closest('.chat-message-list-shell');
  const track = shell?.querySelector(".chat-scrollbar");
  const thumb = shell?.querySelector('.chat-scrollbar__thumb');
  if (!messages || !shell || !track || !thumb) return;

  const syncScrollbar = () => {
    const overflow = messages.scrollHeight - messages.clientHeight;
    if (overflow <= 1) {
      shell.removeAttribute("data-scrollbar-visible");
      return;
    }
    const trackHeight = Math.max(0, track.clientHeight);
    const thumbHeight = Math.max(12, Math.min(trackHeight, Math.round(trackHeight * messages.clientHeight / messages.scrollHeight)));
    const top = Math.round((trackHeight - thumbHeight) * messages.scrollTop / overflow);
    thumb.style.height = `${thumbHeight}px`;
    thumb.style.transform = `translateY(${top}px)`;
    shell.setAttribute("data-scrollbar-visible", "true");
  };

  messages.addEventListener("scroll", syncScrollbar, { passive: true });
  syncScrollbar();
}

export function syncMirroredChatMessages(source, element) {
  const sourceMessages = source.querySelector('.chat-message-list.chat-message-list--overlay');
  const mirrorMessages = element.querySelector('.chat-message-list.chat-message-list--overlay');
  if (!sourceMessages || !mirrorMessages) return;
  const isInitialSync = !mirroredSystemGroupStates.has(element);
  const previousStates = [...mirrorMessages.querySelectorAll('.message__system-group-toggle')]
    .map((toggle) => toggle.getAttribute("aria-expanded"));
  const previousSourceStates = mirroredSystemGroupStates.get(element) || [];
  const nextSourceStates = [];
  const sourceRolls = [...sourceMessages.querySelectorAll('.message__system-roll-drum')];
  mirrorMessages.innerHTML = sourceMessages.innerHTML;
  resetMiniReplyGesturePresentation(mirrorMessages);
  markProxyControls(element, element.ownerDocument !== source.ownerDocument);
  mirrorMessages.querySelectorAll(".message").forEach((item) => {
    extendMessageHitArea(item, mirrorMessages);
  });
  if (isInitialSync) normalizeMiniSystemGroupState(mirrorMessages);
  replayActiveSystemMessageRolls(sourceRolls, mirrorMessages);
  wireMirrorChatScrollbar(element);
  wireMiniMessageReplies(sourceMessages, mirrorMessages, element);

  mirrorMessages.querySelectorAll('.message__system-group-toggle').forEach((toggle, index) => {
    const previous = previousStates[index];
    const sourceExpanded = toggle.getAttribute("aria-expanded") === "true";
    const expanded = previous == null
      ? sourceExpanded
      : previous === "true";
    nextSourceStates[index] = String(sourceExpanded);
    toggle.setAttribute("aria-expanded", String(expanded));
    setMiniSystemGroupVisibility(toggle, expanded);
    if (
      previousSourceStates[index] != null
      && previousSourceStates[index] !== String(sourceExpanded)
    ) {
      animateMiniSystemGroupTransition(toggle, expanded);
    }
  });
  mirroredSystemGroupStates.set(element, nextSourceStates);
}

export function resetMiniReplyGesturePresentation(messages) {
  if (!messages) return;
  const gestureClasses = [
    "message--reply-gesture-active",
    "message--swipe-dragging",
    "message--swipe-settling",
    "message--swipe-ready",
    "message--swipe-confirmed",
  ];
  messages.querySelectorAll(".message, .message *").forEach((element) => {
    gestureClasses.forEach((className) => element.classList.remove(className));
    element.removeAttribute("data-reply-swipe-state");
  });
  messages.querySelectorAll(
    ".message__bubble, .message__media-row, .message__meta, .message__time-anchor, .message__swipe-reply-hint-wrapper, .message__swipe-reply-hint",
  ).forEach((element) => {
    element.style.removeProperty("transform");
    element.style.removeProperty("transition");
    if (element.classList.contains("message__swipe-reply-hint")) {
      element.style.removeProperty("opacity");
    }
    if (element.classList.contains("message__swipe-reply-hint-wrapper")) {
      element.style.removeProperty("top");
    }
  });
}

function replayActiveSystemMessageRolls(sourceDrums, mirrorMessages) {
  const mirrorDrums = [...mirrorMessages.querySelectorAll('.message__system-roll-drum')];
  sourceDrums.forEach((sourceDrum, index) => {
    const sourceRotation = sourceDrum.getAnimations().find((animation) => (
      animation.playState === "running"
      || animation.playState === "paused"
      || animation.playState === "pending"
    ));
    const mirrorDrum = mirrorDrums[index];
    const stage = mirrorDrum?.closest('.message__system-roll-stage');
    const faces = [...(mirrorDrum?.querySelectorAll('.message__system-roll-face') || [])];
    const radius = Number.parseFloat(stage?.style.getPropertyValue("--system-roll-radius"));
    const previousFace = faces[0];
    const incomingFace = faces[SYSTEM_ROLL_INCOMING_FACE_INDEX];
    if (!sourceRotation || !mirrorDrum || !previousFace || !incomingFace || !radius) return;

    const mirrorAnimations = startSystemRollAnimations({
      drum: mirrorDrum,
      radius,
      previousFace,
      incomingFace,
    });
    syncAnimationTimeline(sourceRotation, mirrorAnimations.rotation);
    const sourceFaces = [...sourceDrum.querySelectorAll('.message__system-roll-face')];
    [sourceFaces[0], sourceFaces[SYSTEM_ROLL_INCOMING_FACE_INDEX]].forEach((sourceFace, index) => {
      const sourceFade = sourceFace?.getAnimations()[0];
      const mirrorFade = mirrorAnimations.faces[index];
      if (sourceFade && mirrorFade) syncAnimationTimeline(sourceFade, mirrorFade);
    });
  });
}

function syncAnimationTimeline(sourceAnimation, mirrorAnimation) {
  if (Number.isFinite(sourceAnimation.currentTime)) {
    mirrorAnimation.currentTime = sourceAnimation.currentTime;
  }
  if (sourceAnimation.playState === "paused") mirrorAnimation.pause();
}

export function handleMiniChatInteraction(element, eventTarget) {
  if (handleMiniMessageReaction(element, eventTarget)) return;

  const surface = element.closest(".mini-player-surface")
    || element.ownerDocument.querySelector(".mini-player-surface");
  const styleButton = eventTarget.closest?.("[data-chat-style]");
  if (surface && styleButton) {
    surface.dataset.chatStyle = styleButton.dataset.chatStyle;
    element.querySelectorAll("[data-chat-style]").forEach((button) => {
      button.classList.toggle("chat-style-toggle__button--active", button === styleButton);
    });
    dom.playerChat?.querySelectorAll("[data-chat-style]").forEach((button) => {
      button.classList.toggle(
        "chat-style-toggle__button--active",
        button.dataset.chatStyle === styleButton.dataset.chatStyle,
      );
    });
    return;
  }

  const groupToggle = eventTarget.closest?.('.message__system-group-toggle');
  if (groupToggle) {
    const toggleIndex = [...element.querySelectorAll('.message__system-group-toggle')].indexOf(groupToggle);
    dom.playerChat?.querySelectorAll('.message__system-group-toggle')?.[toggleIndex]?.click();
    return;
  }

  const autoExpand = eventTarget.closest?.("#insideChatAutoExpandSwitch, [data-proxy-for=\"insideChatAutoExpandSwitch\"]");
  if (autoExpand) {
    const enabled = autoExpand.getAttribute("aria-checked") !== "true";
    syncMiniChatAutoExpand(element.closest(".mini-player-surface"), enabled);
    setInsideChatAutoExpandEnabled(enabled);
    return;
  }

  const scrollButton = eventTarget.closest?.("#overlayScrollBottomBtn, [data-proxy-for=\"overlayScrollBottomBtn\"]");
  if (scrollButton) {
    const messages = element.querySelector('.chat-message-list.chat-message-list--overlay');
    if (messages) messages.scrollTop = messages.scrollHeight;
  }
}

export function toggleMiniChatOverlay(
  surface,
  visible = !surface.classList.contains('u-chat-inside-open'),
) {
  if (!visible) closeMiniEmojiPicker(surface);
  surface.classList.toggle('u-chat-inside-open', visible);
  const toggle = surface.querySelector("#playerChatToggleButton, [data-proxy-for=\"playerChatToggleButton\"]");
  if (toggle) {
    const label = visible ? "Ocultar chat (Tab)" : "Mostrar chat (Tab)";
    toggle.classList.toggle("player-chat-toggle--active", visible);
    toggle.setAttribute("aria-pressed", String(visible));
    toggle.dataset.tooltip = label;
    toggle.setAttribute("aria-label", label);
  }
}

export function syncMiniChatAutoExpand(surface, enabled = state.chat.autoExpandInsideEnabled) {
  const toggle = surface?.querySelector(
    "#insideChatAutoExpandSwitch, [data-proxy-for=\"insideChatAutoExpandSwitch\"]",
  );
  if (!toggle) return;
  toggle.classList.toggle("chat-auto-switch--active", Boolean(enabled));
  toggle.setAttribute("aria-checked", String(Boolean(enabled)));
}
