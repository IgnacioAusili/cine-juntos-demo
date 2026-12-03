export function openMediaPreviewTab({ kind, src, title = "Vista previa", alt = "" } = {}) {
  if (!src || !["audio", "image"].includes(kind)) return false;

  const previewWindow = window.open("about:blank", "_blank");
  if (!previewWindow) return false;

  try {
    previewWindow.opener = null;
    const previewDocument = previewWindow.document;
    const stylesheet = previewDocument.createElement("link");
    stylesheet.rel = "stylesheet";
    stylesheet.href = new URL("/styles/media-preview-tab.css", window.location.origin).href;
    previewDocument.head.append(stylesheet);
    previewDocument.title = title;
    previewDocument.documentElement.lang = "es";
    previewDocument.documentElement.classList.add("runtime-media-preview-root");
    previewDocument.body.className = "runtime-media-preview";

    const content = previewDocument.createElement("main");
    content.className = "runtime-media-preview__content";

    if (kind === "audio") {
      const audio = previewDocument.createElement("audio");
      audio.controls = true;
      audio.preload = "metadata";
      audio.src = src;
      audio.setAttribute("aria-label", title);
      audio.className = "runtime-media-preview__audio";
      content.append(audio);
    } else {
      const image = previewDocument.createElement("img");
      image.src = src;
      image.alt = alt || title;
      image.className = "runtime-media-preview__image";
      content.append(image);
    }

    previewDocument.body.append(content);
    return true;
  } catch {
    previewWindow.location.href = src;
    return false;
  }
}
