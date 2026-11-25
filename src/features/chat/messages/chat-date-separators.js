function getMessageDate(message) {
  for (const value of [message?.createdAt, message?.serverTime]) {
    if (value == null) continue;
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isFinite(date.getTime())) return date;
  }
  return null;
}

function getLocalDayKey(date) {
  return [date.getFullYear(), date.getMonth(), date.getDate()].join("-");
}

function getLastDisplayedDate(container) {
  for (let index = container.children.length - 1; index >= 0; index -= 1) {
    const child = container.children[index];
    if (child.classList.contains("chat-date-separator")) {
      const parts = child.dataset.dateKey?.split("-").map(Number);
      if (parts?.length === 3 && parts.every(Number.isFinite)) {
        return new Date(parts[0], parts[1], parts[2]);
      }
    }
    if (!child.classList.contains("message")) continue;
    const date = getMessageDate(child._chatMessage);
    if (date) return date;
  }
  return null;
}

export function createChatDateSeparator(message, previousMessage) {
  const date = getMessageDate(message);
  if (!date) return null;

  const previousDate = getMessageDate(previousMessage);
  if (previousDate && getLocalDayKey(previousDate) === getLocalDayKey(date)) return null;

  const dayLabel = new Intl.DateTimeFormat("es-AR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
  const timeLabel = new Intl.DateTimeFormat("es-AR", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
  const label = `${dayLabel} · ${timeLabel}`;

  const separator = document.createElement("div");
  separator.className = "chat-date-separator";
  separator.dataset.dateKey = getLocalDayKey(date);
  separator.setAttribute("role", "separator");
  separator.setAttribute("aria-label", label);
  separator.textContent = label;
  return separator;
}

export function appendMissingChatDateSeparators(container, now = new Date()) {
  if (!container) return 0;

  const previousDate = getLastDisplayedDate(container);
  if (!previousDate) return 0;

  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (getLocalDayKey(previousDate) === getLocalDayKey(today)) return 0;

  const separator = createChatDateSeparator(
    { createdAt: today },
    { createdAt: previousDate },
  );
  if (!separator) return 0;
  container.append(separator);
  return 1;
}
