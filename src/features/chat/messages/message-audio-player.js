import { getStandaloneLinkUrl, getStandaloneRemoteMediaKind } from "./chat-message-media.js";
import { wireChatAudioDucking } from "../../player/media/chat-audio-ducking.js";
import { openAudioLightbox } from "./audio-lightbox.js";
import { openMediaPreviewTab } from "./media-preview-tab.js";
import { hideTooltip } from "../../icons-tooltips.js";

const PLAYBACK_RATES = [0.5, 1, 1.5, 2, 2.5];
const AUDIO_VOLUME_OPEN_CLASS = "message__audio-volume-group--open";
const AUDIO_MENU_OPEN_CLASS = "message--audio-menu-open";
const AUDIO_VOLUME_SHOW_DELAY_MS = 500;
const AUDIO_VOLUME_DESKTOP_HIDE_DELAY_MS = 250;
const AUDIO_VOLUME_MOBILE_HIDE_DELAY_MS = 3200;
const wiredAudioVolumeDocuments = new WeakSet();
const audioVolumeHideTimers = new WeakMap();
const audioVolumeShowTimers = new WeakMap();

function lucideIconMarkup(name) {
  return `<span data-lucide="${name}" aria-hidden="true"></span>`;
}

function setAudioButtonIcon(button, name) {
  if (button.dataset.lucideIcon === name && button.querySelector("svg.lucide")) return;
  button.dataset.lucideIcon = name;
  button.innerHTML = lucideIconMarkup(name);
  window.lucide?.createIcons();
}

let activeAudioMenu = null;
let audioMenuDismissalWired = false;
let nextAudioVolumeInputId = 0;

export function getRenderableMessageAudio(message, messageText = "") {
  const attachment = message?.audio;
  if (attachment) {
    const rawSource = typeof attachment === "string"
      ? attachment
      : attachment.url || attachment.src || attachment.dataUrl || "";
    const source = getSafeAudioSource(rawSource);
    if (!source) return null;
    return {
      src: source,
      name: typeof attachment === "object" ? attachment.name || "Audio" : "Audio",
      type: typeof attachment === "object" ? attachment.type || "" : "",
    };
  }

  if (getStandaloneRemoteMediaKind(messageText) !== "audio") return null;
  return {
    src: getStandaloneLinkUrl(messageText),
    name: "Audio",
    type: "",
  };
}

