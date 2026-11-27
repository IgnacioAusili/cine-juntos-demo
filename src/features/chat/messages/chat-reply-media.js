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
  const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  icon.setAttribute("viewBox", "0 0 24 24");
  icon.setAttribute("fill", "none");
  icon.setAttribute("stroke", "currentColor");
  icon.setAttribute("stroke-width", "2");
  icon.setAttribute("stroke-linecap", "round");
  icon.setAttribute("stroke-linejoin", "round");
  icon.setAttribute("aria-hidden", "true");
  icon.classList.add("reply-media-icon");

  if (kind === "audio") {
    [
      "M2 10v3",
      "M6 6v11",
      "M10 3v18",
      "M14 8v7",
      "M18 5v13",
      "M22 10v3",
    ].forEach((pathData) => {
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", pathData);
      icon.append(path);
    });
  } else {
    const frame = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    frame.setAttribute("x", "3");
    frame.setAttribute("y", "3");
    frame.setAttribute("width", "18");
    frame.setAttribute("height", "18");
    frame.setAttribute("rx", "2");
    icon.append(frame);

    const sun = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    sun.setAttribute("cx", "8.5");
    sun.setAttribute("cy", "8.5");
    sun.setAttribute("r", "1.5");
    icon.append(sun);

    const landscape = document.createElementNS("http://www.w3.org/2000/svg", "path");
    landscape.setAttribute("d", "m21 15-5-5L5 21");
    icon.append(landscape);
  }

  const label = document.createElement("span");
  label.className = "reply-media-label";
  label.textContent = kind === "audio" ? "Audio" : "Imagen";
  container.append(icon, label);
}
