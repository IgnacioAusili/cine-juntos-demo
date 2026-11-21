import { getStandaloneLinkUrl, getStandaloneRemoteMediaKind } from "./chat-message-media.js";
import { wireChatAudioDucking } from "../../player/media/chat-audio-ducking.js";

const PLAYBACK_RATES = [1, 1.25, 1.5, 2];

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

  const player = document.createElement("div");
  player.className = "message__audio-player";
  player.addEventListener("pointerdown", (event) => event.stopPropagation());
  player.addEventListener("click", (event) => event.stopPropagation());

  const name = document.createElement("span");
  name.className = "message__audio-name";
  name.textContent = attachment.name || "Audio";

  const audio = document.createElement("audio");
  audio.controls = true;
  audio.preload = "metadata";
  audio.src = attachment.src;
  audio.setAttribute("aria-label", `Reproducir ${attachment.name || "audio"}`);
  wireChatAudioDucking(audio);

  const speedButton = document.createElement("button");
  speedButton.type = "button";
  speedButton.className = "message__audio-speed";
  speedButton.textContent = "1×";
  speedButton.setAttribute("aria-label", "Velocidad de reproducción: 1×");
  speedButton.title = "Cambiar velocidad";
  let rateIndex = 0;
  speedButton.addEventListener("click", () => {
    rateIndex = (rateIndex + 1) % PLAYBACK_RATES.length;
    const rate = PLAYBACK_RATES[rateIndex];
    audio.playbackRate = rate;
    const label = `${rate}×`;
    speedButton.textContent = label;
    speedButton.setAttribute("aria-label", `Velocidad de reproducción: ${label}`);
  });

  player.append(name, audio, speedButton);
  container.append(player);
  return player;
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