export function appendMessageAudio(container, attachment) {
  if (!container || !attachment?.src) return null;
  wireAudioMenuDismissal();

  const player = document.createElement("div");
  player.className = "message__audio-player";
  player.setAttribute("role", "group");
  player.setAttribute("aria-label", "Reproductor de audio");
  player.addEventListener("click", (event) => event.stopPropagation());

  const audio = document.createElement("audio");
  audio.className = "message__audio-native";
  audio.preload = "metadata";
  audio.src = attachment.src;
  audio.tabIndex = -1;
  audio.setAttribute("aria-label", "Audio adjunto");
  audio.setAttribute("aria-hidden", "true");
  wireChatAudioDucking(audio);

  const playButton = document.createElement("button");
  playButton.type = "button";
  playButton.className = "message__audio-play";
  playButton.dataset.lucideIcon = "play";
  playButton.innerHTML = lucideIconMarkup("play");
  playButton.setAttribute("aria-label", "Reproducir audio");
  playButton.dataset.tooltip = "Reproducir audio";

  const remainingTime = document.createElement("button");
  remainingTime.type = "button";
  remainingTime.className = "message__audio-remaining";
  remainingTime.textContent = "--:--";
  remainingTime.setAttribute("aria-label", "Tiempo restante");
  remainingTime.setAttribute("aria-live", "off");
  remainingTime.dataset.tooltip = "Cambiar a tiempo transcurrido";

  const timeline = document.createElement("input");
  timeline.type = "range";
  timeline.className = "message__audio-timeline";
  timeline.min = "0";
  timeline.max = "1000";
  timeline.step = "1";
  timeline.value = "0";
  timeline.setAttribute("aria-label", "Posición del audio");

  const volumeGroup = document.createElement("div");
  volumeGroup.className = "message__audio-volume-group";
  volumeGroup.dataset.audioVolumeMode = "popup";
  volumeGroup.setAttribute("role", "group");
  volumeGroup.setAttribute("aria-label", "Control de volumen del audio");

  const volumeButton = document.createElement("button");
  volumeButton.type = "button";
  volumeButton.className = "message__audio-volume-button";
  volumeButton.dataset.lucideIcon = "volume-2";
  volumeButton.innerHTML = lucideIconMarkup("volume-2");
  volumeButton.setAttribute("aria-label", "Ajustar volumen");
  volumeButton.setAttribute("aria-haspopup", "slider");
  volumeButton.setAttribute("aria-expanded", "false");
  volumeButton.setAttribute("aria-controls", `messageAudioVolumeInput-${++nextAudioVolumeInputId}`);
  volumeButton.removeAttribute("title");

  const volumeSliderPopup = document.createElement("div");
  volumeSliderPopup.className = "message__audio-volume-popup";

  const volumeSlider = document.createElement("input");
  volumeSlider.type = "range";
  volumeSlider.className = "message__audio-volume";
  volumeSlider.id = volumeButton.getAttribute("aria-controls");
  volumeSlider.min = "0";
  volumeSlider.max = "1";
  volumeSlider.step = "0.01";
  volumeSlider.value = "1";
  volumeSlider.setAttribute("aria-label", "Volumen");
  volumeSliderPopup.append(volumeSlider);
  volumeGroup.append(volumeButton, volumeSliderPopup);
  let previousVolume = 1;

  const speedButton = document.createElement("button");
  speedButton.type = "button";
  speedButton.className = "message__audio-speed";
  const speedLabel = document.createElement("span");
  speedLabel.className = "message__audio-speed-label";
  speedLabel.textContent = "1×";
  speedButton.append(speedLabel);
  speedButton.setAttribute("aria-label", "Velocidad de reproducción: 1×");
  speedButton.dataset.tooltip = "Clic para cambiar";
  let rateIndex = PLAYBACK_RATES.indexOf(1);
  const speedSlot = document.createElement("span");
  speedSlot.className = "message__audio-speed-slot";
  speedSlot.append(speedButton);

  const moreButton = document.createElement("button");
  moreButton.type = "button";
  moreButton.className = "message__audio-more";
  moreButton.dataset.lucideIcon = "ellipsis-vertical";
  moreButton.innerHTML = lucideIconMarkup("ellipsis-vertical");
  moreButton.setAttribute("aria-label", "Más opciones de audio");
  moreButton.setAttribute("aria-haspopup", "menu");
  moreButton.setAttribute("aria-expanded", "false");
  moreButton.dataset.tooltip = "Más opciones de audio";

  const menu = document.createElement("div");
  menu.className = "message__audio-menu";
  menu.setAttribute("role", "menu");
  menu.hidden = true;

  const downloadLink = document.createElement("a");
  downloadLink.className = "message__audio-menu-item";
  downloadLink.href = attachment.src;
  downloadLink.download = getDownloadName(attachment.name, attachment.src, attachment.type);
  downloadLink.setAttribute("role", "menuitem");
  downloadLink.innerHTML = `${lucideIconMarkup("download")}<span>Descargar audio</span>`;

  const openLink = document.createElement("button");
  openLink.type = "button";
  openLink.className = "message__audio-menu-item";
  openLink.setAttribute("role", "menuitem");
  openLink.innerHTML = `${lucideIconMarkup("external-link")}<span>Abrir en pestaña nueva</span>`;

  const expandButton = document.createElement("button");
  expandButton.type = "button";
  expandButton.className = "message__audio-menu-item";
  expandButton.setAttribute("role", "menuitem");
  expandButton.innerHTML = `${lucideIconMarkup("maximize")}<span>Expandir</span>`;

  menu.append(downloadLink, openLink, expandButton);
  player.append(audio, playButton, remainingTime, timeline, volumeGroup, speedSlot, moreButton, menu);

  let showElapsedTime = false;
  const updateTimeline = () => {
    const duration = Number(audio.duration);
    if (!Number.isFinite(duration) || duration <= 0) {
      remainingTime.textContent = "--:--";
      remainingTime.setAttribute("aria-label", "Tiempo restante no disponible");
      timeline.value = "0";
      timeline.style.setProperty("--audio-progress", "0%");
      timeline.setAttribute("aria-valuetext", "Duración desconocida");
      return;
    }
    const currentTime = Number(audio.currentTime) || 0;
    const remaining = Math.max(0, duration - currentTime);
    const progress = Math.max(0, Math.min(1, currentTime / duration));
    remainingTime.textContent = showElapsedTime
      ? formatAudioTime(currentTime)
      : `−${formatAudioTime(remaining)}`;
    remainingTime.setAttribute(
      "aria-label",
      `${showElapsedTime ? "Tiempo transcurrido" : "Tiempo restante"}: ${formatAudioTime(showElapsedTime ? currentTime : remaining)}`,
    );
    timeline.value = String(Math.round(progress * 1000));
    timeline.style.setProperty("--audio-progress", `${progress * 100}%`);
    timeline.setAttribute("aria-valuetext", `${formatAudioTime(currentTime)} de ${formatAudioTime(duration)}`);
  };

  const updatePlayButton = () => {
    const isPlaying = !audio.paused && !audio.ended;
    setAudioButtonIcon(playButton, isPlaying ? "pause" : "play");
    playButton.setAttribute("aria-label", isPlaying ? "Pausar audio" : "Reproducir audio");
    playButton.dataset.tooltip = isPlaying ? "Pausar audio" : "Reproducir audio";
  };

  const updateVolume = () => {
    const volume = audio.muted ? 0 : audio.volume;
    const isMuted = volume === 0;
    const icon = isMuted ? "volume-x" : volume < 0.5 ? "volume-1" : "volume-2";
    setAudioButtonIcon(volumeButton, icon);
    const label = "Ajustar volumen";
    volumeButton.setAttribute("aria-label", label);
    volumeButton.removeAttribute("data-tooltip");
    volumeButton.removeAttribute("title");
    volumeSlider.value = String(volume);
    const progress = `${volume * 100}%`;
    volumeSlider.style.setProperty("--volume-progress", progress);
    volumeSliderPopup.style.setProperty("--volume-progress", progress);
  };

  playButton.addEventListener("click", () => {
    if (audio.paused || audio.ended) {
      void audio.play().catch(() => {});
    } else {
      audio.pause();
    }
  });
  audio.addEventListener("play", updatePlayButton);
  audio.addEventListener("pause", updatePlayButton);
  audio.addEventListener("ended", () => {
    updatePlayButton();
    updateTimeline();
  });
  ["loadedmetadata", "durationchange", "timeupdate", "seeking", "seeked"].forEach((eventName) => {
    audio.addEventListener(eventName, updateTimeline);
  });
  remainingTime.addEventListener("click", () => {
    showElapsedTime = !showElapsedTime;
    remainingTime.dataset.tooltip = showElapsedTime
      ? "Cambiar a tiempo restante"
      : "Cambiar a tiempo transcurrido";
    updateTimeline();
  });
  timeline.addEventListener("input", () => {
    const duration = Number(audio.duration);
    if (Number.isFinite(duration) && duration > 0) {
      audio.currentTime = duration * (Number(timeline.value) / 1000);
      updateTimeline();
    }
  });

  volumeButton.addEventListener("click", (event) => {
    if (!shouldToggleAudioVolumeMute(volumeGroup, event)) return;
    if (audio.muted || audio.volume === 0) {
      audio.muted = false;
      audio.volume = previousVolume > 0 ? previousVolume : 1;
    } else {
      previousVolume = audio.volume;
      audio.muted = true;
    }
    updateVolume();
  });
  volumeSlider.addEventListener("input", () => {
    audio.volume = Number(volumeSlider.value);
    if (audio.volume > 0) previousVolume = audio.volume;
    audio.muted = audio.volume === 0;
    updateVolume();
  });
  volumeGroup.addEventListener("wheel", (event) => {
    event.preventDefault();
    const currentVolume = audio.muted ? 0 : audio.volume;
    const nextVolume = Math.max(0, Math.min(1, currentVolume + (event.deltaY < 0 ? 0.05 : -0.05)));
    audio.volume = nextVolume;
    audio.muted = nextVolume === 0;
    if (nextVolume > 0) previousVolume = nextVolume;
    updateVolume();
  }, { passive: false });
  audio.addEventListener("volumechange", updateVolume);

  speedButton.addEventListener("click", () => {
    rateIndex = (rateIndex + 1) % PLAYBACK_RATES.length;
    const rate = PLAYBACK_RATES[rateIndex];
    audio.playbackRate = rate;
    const label = `${rate}×`;
    speedLabel.textContent = label;
    speedButton.setAttribute("aria-label", `Velocidad de reproducción: ${label}`);
    speedButton.dataset.tooltip = "Clic para cambiar";
  });

  moreButton.addEventListener("click", () => {
    if (activeAudioMenu?.player === player) {
      closeActiveAudioMenu();
      return;
    }
    closeActiveAudioMenu();
    const tooltipText = moreButton.getAttribute("data-tooltip") || "";
    moreButton.removeAttribute("data-tooltip");
    hideTooltip(true);
    expandButton.hidden = player.classList.contains("message__audio-player--expanded");
    menu.hidden = false;
    player.closest(".message")?.classList.add(AUDIO_MENU_OPEN_CLASS);
    const topLayerDialog = player.closest("dialog[open]");
    (topLayerDialog || document.body).append(menu);
    positionAudioMenu(menu, moreButton);
    moreButton.setAttribute("aria-expanded", "true");
    activeAudioMenu = { player, menu, button: moreButton, tooltipText };
  });
  menu.addEventListener("click", (event) => event.stopPropagation());
  downloadLink.addEventListener("click", (event) => {
    event.preventDefault();
    closeActiveAudioMenu();
    void downloadAudio(attachment.src, downloadLink.download);
  });
  openLink.addEventListener("click", () => {
    const opened = openMediaPreviewTab({
      kind: "audio",
      src: attachment.src,
      title: "Audio",
    });
    if (opened) closeActiveAudioMenu();
  });
  expandButton.addEventListener("click", () => {
    closeActiveAudioMenu();
    openAudioLightbox(player);
  });

  container.append(player);
  window.lucide?.createIcons();
  wireAudioVolumeInteractions(volumeGroup, volumeButton, volumeSlider);
  updateTimeline();
  updateVolume();
  return player;
}

