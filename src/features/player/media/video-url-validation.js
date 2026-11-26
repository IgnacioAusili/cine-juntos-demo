const INVALID_VIDEO_URL_MESSAGE =
  "Pegá una URL HTTP o HTTPS válida";
const UNSUPPORTED_VIDEO_URL_MESSAGE =
  "El enlace no respondió como un video que pueda reproducir el navegador";
export const VIDEO_URL_PROBE_UNKNOWN_MESSAGE =
  "No se pudo comprobar el enlace; podés intentar cargarlo igual";
const VIDEO_URL_PROBE_TIMEOUT_MS = 15_000;

export function getVideoUrlValidationMessage(source) {
  const normalized = String(source || "").trim();
  if (!normalized) return "";

  let url;
  try {
    url = new URL(normalized);
  } catch {
    return INVALID_VIDEO_URL_MESSAGE;
  }

  if (!["http:", "https:"].includes(url.protocol) || !url.hostname) {
    return INVALID_VIDEO_URL_MESSAGE;
  }

  return "";
}

export function probeVideoUrl(source, { signal, timeoutMs = VIDEO_URL_PROBE_TIMEOUT_MS } = {}) {
  const validationMessage = getVideoUrlValidationMessage(source);
  if (validationMessage) return Promise.resolve({ status: "invalid", message: validationMessage });
  if (signal?.aborted) return Promise.resolve({ status: "aborted", message: "" });

  return new Promise((resolve) => {
    // Este elemento queda separado del DOM visible; solo solicita los datos que
    // el navegador necesita para identificar el video antes de habilitar Cargar.
    const video = document.createElement("video");
    let timeoutId = null;
    let settled = false;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      video.removeEventListener("loadedmetadata", handleMetadata);
      video.removeEventListener("loadeddata", handleData);
      video.removeEventListener("error", handleError);
      signal?.removeEventListener("abort", handleAbort);
      video.pause();
      video.removeAttribute("src");
      video.load();
      resolve(result);
    };

    const hasVideoDimensions = () => video.videoWidth > 0 && video.videoHeight > 0;
    const handleMetadata = () => {
      if (hasVideoDimensions()) finish({ status: "valid", message: "" });
    };
    const handleData = () => {
      finish(hasVideoDimensions()
        ? { status: "valid", message: "" }
        : { status: "invalid", message: UNSUPPORTED_VIDEO_URL_MESSAGE });
    };
    const handleError = () => {
      const errorCode = video.error?.code;
      const isUnsupportedSource = errorCode === MediaError.MEDIA_ERR_DECODE
        || errorCode === MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED;
      finish(isUnsupportedSource
        ? { status: "invalid", message: UNSUPPORTED_VIDEO_URL_MESSAGE }
        : { status: "unknown", message: VIDEO_URL_PROBE_UNKNOWN_MESSAGE });
    };
    const handleAbort = () => finish({ status: "aborted", message: "" });

    video.preload = "metadata";
    video.addEventListener("loadedmetadata", handleMetadata);
    video.addEventListener("loadeddata", handleData);
    video.addEventListener("error", handleError);
    signal?.addEventListener("abort", handleAbort, { once: true });
    timeoutId = window.setTimeout(
      () => finish({ status: "unknown", message: VIDEO_URL_PROBE_UNKNOWN_MESSAGE }),
      timeoutMs,
    );
    video.src = String(source || "").trim();
    video.load();
  });
}
