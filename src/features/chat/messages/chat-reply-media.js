export function getReplyMediaKind(replyTarget, label = "") {
  if (replyTarget?.audio) return "audio";
  if (replyTarget?.image || (Array.isArray(replyTarget?.images) && replyTarget.images.length)) {
    return "image";
  }

  const normalizedLabel = String(label || replyTarget?.text || "").trim().toLowerCase();
  if (normalizedLabel === "(audio)") return "audio";
  if (normalizedLabel === "(imagen)") return "image";
  return null;
}

export function appendReplyMediaLabel(container, kind) {
  const icon = document.createElement("span");
  icon.className = `reply-media-icon icon-mask icon-mask--media-${kind === "audio" ? "audio" : "image"}`;
  icon.setAttribute("aria-hidden", "true");

  const label = document.createElement("span");
  label.className = "reply-media-label";
  label.textContent = kind === "audio" ? "Audio" : "Imagen";
  container.append(icon, label);
}