function shouldToggleAudioVolumeMute(group, event) {
  const view = group.ownerDocument.defaultView || window;
  const isDesktopHover = view.matchMedia?.("(hover: hover) and (pointer: fine)").matches;
  if (isDesktopHover) {
    closeAudioVolumeSlider(group);
    return true;
  }
  if (event?.detail === 0) {
    if (group.classList.contains(AUDIO_VOLUME_OPEN_CLASS)) closeAudioVolumeSlider(group);
    else openAudioVolumeSlider(group);
    return false;
  }
  if (group.classList.contains(AUDIO_VOLUME_OPEN_CLASS)) closeAudioVolumeSlider(group);
  else openAudioVolumeSlider(group);
  return false;
}

function wireAudioVolumeInteractions(group, button, input) {
  wireAudioVolumeDocumentInteractions(group.ownerDocument);
  const popup = group.querySelector(".message__audio-volume-popup");
  let activeSliderPointerId = null;

  group.addEventListener("pointerenter", (event) => {
    if (event.pointerType === "mouse") scheduleAudioVolumeShow(group);
  });
  group.addEventListener("pointerleave", (event) => {
    if (event.pointerType === "mouse") clearAudioVolumeShowTimer(group);
    if (event.pointerType === "mouse" && activeSliderPointerId == null && group.classList.contains(AUDIO_VOLUME_OPEN_CLASS)) {
      scheduleAudioVolumeHide(group, AUDIO_VOLUME_DESKTOP_HIDE_DELAY_MS);
    }
  });
  button.addEventListener("pointerenter", (event) => {
    if (event.pointerType === "mouse") clearAudioVolumeHideTimer(group);
  });
  popup?.addEventListener("pointerenter", (event) => {
    if (event.pointerType === "mouse") clearAudioVolumeHideTimer(group);
  });
  popup?.addEventListener("pointerleave", (event) => {
    if (event.pointerType !== "mouse" || activeSliderPointerId != null || !group.classList.contains(AUDIO_VOLUME_OPEN_CLASS)) return;
    scheduleAudioVolumeHide(group, AUDIO_VOLUME_DESKTOP_HIDE_DELAY_MS);
  });
  group.addEventListener("focusout", (event) => {
    if (event.relatedTarget && group.contains(event.relatedTarget)) return;
    if (activeSliderPointerId == null && group.classList.contains(AUDIO_VOLUME_OPEN_CLASS)) scheduleAudioVolumeHide(group);
  });
  group.addEventListener("focusin", (event) => {
    if (event.target === input) openAudioVolumeSlider(group);
  });
  input.addEventListener("input", () => {
    if (group.classList.contains(AUDIO_VOLUME_OPEN_CLASS)) clearAudioVolumeHideTimer(group);
  });
  input.addEventListener("pointerdown", (event) => {
    activeSliderPointerId = event.pointerId;
    openAudioVolumeSlider(group);
    clearAudioVolumeHideTimer(group);
    try {
      input.setPointerCapture?.(event.pointerId);
    } catch {
      // El control sigue funcionando aunque el navegador rechace la captura.
    }
  });
  input.addEventListener("pointermove", (event) => {
    if (activeSliderPointerId !== event.pointerId) return;
    event.preventDefault();
    clearAudioVolumeHideTimer(group);
  }, { passive: false });
  const releaseSliderPointer = (event) => {
    if (activeSliderPointerId !== event.pointerId) return;
    activeSliderPointerId = null;
    if (input.hasPointerCapture?.(event.pointerId)) input.releasePointerCapture(event.pointerId);
    if (event.pointerType !== "mouse") scheduleAudioVolumeHide(group);
  };
  input.addEventListener("pointerup", releaseSliderPointer);
  input.addEventListener("pointercancel", releaseSliderPointer);
  group.addEventListener("pointerup", (event) => {
    if (event.pointerType !== "mouse" && group.classList.contains(AUDIO_VOLUME_OPEN_CLASS) && activeSliderPointerId == null) {
      scheduleAudioVolumeHide(group);
    }
  });
  group.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeAudioVolumeSlider(group);
      return;
    }
    if (group.classList.contains(AUDIO_VOLUME_OPEN_CLASS)) clearAudioVolumeHideTimer(group);
  });
  button.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeAudioVolumeSlider(group);
  });
}

