export function openMediaPreviewTab({ kind, src, title = "Vista previa", alt = "" } = {}) {
  if (!src || !["audio", "image"].includes(kind)) return false;

  const previewWindow = window.open("about:blank", "_blank");
  if (!previewWindow) return false;

  try {
    previewWindow.opener = null;
    const previewDocument = previewWindow.document;
    previewDocument.title = title;
    previewDocument.documentElement.lang = "es";
    previewDocument.documentElement.style.colorScheme = "dark";
    previewDocument.body.style.cssText = [
      "display:grid",
      "place-items:center",
      "box-sizing:border-box",
      "width:100%",
      "min-height:100vh",
      "margin:0",
      "padding:20px",
      "background:#11151d",
      "color:#f4f5f6",
      "font:14px system-ui,sans-serif",
    ].join(";");

    const content = previewDocument.createElement("main");
    content.style.cssText = "display:grid;place-items:center;width:100%;min-height:calc(100vh - 40px)";

    if (kind === "audio") {
      const audio = previewDocument.createElement("audio");
      audio.controls = true;
      audio.preload = "metadata";
      audio.src = src;
      audio.setAttribute("aria-label", title);
      audio.style.cssText = "display:block;width:min(720px,calc(100vw - 40px));height:48px;max-width:100%";
      content.append(audio);
    } else {
      const image = previewDocument.createElement("img");
      image.src = src;
      image.alt = alt || title;
      image.style.cssText = "display:block;max-width:calc(100vw - 40px);max-height:calc(100vh - 40px);object-fit:contain";
      content.append(image);
    }

    previewDocument.body.append(content);
    return true;
  } catch {
    previewWindow.location.href = src;
    return false;
  }
}
