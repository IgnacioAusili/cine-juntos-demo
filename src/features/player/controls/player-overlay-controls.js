import { dom } from "../../../core/dom.js";
import { state } from "../../../core/state.js";
import { hideTooltip } from "../../icons-tooltips.js";
import { wireMobileVideoOverlayGestures } from "./player-overlay-touch-gestures.js";
import { wirePlayerOverlayVolumeEvents } from "./player-overlay-volume-events.js";

const PLAYER_OVERLAY_IDLE_MS = 3000;
const PLAYER_OVERLAY_LEAVE_HIDE_DELAY_MS = 800;
const MOBILE_PLAYER_MEDIA_QUERY = "(max-width: 980px) and (hover: none) and (pointer: coarse)";
const PLAYER_CHAT_INTERACTION_TARGET_SELECTOR = ".player-chat, .emoji-popover--mini, [data-mini-player-message-menu=\"true\"]";
const MINI_PLAYER_CHAT_POPUP_SELECTOR = ".emoji-popover--mini, [data-mini-player-message-menu=\"true\"]";
let hideTimer = null;
const volumeState = { active: false };
const overlayState = { suppressChatToggleUntil: 0 };

export function wirePlayerOverlayControls({ togglePlayback } = {}) {
  if (!dom.playerFrame || !dom.pageFullscreenButton) return;

  const isInlinePlayerDialogVisible = () => Boolean(
    dom.resumeVideoPopup && !dom.resumeVideoPopup.hidden,
  );

  const setOverlayVisible = (isVisible) => {
    dom.playerFrame.classList.toggle('player-frame--overlay-visible', isVisible);
  };

  const isChatToggleTarget = (event) => {
    const eventTarget = event?.target instanceof Element ? event.target : null;
    const pointerTarget = Number.isFinite(event?.clientX) && Number.isFinite(event?.clientY)
      ? document.elementFromPoint(event.clientX, event.clientY)
      : null;
    return Boolean(
      eventTarget?.closest("#playerChatToggleButton")
      || pointerTarget?.closest("#playerChatToggleButton"),
    );
  };

  const clearHideTimer = () => {
    if (hideTimer) {
      window.clearTimeout(hideTimer);
      hideTimer = null;
    }
  };

  const isMobileTouchDevice = () => window.matchMedia(MOBILE_PLAYER_MEDIA_QUERY).matches;
  const keepOverlayWhilePaused = () => isMobileTouchDevice()
    && (dom.videoPlayer.paused || dom.videoPlayer.ended);

  const scheduleHide = (delay = PLAYER_OVERLAY_IDLE_MS) => {
    clearHideTimer();
    // Sin contenido, la barra es parte del estado vacío del reproductor y no
    // debe desaparecer por inactividad ni por una interacción con el video.
    if (dom.playerFrame.classList.contains('player-frame--no-content')) return;
    if (keepOverlayWhilePaused()) return;
    const safeDelay = delay > 0 ? delay : PLAYER_OVERLAY_IDLE_MS;
    hideTimer = window.setTimeout(() => {
      hideTimer = null;
      if (isInlinePlayerDialogVisible()) return;
      if (keepOverlayWhilePaused()) return;
      if (state.ui.seekDragActive) {
        scheduleHide(safeDelay);
        return;
      }
      if (dom.playerFrame.classList.contains('player-frame--seek-control-dragging')) {
        scheduleHide(safeDelay);
        return;
      }
      if (
        dom.playerVolumeGroup?.classList.contains('u-dragging')
        || volumeState.active
        || dom.playerVolumeInput?.matches(":active")
      ) {
        scheduleHide(safeDelay);
        return;
      }
      hideTooltip(true);
      if (document.activeElement === dom.playerRateSelect) {
        dom.playerRateSelect.blur();
      }
      setOverlayVisible(false);
      dom.playerFrame.classList.add('player-frame--cursor-hidden');
    }, safeDelay);
  };

  let controlDragActive = false;
  let suppressFocusoutHideUntil = 0;
  const resetOverlayHideAfterControlDrag = () => {
    controlDragActive = false;
    suppressFocusoutHideUntil = Date.now() + 600;
    if (isInlinePlayerDialogVisible()) return;
    dom.playerFrame.classList.remove('player-frame--cursor-hidden');
    setOverlayVisible(true);
    scheduleHide();
  };

  const startControlDrag = () => {
    controlDragActive = true;
    suppressFocusoutHideUntil = 0;
    clearHideTimer();
  };
  window.addEventListener("player-seek-drag-start", startControlDrag);
  window.addEventListener("player-volume-drag-start", startControlDrag);
  window.addEventListener("player-seek-drag-end", resetOverlayHideAfterControlDrag);
  window.addEventListener("player-volume-drag-end", resetOverlayHideAfterControlDrag);

  const resetHideTimerAfterControlClick = (event) => {
    const control = event.target?.closest?.("button");
    const isPlayerControl = dom.playerBottomActions?.contains(control)
      || dom.playerCenterActions?.contains(control);
    if (!control || !isPlayerControl || control.disabled) return;
    if (isInlinePlayerDialogVisible()) return;

    scheduleHide();
  };

  [dom.playerBottomActions, dom.playerCenterActions]
    .filter(Boolean)
    .forEach((controls) => controls.addEventListener("click", resetHideTimerAfterControlClick));

  const touchState = { mobileTouchInteractionActive: false, suppressMobileVideoRevealUntil: 0, videoClickTimer: null };
  wireMobileVideoOverlayGestures({
    touchState,
    isMobileTouchDevice,
    clearHideTimer,
    hideTooltip,
    isInlinePlayerDialogVisible,
    setOverlayVisible,
    scheduleHide,
  });

  dom.videoPlayer.addEventListener("click", (event) => {
    if (event.target !== dom.videoPlayer) return;
    if (isMobileTouchDevice()) {
      // En táctil el overlay se alterna en pointerup/touchend. El click
      // sintético posterior solo debe consumirse para no procesar el toque
      // dos veces y volver a mostrar la barra después de ocultarla.
      event.preventDefault();
      return;
    }

    if (typeof togglePlayback !== "function") return;
    if (touchState.videoClickTimer) window.clearTimeout(touchState.videoClickTimer);
    touchState.videoClickTimer = window.setTimeout(() => {
      touchState.videoClickTimer = null;
      togglePlayback();
    }, 220);
  });
  dom.videoPlayer.addEventListener("dblclick", () => {
    if (!touchState.videoClickTimer) return;
    window.clearTimeout(touchState.videoClickTimer);
    touchState.videoClickTimer = null;
  });

  const revealOverlay = (event) => {
    if (isInlinePlayerDialogVisible()) return;

    if (event?.type === "focusin" && dom.playerFrame.dataset.suppressOverlayFocus === "1") {
      delete dom.playerFrame.dataset.suppressOverlayFocus;
      return;
    }

    const eventTarget = event?.target instanceof Element ? event.target : null;
    const pointerTarget = Number.isFinite(event?.clientX) && Number.isFinite(event?.clientY)
      ? document.elementFromPoint(event.clientX, event.clientY)
      : null;
    const target = pointerTarget?.closest?.(PLAYER_CHAT_INTERACTION_TARGET_SELECTOR)
      || eventTarget;
    if (target?.closest?.(MINI_PLAYER_CHAT_POPUP_SELECTOR)) return;
    if (
      isMobileTouchDevice()
      && target === dom.videoPlayer
      && (touchState.mobileTouchInteractionActive || Date.now() < touchState.suppressMobileVideoRevealUntil)
    ) return;
    // El botón del chat es una acción independiente del reproductor: no debe
    // cambiar la visibilidad de la barra ni provocar el estado suprimido.
    if (isChatToggleTarget(event) || Date.now() < overlayState.suppressChatToggleUntil) return;
    if (
      isMobileTouchDevice()
      && Date.now() < touchState.suppressMobileVideoRevealUntil
      && !target?.closest(".player-chat")
    ) return;
    if (
      isMobileTouchDevice()
      && target === dom.videoPlayer
      && (event?.type === "mousedown" || event?.type === "mouseenter")
    ) return;
    dom.playerFrame.classList.remove('player-frame--cursor-hidden');
    if (dom.playerFrame.classList.contains('player-frame--no-content')) {
      clearHideTimer();
      dom.playerFrame.classList.remove('player-frame--overlay-suppressed');
      setOverlayVisible(true);
      return;
    }
    if (
      event?.type === "mousemove"
      && target === dom.videoPlayer
      && !isMobileTouchDevice()
      && dom.playerFrame.classList.contains('player-frame--overlay-suppressed')
    ) {
      // El chat usa el estado suprimido mientras el puntero está encima. Al
      // volver al video, ese movimiento debe liberarlo para revelar los controles.
      dom.playerFrame.classList.remove('player-frame--overlay-suppressed');
    }
    if (
      target === dom.videoPlayer
      && dom.playerFrame.classList.contains('player-frame--overlay-suppressed')
    ) return;
    // En PC un clic sobre el video conserva el comportamiento anterior de
    // alternar la reproducción; este bloque solo evita revelar el overlay al
    // iniciar la pausa.
    if (
      event?.type === "mousedown"
      && target === dom.videoPlayer
      && !isMobileTouchDevice()
    ) {
      if (!dom.videoPlayer.paused && !dom.videoPlayer.ended) return;
      clearHideTimer();
      setOverlayVisible(false);
      dom.playerFrame.classList.add('player-frame--overlay-suppressed');
      window.setTimeout(() => {
        dom.playerFrame.classList.remove('player-frame--overlay-suppressed');
      }, 700);
      return;
    }
    const isChatInteraction = target?.closest(".player-chat");
    if (isChatInteraction && isMobileTouchDevice()) return;
    // Al abrir el chat, el foco pasa automáticamente a su textarea. Ese
    // focusin burbujea hasta el playerFrame y no debe interpretarse como una
    // interacción con el video. Mientras el puntero siga sobre el overlay,
    // tampoco dejamos que un movimiento o una pulsación vuelva a revelarla.
    if (isChatInteraction) {
      clearHideTimer();
      if (isMobileTouchDevice()) {
        dom.playerFrame.classList.remove('player-frame--overlay-suppressed');
        setOverlayVisible(true);
        scheduleHide();
        return;
      }
      dom.playerFrame.classList.add('player-frame--overlay-suppressed');
      setOverlayVisible(false);
      scheduleHide();
      return;
    }

    dom.playerFrame.classList.remove('player-frame--overlay-suppressed');
    setOverlayVisible(true);
    scheduleHide();
  };

  // La flecha puede quedar fuera del player-frame cuando el chat está
  // contraído. En ese caso el mouseleave del video inicia el margen corto de
  // salida y la flecha no alcanzaba a reiniciar el contador normal de la barra.
  // Tratarla como una interacción del video mantiene ambos recorridos en 3 s.
  wirePlayerOverlayVolumeEvents({ volumeState, overlayState, clearHideTimer, setOverlayVisible, scheduleHide });

  const revealOverlayFromCollapseHandle = (event) => {
    if (event?.pointerType && event.pointerType !== "mouse") return;
    if (isInlinePlayerDialogVisible()) return;
    clearHideTimer();
    dom.playerFrame.classList.remove('player-frame--cursor-hidden', 'player-frame--overlay-suppressed');
    setOverlayVisible(true);
    scheduleHide();
  };

  [dom.collapseChatButton, dom.expandChatButton]
    .filter(Boolean)
    .map((button) => button.closest('.chat-area__collapse-hover-zone'))
    .filter(Boolean)
    .forEach((collapseHandleZone) => {
      collapseHandleZone.addEventListener("mouseenter", revealOverlayFromCollapseHandle);
      collapseHandleZone.addEventListener("mousemove", revealOverlayFromCollapseHandle);
    });

  // Al mover o clickear el mouse en el player frame, se muestra el overlay
  dom.playerFrame.addEventListener("mousemove", revealOverlay, { passive: true });
  dom.playerFrame.addEventListener("mousedown", revealOverlay, { passive: true });

  // pointerenter ocurre antes que mouseenter. Quitar aquí el cursor oculto
  // evita que parpadee o desaparezca un instante al volver al reproductor.
  dom.playerFrame.addEventListener("pointerenter", (event) => {
    if (event.pointerType === "touch") return;
    if (isChatToggleTarget(event)) return;
    clearHideTimer();
    dom.playerFrame.classList.remove('player-frame--cursor-hidden');
  }, { passive: true, capture: true });

  dom.playerFrame.addEventListener("mouseenter", revealOverlay);
  dom.playerFrame.addEventListener("focusin", revealOverlay);

  dom.playerFrame.addEventListener("mouseleave", () => {
    // El input del chat puede seguir enfocado aunque el cursor salga del video.
    // Solo quitamos el foco de controles del reproductor para no interrumpir la escritura.
    const activeElement = document.activeElement;
    if (
      activeElement &&
      dom.playerFrame.contains(activeElement) &&
      !dom.playerChat?.contains(activeElement)
    ) {
      activeElement.blur();
    }
    // Darle un margen al cursor para volver al reproductor. Si vuelve antes
    // de este plazo, revealOverlay cancela este ocultamiento y reinicia el
    // contador normal de la barra.
    scheduleHide(PLAYER_OVERLAY_LEAVE_HIDE_DELAY_MS);
  });

  // Ajustar el volumen con la rueda tambien mantiene activa la barra. Se
  // escucha en captura para cubrir el caso en que el evento termine sobre el
  // reproductor por el pointer-events del overlay oculto.
  document.addEventListener("wheel", (event) => {
    if (event.target?.closest?.(".mini-player-surface")) return;
    const volumeGroup = dom.playerVolumeGroup;
    if (!volumeGroup) return;

    const isInsideVolumeGroup = event.target instanceof Node && volumeGroup.contains(event.target);
    const rect = volumeGroup.getBoundingClientRect();
    const isOverVolumeGroup = event.clientX >= rect.left
      && event.clientX <= rect.right
      && event.clientY >= rect.top
      && event.clientY <= rect.bottom;

    if (isInsideVolumeGroup || isOverVolumeGroup) {
      revealOverlay(event);
    }
  }, { passive: true, capture: true });

  dom.playerFrame.addEventListener("focusout", () => {
    if (controlDragActive || Date.now() < suppressFocusoutHideUntil) return;
    scheduleHide(800);
  });

  dom.videoPlayer.addEventListener("play", () => {
    scheduleHide();
  });
  dom.videoPlayer.addEventListener("pause", revealOverlay);
  dom.videoPlayer.addEventListener("loadedmetadata", revealOverlay);
  dom.videoPlayer.addEventListener("emptied", revealOverlay);

  revealOverlay();
}