function wireAudioVolumeDocumentInteractions(doc) {
  if (!doc || wiredAudioVolumeDocuments.has(doc)) return;
  wiredAudioVolumeDocuments.add(doc);
  let suppressedClickTarget = null;
  let suppressedClickTimer = null;
  let suppressedPointerId = null;
  let suppressedPointerStart = null;
  let suppressedPointerMoved = false;

  const clearSuppressedClick = () => {
    suppressedClickTarget = null;
    suppressedPointerId = null;
    suppressedPointerStart = null;
    suppressedPointerMoved = false;
    if (suppressedClickTimer != null) {
      (doc.defaultView || window).clearTimeout(suppressedClickTimer);
      suppressedClickTimer = null;
    }
  };
  const suppressOutsideClick = (target, event) => {
    suppressedClickTarget = target;
    suppressedPointerId = event.pointerId ?? null;
    suppressedPointerStart = { x: event.clientX, y: event.clientY };
    suppressedPointerMoved = false;
    if (suppressedClickTimer != null) (doc.defaultView || window).clearTimeout(suppressedClickTimer);
    suppressedClickTimer = (doc.defaultView || window).setTimeout(clearSuppressedClick, 700);
  };
  const isSuppressedTarget = (target) => suppressedClickTarget
    && (target === suppressedClickTarget
      || suppressedClickTarget.contains?.(target)
      || target?.contains?.(suppressedClickTarget));
  const consumeSuppressedEvent = (event) => {
    if (!suppressedClickTarget) return;
    if (event.type === "pointerup") {
      if (suppressedPointerId == null || event.pointerId !== suppressedPointerId) return;
      if (suppressedPointerMoved) {
        clearSuppressedClick();
        return;
      }
      suppressedPointerId = null;
      suppressedPointerStart = null;
    } else if (!isSuppressedTarget(event.target)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.type === "click") clearSuppressedClick();
  };

  doc.addEventListener("pointerdown", (event) => {
    let closedAny = false;
    doc.querySelectorAll?.(".message__audio-volume-group").forEach((group) => {
      if (group.contains(event.target)) return;
      if (!group.classList.contains(AUDIO_VOLUME_OPEN_CLASS)) return;
      closeAudioVolumeSlider(group);
      closedAny = true;
    });
    if (!closedAny) return;
    if (!(doc.defaultView || window).matchMedia?.("(max-width: 680px), (hover: none) and (pointer: coarse)").matches) return;
    suppressOutsideClick(event.target, event);
  }, true);
  doc.addEventListener("pointermove", (event) => {
    if (suppressedPointerId == null || event.pointerId !== suppressedPointerId || !suppressedPointerStart) return;
    if (Math.hypot(event.clientX - suppressedPointerStart.x, event.clientY - suppressedPointerStart.y) > 8) suppressedPointerMoved = true;
  }, true);
  doc.addEventListener("pointerup", consumeSuppressedEvent, true);
  doc.addEventListener("pointercancel", (event) => {
    if (suppressedPointerId === event.pointerId) clearSuppressedClick();
  }, true);
  doc.addEventListener("click", consumeSuppressedEvent, true);
  doc.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    doc.querySelectorAll?.(`.${AUDIO_VOLUME_OPEN_CLASS}`).forEach(closeAudioVolumeSlider);
  }, true);
  const repositionOpenPopups = () => {
    doc.querySelectorAll?.(`.${AUDIO_VOLUME_OPEN_CLASS}`).forEach(positionAudioVolumePopup);
  };
  doc.addEventListener("scroll", repositionOpenPopups, true);
  (doc.defaultView || window).addEventListener("resize", repositionOpenPopups, { passive: true });
}

