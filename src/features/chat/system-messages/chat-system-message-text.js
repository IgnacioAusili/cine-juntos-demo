const EMOJI_ONLY_CHARACTER_PATTERN = /^(?:\s|\p{Extended_Pictographic}|\p{Emoji_Presentation}|\p{Emoji_Modifier}|\p{Regional_Indicator}|\uFE0F|\u200D|\u20E3)$/u;
const EMOJI_GLYPH_PATTERN = /[\p{Extended_Pictographic}\p{Emoji_Presentation}]/u;

export function getSystemMessageText(message, isMine) {
  const videoEvent = message.videoEvent;
  if (videoEvent?.action === "video-removed") {
    if (isMine) return "Quitaste el video";
    const name = String(message.name || "Invitado").trim();
    return `${name} quitó el video`;
  }
  if (videoEvent?.action === "video-ready") {
    if (isMine) {
      return videoEvent.isReload
        ? "Se te ha recargado el video"
        : "Se te ha cargado el video";
    }
    const name = String(message.name || "Invitado").trim();
    return videoEvent.isReload
      ? `A ${name} le ha recargado el video`
      : `A ${name} le ha cargado el video`;
  }
  return String(message.text || "").trim();
}

export function getSystemMessageReplyText(message, isMine) {
  const text = getSystemMessageText(message, isMine);
  const name = String(message.name || "Invitado").trim();
  if (!isMine || !name || !text.startsWith(name)) return text;

  const body = text.slice(name.length).trimStart();
  return normalizeOwnSystemBody(body) || text;
}

export function normalizeOwnSystemBody(bodyText) {
  if (/^tiene inconvenientes en el video\b/i.test(bodyText)) {
    return bodyText.replace(/^tiene\b/i, "Tienes");
  }

  const rules = [
    [/^inició el video$/i, "Iniciaste el video"],
    [/^ingresó un video$/i, "Has ingresado un video"],
    [/^reprodujo el video en (.+)$/i, "Has reproducido el video en $1"],
    [/^pausó el video en (.+)$/i, "Has pausado el video en $1"],
    [/^saltó a (.+)$/i, "Saltaste a $1"],
    [/^cambió la velocidad a (.+)$/i, "Cambiaste la velocidad a $1"],
    [/^le ha cargado el video$/i, "Se te ha cargado el video"],
  ];

  for (const [pattern, replacement] of rules) {
    if (pattern.test(bodyText)) {
      return bodyText.replace(pattern, replacement);
    }
  }

  return "";
}

export function isEmojiOnlyText(text) {
  const value = String(text || "").trim();
  if (!value || !EMOJI_GLYPH_PATTERN.test(value)) return false;

  for (const character of value) {
    if (!EMOJI_ONLY_CHARACTER_PATTERN.test(character)) return false;
  }
  return true;
}

export function countEmojiGlyphs(text) {
  const value = String(text || "").trim();
  if (!value) return 0;

  if (typeof Intl.Segmenter === "function") {
    const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
    return [...segmenter.segment(value)].filter(({ segment }) => EMOJI_GLYPH_PATTERN.test(segment)).length;
  }

  return [...value].filter((character) => EMOJI_GLYPH_PATTERN.test(character)).length;
}
