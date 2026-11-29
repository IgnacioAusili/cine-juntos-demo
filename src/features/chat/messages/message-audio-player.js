import { getStandaloneLinkUrl, getStandaloneRemoteMediaKind } from "./chat-message-media.js";
import { wireChatAudioDucking } from "../../player/media/chat-audio-ducking.js";
import { openAudioLightbox } from "./audio-lightbox.js";
import { openMediaPreviewTab } from "./media-preview-tab.js";

const PLAYBACK_RATES = [0.5, 1, 1.5, 2, 2.5];
// Un solo elemento de audio por mensaje mantiene sincronizadas ambas vistas sin duplicar sonido.
const sharedAudioByMessage = new WeakMap();

function createAudioIcon(name) {
  const iconDefinition = window.lucide?.[name === "pause" ? "Pause" : "Play"];
  if (!Array.isArray(iconDefinition) || typeof window.lucide?.createElement !== "function") return null;

  const [tag, attributes, children] = iconDefinition;
  return window.lucide.createElement([
    tag,
    {
      ...attributes,
      width: 18,
      height: 18,
      class: `lucide lucide-${name}`,
      "aria-hidden": "true",
    },
    children,
  ]);
}

function setAudioButtonIcon(button, name) {
  if (button.dataset.lucideIcon === name && button.querySelector("svg.lucide")) return;
  const icon = createAudioIcon(name);
  if (!icon) return;
  button.dataset.lucideIcon = name;
  button.replaceChildren(icon);
}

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
      size: typeof attachment === "object" ? Math.max(0, Number(attachment.size) || 0) : 0,
      waveform: typeof attachment === "object" ? normalizeAudioWaveform(attachment.waveform) : [],
    };
  }

  if (getStandaloneRemoteMediaKind(messageText) !== "audio") return null;
  return {
    src: getStandaloneLinkUrl(messageText),
    name: "Audio",
    type: "",
    size: 0,
    waveform: [],
  };
}

