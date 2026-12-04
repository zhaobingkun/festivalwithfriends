import type { InteractionEvent } from "../../../packages/shared/src/events";

export function recordInteraction(eventName: InteractionEvent, slug: string) {
  void fetch("/api/v1/events", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ eventName, slug }),
    keepalive: true,
    referrerPolicy: "no-referrer",
  }).catch(() => {});
}
