import { dom } from "../../core/dom.js";
import { state } from "../../core/state.js";
import { setSyncStatus } from "../session/session-ui.js";
import { sanitizeRoomInput } from "./room-input.js";
import { encodeFirebaseConfig } from "./room-firebase-access.js";

let inviteCopyFeedbackTimer = 0;
let inviteCopyAnimationTimer = 0;
let inviteCopyAnimationEndTarget = null;
let inviteCopyAnimationEndHandler = null;
let inviteCopyAnimationQueued = false;

function clearInviteCopyAnimationEndListener() {
  if (inviteCopyAnimationEndTarget && inviteCopyAnimationEndHandler) {
    inviteCopyAnimationEndTarget.removeEventListener("animationend", inviteCopyAnimationEndHandler);
  }
  inviteCopyAnimationEndTarget = null;
  inviteCopyAnimationEndHandler = null;
}

export async function copyInvite() {
  const roomFromUrl = sanitizeRoomInput(new URL(window.location.href).searchParams.get("room"));
  const roomCode = state.session.activeRoom || roomFromUrl;
  if (!roomCode || dom.sessionView?.hidden) {
    setSyncStatus("Primero entra a una sala.");
    return;
  }
  const invite = new URL(window.location.href);
  invite.searchParams.set("room", roomCode);
  let encodedConfig;
  try {
    encodedConfig = await encodeFirebaseConfig();
  } catch (error) {
    setSyncStatus(error?.message || "No se pudo cifrar la configuración para generar la invitación.");
    return;
  }
  if (encodedConfig) invite.searchParams.set("fb", encodedConfig);
  else invite.searchParams.delete("fb");
  if (!await copyTextToClipboard(invite.toString())) return;
  setInviteCopyFeedback(true);
  setSyncStatus("Invitacion copiada.");
}

async function copyTextToClipboard(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Chrome Android puede rechazar Clipboard API tras una transición de foco.
  }

  const fallbackInput = document.createElement("textarea");
  fallbackInput.value = text;
  fallbackInput.setAttribute("readonly", "");
  fallbackInput.setAttribute("aria-hidden", "true");
  Object.assign(fallbackInput.style, {
    position: "fixed",
    top: "0",
    left: "0",
    width: "1px",
    height: "1px",
    padding: "0",
    border: "0",
    opacity: "0",
    pointerEvents: "none",
  });
  document.body.append(fallbackInput);
  fallbackInput.focus({ preventScroll: true });
  fallbackInput.select();
  const copied = (() => {
    try {
      return document.execCommand("copy");
    } catch {
      return false;
    }
  })();
  fallbackInput.remove();
  return copied;
}

export function setInviteCopyFeedback(active) {
  if (!dom.copyInviteButton) return;

  if (active && dom.copyInviteButton.classList.contains('room-chip__copy--animating')) {
    inviteCopyAnimationQueued = true;
    return;
  }

  window.clearTimeout(inviteCopyFeedbackTimer);
  window.clearTimeout(inviteCopyAnimationTimer);
  clearInviteCopyAnimationEndListener();
  inviteCopyAnimationQueued = false;
  dom.copyInviteButton.dataset.copied = active ? "true" : "false";
  dom.copyInviteButton.classList.remove('room-chip__copy--animating');
  if (!active) return;

  void dom.copyInviteButton.offsetWidth;
  dom.copyInviteButton.classList.add('room-chip__copy--animating');
  const animationTarget = dom.copyInviteButton.querySelector('.room-chip__copy-motion')
    || dom.copyInviteButton.querySelector('.room-chip__copy-main');
  const finishCopyAnimation = (event) => {
    if (event && event.animationName !== "roomChipCopyLift") return;
    clearInviteCopyAnimationEndListener();
    window.clearTimeout(inviteCopyAnimationTimer);
    inviteCopyAnimationTimer = 0;
    dom.copyInviteButton?.classList.remove('room-chip__copy--animating');
    if (inviteCopyAnimationQueued) setInviteCopyFeedback(true);
  };

  if (animationTarget) {
    inviteCopyAnimationEndTarget = animationTarget;
    inviteCopyAnimationEndHandler = finishCopyAnimation;
    animationTarget.addEventListener("animationend", finishCopyAnimation);
  }

  const animationDurationMs = animationTarget
    ? Number.parseFloat(getComputedStyle(animationTarget).animationDuration) * 1000
    : 0;
  const fallbackDelayMs = Number.isFinite(animationDurationMs) && animationDurationMs > 0
    ? animationDurationMs + 120
    : 1200;
  inviteCopyAnimationTimer = window.setTimeout(() => {
    finishCopyAnimation();
  }, fallbackDelayMs);
  inviteCopyFeedbackTimer = window.setTimeout(() => {
    if (dom.copyInviteButton) dom.copyInviteButton.dataset.copied = "false";
  }, 1500);
}