export function appendMessageAudio(container, attachment, syncIdentity = null) {
  if (!container || !attachment?.src) return null;

  const player = document.createElement("div");
  player.className = "message__audio-player";
  player.setAttribute("role", "group");
  player.setAttribute("aria-label", "Reproductor de audio");
  player.addEventListener("click", (event) => event.stopPropagation());

  const audio = getSharedMessageAudio(syncIdentity, attachment.src);
  const fallbackLink = document.createElement("a");
  fallbackLink.className = "message__link message__link--truncated";
  fallbackLink.href = attachment.src;
  fallbackLink.target = "_blank";
  fallbackLink.rel = "noreferrer";
  fallbackLink.textContent = attachment.src;
  const showAudioLink = () => {
    if (player.isConnected) player.replaceWith(fallbackLink);
  };
  audio.addEventListener("error", showAudioLink, { once: true });

  const playButton = document.createElement("button");
  playButton.type = "button";
  playButton.className = "message__audio-play";
  setAudioButtonIcon(playButton, "play");
  playButton.setAttribute("aria-label", "Reproducir audio");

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

  const audioContent = document.createElement("div");
  audioContent.className = "message__audio-content";

  const waveform = document.createElement("div");
  waveform.className = "message__audio-waveform";
  waveform.setAttribute("role", "group");
  waveform.setAttribute("aria-label", "Forma de onda y posición del audio");

  const waveformMarkup = createWaveformMarkup(attachment.waveform);
  const waveformMuted = document.createElement("span");
  waveformMuted.className = "message__audio-wave-bars message__audio-wave-bars--muted";
  waveformMuted.setAttribute("aria-hidden", "true");
  waveformMuted.innerHTML = waveformMarkup;

  const waveformActive = document.createElement("span");
  waveformActive.className = "message__audio-wave-bars message__audio-wave-bars--active";
  waveformActive.setAttribute("aria-hidden", "true");
  waveformActive.innerHTML = waveformMarkup;

  const playhead = document.createElement("span");
  playhead.className = "message__audio-playhead";
  playhead.setAttribute("aria-hidden", "true");
  waveform.append(waveformMuted, waveformActive, playhead, timeline);

  const audioDetails = document.createElement("div");
  audioDetails.className = "message__audio-details";
  const sizeSeparator = document.createElement("span");
  sizeSeparator.className = "message__audio-separator";
  sizeSeparator.textContent = ", ";
  sizeSeparator.hidden = !attachment.size;
  const fileSize = document.createElement("span");
  fileSize.className = "message__audio-size";
  fileSize.textContent = formatAudioFileSize(attachment.size);
  fileSize.hidden = !attachment.size;
  audioDetails.append(remainingTime, sizeSeparator, fileSize);
  audioContent.append(waveform, audioDetails);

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

  const audioControls = document.createElement("div");
  audioControls.className = "message__audio-controls";
  audioControls.append(speedSlot);

  let showElapsedTime = false;
  const updateTimeline = () => {
    const duration = Number(audio.duration);
    if (!Number.isFinite(duration) || duration <= 0) {
      remainingTime.textContent = "--:--";
      remainingTime.setAttribute("aria-label", "Tiempo restante no disponible");
      timeline.value = "0";
      waveform.style.setProperty("--audio-progress", "0%");
      timeline.setAttribute("aria-valuetext", "Duración desconocida");
      return;
    }
    const currentTime = Number(audio.currentTime) || 0;
    const progress = Math.max(0, Math.min(1, currentTime / duration));
    remainingTime.textContent = showElapsedTime
      ? formatAudioTime(currentTime)
      : formatAudioTime(duration);
    remainingTime.setAttribute(
      "aria-label",
      `${showElapsedTime ? "Tiempo transcurrido" : "Duración del audio"}: ${formatAudioTime(showElapsedTime ? currentTime : duration)}`,
    );
    timeline.value = String(Math.round(progress * 1000));
    waveform.style.setProperty("--audio-progress", `${progress * 100}%`);
    timeline.setAttribute("aria-valuetext", `${formatAudioTime(currentTime)} de ${formatAudioTime(duration)}`);
  };

  const updatePlayButton = () => {
    const isPlaying = !audio.paused && !audio.ended;
    setAudioButtonIcon(playButton, isPlaying ? "pause" : "play");
    playButton.setAttribute("aria-label", isPlaying ? "Pausar audio" : "Reproducir audio");
  };

  const updateSpeedButton = () => {
    const currentRateIndex = PLAYBACK_RATES.indexOf(Number(audio.playbackRate));
    if (currentRateIndex >= 0) rateIndex = currentRateIndex;
    const label = `${Number(audio.playbackRate) || 1}×`;
    speedLabel.textContent = label;
    speedButton.setAttribute("aria-label", `Velocidad de reproducción: ${label}`);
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
  audio.addEventListener("ratechange", updateSpeedButton);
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
      ? "Cambiar a duración total"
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

  speedButton.addEventListener("click", () => {
    const currentRateIndex = PLAYBACK_RATES.indexOf(Number(audio.playbackRate));
    rateIndex = ((currentRateIndex >= 0 ? currentRateIndex : rateIndex) + 1) % PLAYBACK_RATES.length;
    const rate = PLAYBACK_RATES[rateIndex];
    audio.playbackRate = rate;
    updateSpeedButton();
    speedButton.dataset.tooltip = "Clic para cambiar";
  });

  if (!audio.isConnected) player.append(audio);
  player.append(playButton, audioContent, audioControls);
  container.append(player);
  if (!audio.src) {
    audio.src = attachment.src;
    audio.load();
  }
  if (audio.error) showAudioLink();
  updateTimeline();
  updatePlayButton();
  updateSpeedButton();
  return player;
}

function getSharedMessageAudio(syncIdentity, source) {
  const hasIdentity = syncIdentity && typeof syncIdentity === "object";
  const current = hasIdentity ? sharedAudioByMessage.get(syncIdentity) : null;
  if (current?.source === source) return current.audio;

  const audio = document.createElement("audio");
  audio.className = "message__audio-native";
  audio.preload = "metadata";
  audio.tabIndex = -1;
  audio.setAttribute("aria-label", "Audio adjunto");
  audio.setAttribute("aria-hidden", "true");
  wireChatAudioDucking(audio);
  if (hasIdentity) sharedAudioByMessage.set(syncIdentity, { source, audio });
  return audio;
}

export function updateMessageAudioWaveform(player, waveform) {
  if (!player) return false;
  const markup = createWaveformMarkup(waveform);
  const layers = player.querySelectorAll(".message__audio-wave-bars");
  if (!layers.length) return false;
  layers.forEach((layer) => {
    layer.innerHTML = markup;
  });
  return true;
}

export function runMessageAudioMenuAction(action, message, player) {
  const attachment = getRenderableMessageAudio(message, message?.text || "");
  if (!attachment) return false;

  if (action === "download-audio") {
    void downloadAudio(attachment.src, getDownloadName(attachment.name, attachment.src, attachment.type));
    return true;
  }
  if (action === "open-audio") {
    return openMediaPreviewTab({ kind: "audio", src: attachment.src, title: attachment.name || "Audio" });
  }
  if (action === "expand-audio" && player) {
    openAudioLightbox(player);
    return true;
  }
  return false;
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
    : `${String(totalMinutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function formatAudioFileSize(value) {
  const bytes = Math.max(0, Number(value) || 0);
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) {
    return `${new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 }).format(bytes / 1024)} KB`;
  }
  return `${new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 }).format(bytes / (1024 * 1024))} MB`;
}

function normalizeAudioWaveform(value) {
  if (!Array.isArray(value)) return [];
  const peaks = value.slice(0, 32).map((peak) => Math.max(0, Math.min(1, Number(peak) || 0)));
  const maximumPeak = Math.max(0, ...peaks);
  return maximumPeak > 0 ? peaks.map((peak) => peak / maximumPeak) : peaks;
}

function createWaveformMarkup(waveform) {
  const peaks = normalizeAudioWaveform(waveform);
  return Array.from({ length: 32 }, (_, index) => {
    const peak = peaks[index];
    if (!Number.isFinite(peak)) return '<i class="message__audio-wave-bar--flat"></i>';
    if (peak < 0.015) return '<i class="message__audio-wave-bar--flat"></i>';
    const height = Math.max(1, Math.min(8, Math.ceil(peak * 8)));
    return `<i class="message__audio-wave-bar--height-${height}"></i>`;
  }).join("");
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
