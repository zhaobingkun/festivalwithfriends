export const interactionEvents = ["share_clicked", "shared_calendar_viewed"] as const;
export type InteractionEvent = typeof interactionEvents[number];