function openAudioVolumeSlider(group) {
  clearAudioVolumeShowTimer(group);
  clearAudioVolumeHideTimer(group);
  positionAudioVolumePopup(group);
  group.classList.add(AUDIO_VOLUME_OPEN_CLASS);
  group.querySelector(".message__audio-volume-button")?.setAttribute("aria-expanded", "true");
  const view = group.ownerDocument.defaultView || window;
  const hasMouseHover = view.matchMedia?.("(hover: hover) and (pointer: fine)").matches && group.matches(":hover");
  const sliderHasFocus = group.ownerDocument.activeElement === group.querySelector(".message__audio-volume");
  if (!hasMouseHover && !sliderHasFocus) scheduleAudioVolumeHide(group);
}

function positionAudioVolumePopup(group) {
  const view = group.ownerDocument.defaultView || window;
  const popup = group.querySelector(".message__audio-volume-popup");
  const groupRect = group.getBoundingClientRect();
  const popupHeight = popup?.getBoundingClientRect().height || 74;
  const popupGap = 8;
  let clipTop = 0;
  let clipBottom = view.innerHeight;

  for (let ancestor = group.parentElement; ancestor && ancestor !== group.ownerDocument.body; ancestor = ancestor.parentElement) {
    const style = view.getComputedStyle(ancestor);
    if (!/^(auto|scroll|hidden|clip)$/.test(style.overflowY)) continue;
    const rect = ancestor.getBoundingClientRect();
    const contentTop = rect.top + ancestor.clientTop;
    clipTop = Math.max(clipTop, contentTop);
    clipBottom = Math.min(clipBottom, contentTop + ancestor.clientHeight);
  }

  const spaceAbove = groupRect.top - clipTop - popupGap;
  const spaceBelow = clipBottom - groupRect.bottom - popupGap;
  const placement = spaceAbove >= popupHeight
    ? "top"
    : spaceBelow >= popupHeight
      ? "bottom"
      : spaceAbove >= spaceBelow ? "top" : "bottom";
  group.dataset.audioVolumePlacement = placement;
}

