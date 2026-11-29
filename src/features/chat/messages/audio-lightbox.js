import { hideTooltip } from "../../icons-tooltips.js";

let audioLightbox = null;
let audioViewport = null;
let audioCloseButton = null;
let activePlayer = null;
let playerPlaceholder = null;
let returnFocusTarget = null;
let removePlayerOnClose = false;
let tooltipPortalPlaceholders = [];

function ensureAudioLightbox() {
  if (audioLightbox) return audioLightbox;

  audioLightbox = document.createElement("dialog");
  audioLightbox.id = "audioLightbox";
  audioLightbox.className = "image-lightbox audio-lightbox";
  audioLightbox.setAttribute("aria-label", "Reproductor de audio ampliado");
  audioLightbox.innerHTML = `
    <div class="image-lightbox__surface">
      <button class="image-lightbox__button image-lightbox__close" type="button" data-audio-lightbox-action="close" aria-label="Cerrar reproductor">
        <span class="image-lightbox__icon" data-lucide="x" aria-hidden="true"></span>
      </button>
      <div class="image-lightbox__viewport audio-lightbox__viewport" data-audio-lightbox-action="dismiss" aria-label="Reproductor ampliado"></div>
    </div>
  `;
  document.body.append(audioLightbox);
  window.lucide?.createIcons();

  audioViewport = audioLightbox.querySelector(".audio-lightbox__viewport");
  audioCloseButton = audioLightbox.querySelector('[data-audio-lightbox-action="close"]');
  audioLightbox.addEventListener("click", (event) => {
    event.stopPropagation();
    const action = event.target.closest("[data-audio-lightbox-action]")?.dataset.audioLightboxAction;
    if (action === "close" || action === "dismiss" || event.target === audioLightbox) {
      closeAudioLightbox();
    }
  });
  audioLightbox.addEventListener("cancel", (event) => {
    event.preventDefault();
    closeAudioLightbox();
  });

  return audioLightbox;
}

export function openAudioLightbox(player, { returnFocusTarget: focusTarget = null, removeOnClose = false } = {}) {
  if (!player) return;
  const dialog = ensureAudioLightbox();
  if (dialog.open) return;

  playerPlaceholder = document.createComment("audio-player-position");
  player.parentNode?.insertBefore(playerPlaceholder, player);
  activePlayer = player;
  returnFocusTarget = focusTarget;
  removePlayerOnClose = removeOnClose;
  player.classList.add("message__audio-player--expanded");
  audioViewport.append(player);
  hideTooltip(true);
  dialog.showModal();
  moveTooltipLayersIntoDialog(dialog);
  audioCloseButton?.focus({ preventScroll: true });
}

function closeAudioLightbox() {
  if (!audioLightbox?.open) return;
  const player = activePlayer;
  if (player) player.classList.remove("message__audio-player--expanded");

  if (removePlayerOnClose && player) {
    player.querySelector("audio")?.pause();
    player.remove();
    playerPlaceholder?.remove();
  } else if (playerPlaceholder?.parentNode && player) {
    playerPlaceholder.replaceWith(player);
  } else if (player) {
    player.querySelector("audio")?.pause();
    player.remove();
  }

  audioLightbox.close();
  hideTooltip(true);
  restoreTooltipLayers();
  (returnFocusTarget || player?.querySelector(".message__audio-play"))?.focus({ preventScroll: true });
  activePlayer = null;
  playerPlaceholder = null;
  returnFocusTarget = null;
  removePlayerOnClose = false;
}

function moveTooltipLayersIntoDialog(dialog) {
  const layers = [
    document.querySelector("#tooltipLayer"),
    document.querySelector(".tooltip-layer__svg"),
  ].filter((layer) => layer && !dialog.contains(layer));

  tooltipPortalPlaceholders = layers.map((layer) => {
    const placeholder = document.createComment("audio-lightbox-tooltip-position");
    layer.parentNode?.insertBefore(placeholder, layer);
    dialog.append(layer);
    return { layer, placeholder };
  });
}

function restoreTooltipLayers() {
  tooltipPortalPlaceholders.forEach(({ layer, placeholder }) => {
    if (placeholder.parentNode) placeholder.replaceWith(layer);
    else layer.remove();
  });
  tooltipPortalPlaceholders = [];
}
