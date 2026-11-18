import { syncUnreadBadgesWithVisibility } from "../messages/unread-counters.js";
import { fillChatHistoryViewport } from "../messages/chat-history.js";
import { syncExternalChatCollapseHandleOffset } from "../chat-layout.js";
import { scheduleMessageTimeAdjustment } from "../messages/message-time-layout.js";

export function wireChatViewportEvents() {
window.addEventListener("scroll", syncUnreadBadgesWithVisibility, {
  passive: true,
});
window.addEventListener("resize", syncUnreadBadgesWithVisibility, {
  passive: true,
});
window.addEventListener("resize", () => {
  void fillChatHistoryViewport();
}, { passive: true });
window.addEventListener("resize", syncExternalChatCollapseHandleOffset, {
  passive: true,
});
window.addEventListener("resize", scheduleMessageTimeAdjustment, {
  passive: true,
});
window.addEventListener("load", scheduleMessageTimeAdjustment, { once: true });
document.addEventListener("visibilitychange", syncUnreadBadgesWithVisibility);
}