function closeAudioVolumeSlider(group) {
  clearAudioVolumeShowTimer(group);
  clearAudioVolumeHideTimer(group);
  group.classList.remove(AUDIO_VOLUME_OPEN_CLASS);
  group.querySelector(".message__audio-volume-button")?.setAttribute("aria-expanded", "false");
  const active = group.ownerDocument.activeElement;
  if (active && active !== group.querySelector(".message__audio-volume-button") && group.contains(active)) active.blur();
}

function scheduleAudioVolumeShow(group) {
  clearAudioVolumeShowTimer(group);
  const view = group.ownerDocument.defaultView || window;
  audioVolumeShowTimers.set(group, view.setTimeout(() => {
    audioVolumeShowTimers.delete(group);
    openAudioVolumeSlider(group);
  }, AUDIO_VOLUME_SHOW_DELAY_MS));
}

function clearAudioVolumeShowTimer(group) {
  const timer = audioVolumeShowTimers.get(group);
  if (timer == null) return;
  (group.ownerDocument.defaultView || window).clearTimeout(timer);
  audioVolumeShowTimers.delete(group);
}

function getAudioVolumeHideDelay(group) {
  const view = group.ownerDocument.defaultView || window;
  const isMobileInteraction = view.matchMedia?.("(max-width: 680px), (hover: none) and (pointer: coarse)").matches;
  return isMobileInteraction ? AUDIO_VOLUME_MOBILE_HIDE_DELAY_MS : AUDIO_VOLUME_DESKTOP_HIDE_DELAY_MS;
}

