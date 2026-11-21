import { dom } from "../../../core/dom.js";

const VIDEO_VOLUME_DUCK_RATIO = 0.2;
const activeChatAudioElements = new Set();
let unduckedVideoVolume = 1;
let unduckedVideoMuted = false;
let activeAudioObserver = null;

export function getVideoVolumeForControls() {
  return activeChatAudioElements.size ? unduckedVideoVolume : dom.videoPlayer.volume;
}

export function getVideoMutedForControls() {
  return activeChatAudioElements.size ? unduckedVideoMuted : dom.videoPlayer.muted;
}

export function setVideoVolumeFromControls(volume) {
  const nextVolume = Number(volume);
  if (!Number.isFinite(nextVolume)) return;

  const normalizedVolume = Math.min(1, Math.max(0, nextVolume));
  if (activeChatAudioElements.size) {
    unduckedVideoVolume = normalizedVolume;
    applyDuckedVideoVolume();
  } else {
    dom.videoPlayer.volume = normalizedVolume;
  }
}

export function setVideoMutedFromControls(muted) {
  if (activeChatAudioElements.size) {
    unduckedVideoMuted = Boolean(muted);
  }
  dom.videoPlayer.muted = Boolean(muted);
}

export function wireChatAudioDucking(audioElement) {
  if (!audioElement || audioElement.dataset.videoAudioDuckingBound === "true") return;
  audioElement.dataset.videoAudioDuckingBound = "true";
  audioElement.addEventListener("play", () => startAudioPlayback(audioElement));

  const stopPlayback = () => stopAudioPlayback(audioElement);
  audioElement.addEventListener("pause", stopPlayback);
  audioElement.addEventListener("ended", stopPlayback);
  audioElement.addEventListener("error", stopPlayback);
  audioElement.addEventListener("emptied", stopPlayback);
}

function startAudioPlayback(audioElement) {
  activeChatAudioElements.forEach((activeAudio) => {
    if (activeAudio !== audioElement) activeAudio.pause();
  });

  if (activeChatAudioElements.has(audioElement)) return;
  if (!activeChatAudioElements.size) {
    unduckedVideoVolume = dom.videoPlayer.volume;
    unduckedVideoMuted = dom.videoPlayer.muted;
  }
  activeChatAudioElements.add(audioElement);
  observeActiveAudioElements();
  applyDuckedVideoVolume();
}

function stopAudioPlayback(audioElement) {
  if (!activeChatAudioElements.delete(audioElement) || activeChatAudioElements.size) return;

  dom.videoPlayer.volume = unduckedVideoVolume;
  dom.videoPlayer.muted = unduckedVideoMuted;
  activeAudioObserver?.disconnect();
  activeAudioObserver = null;
}

function applyDuckedVideoVolume() {
  dom.videoPlayer.volume = unduckedVideoVolume * VIDEO_VOLUME_DUCK_RATIO;
  dom.videoPlayer.muted = unduckedVideoMuted;
}

function observeActiveAudioElements() {
  if (activeAudioObserver || !document.body) return;
  activeAudioObserver = new MutationObserver(() => {
    activeChatAudioElements.forEach((audioElement) => {
      if (audioElement.isConnected) return;
      audioElement.pause();
      stopAudioPlayback(audioElement);
    });
  });
  activeAudioObserver.observe(document.body, { childList: true, subtree: true });
}