function scheduleAudioVolumeHide(group, delay = getAudioVolumeHideDelay(group)) {
  clearAudioVolumeHideTimer(group);
  const view = group.ownerDocument.defaultView || window;
  audioVolumeHideTimers.set(group, view.setTimeout(() => closeAudioVolumeSlider(group), delay));
}

function clearAudioVolumeHideTimer(group) {
  const timer = audioVolumeHideTimers.get(group);
  if (timer == null) return;
  (group.ownerDocument.defaultView || window).clearTimeout(timer);
  audioVolumeHideTimers.delete(group);
}

function wireAudioMenuDismissal() {
  if (audioMenuDismissalWired) return;
  audioMenuDismissalWired = true;
  document.addEventListener("pointerdown", (event) => {
    if (
      activeAudioMenu &&
      !activeAudioMenu.menu.contains(event.target) &&
      !activeAudioMenu.button.contains(event.target)
    ) {
      closeActiveAudioMenu();
    }
  }, true);
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !activeAudioMenu) return;
    event.preventDefault();
    event.stopPropagation();
    closeActiveAudioMenu({ restoreFocus: true });
  }, true);
  document.addEventListener("scroll", () => closeActiveAudioMenu(), true);
  window.addEventListener("resize", () => closeActiveAudioMenu(), { passive: true });
}

function positionAudioMenu(menu, button) {
  const buttonRect = button.getBoundingClientRect();
  const menuRect = menu.getBoundingClientRect();
  const margin = 8;
  const left = Math.min(
    window.innerWidth - menuRect.width - margin,
    Math.max(margin, buttonRect.right - menuRect.width),
  );
  const above = buttonRect.top - menuRect.height - 6;
  const top = above >= margin
    ? above
    : Math.min(window.innerHeight - menuRect.height - margin, buttonRect.bottom + 6);
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
}

function closeActiveAudioMenu({ restoreFocus = false } = {}) {
  if (!activeAudioMenu) return;
  const { player, menu, button, tooltipText } = activeAudioMenu;
  menu.hidden = true;
  player.closest(".message")?.classList.remove(AUDIO_MENU_OPEN_CLASS);
  button.setAttribute("aria-expanded", "false");
  if (tooltipText) button.setAttribute("data-tooltip", tooltipText);
  activeAudioMenu = null;
  if (!player.contains(menu)) player.append(menu);
  menu.style.removeProperty("left");
  menu.style.removeProperty("top");
  if (restoreFocus) button.focus({ preventScroll: true });
}

function getDownloadName(value, source, type) {
  const suppliedName = String(value || "").trim();
  if (suppliedName && suppliedName.toLowerCase() !== "audio") return sanitizeDownloadName(suppliedName);

  try {
    const filename = decodeURIComponent(new URL(source, window.location.href).pathname.split("/").pop() || "");
    if (filename && filename.includes(".")) return sanitizeDownloadName(filename);
  } catch {
    // Las fuentes data: no tienen una ruta que se pueda usar como nombre.
  }

  const extensionByType = {
    "audio/aac": "aac",
    "audio/mp4": "m4a",
    "audio/mpeg": "mp3",
    "audio/ogg": "ogg",
    "audio/opus": "opus",
    "audio/wav": "wav",
    "audio/webm": "weba",
  };
  const extension = extensionByType[String(type || "").toLowerCase()];
  return extension ? `audio.${extension}` : "audio";
}

function sanitizeDownloadName(value) {
  return String(value || "audio").trim().replace(/[\\/:*?"<>|]+/g, "_") || "audio";
}

async function downloadAudio(source, filename) {
  let objectUrl = "";
  try {
    const response = await fetch(source);
    if (!response.ok) throw new Error("No se pudo descargar el audio.");
    objectUrl = URL.createObjectURL(await response.blob());
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = filename;
    link.click();
  } catch {
    const link = document.createElement("a");
    link.href = source;
    link.download = filename;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.click();
  } finally {
    if (objectUrl) window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  }
}

function formatAudioTime(value) {
  const totalSeconds = Math.max(0, Math.floor(Number(value) || 0));
  const seconds = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const minutes = totalMinutes % 60;
  const hours = Math.floor(totalMinutes / 60);
  return hours
    ? `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`
    : `${totalMinutes}:${String(seconds).padStart(2, "0")}`;
}

function getSafeAudioSource(value) {
  const source = String(value || "").trim();
  if (/^data:audio\/[\w.+-]+;base64,/i.test(source)) return source;

  try {
    const url = new URL(source, window.location.href);
    if (["http:", "https:"].includes(url.protocol)) return url.href;
  } catch {
    return "";
  }
  return "";
}
