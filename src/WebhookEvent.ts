/**
 * A webhook event as published to the queue by the upstream billing service.
 */
export interface WebhookEvent {
  /** Unique id assigned by the publisher; the same event may be published more than once. */
  eventId: string;
  /** Customer the event belongs to. */
  customerId: string;
  /** Where to send the notification. */
  customerEmail: string;
  /** Atlassian Marketplace key of the app the event is about. */
  appKey: string;
  /** Message content to be sent. */
  messageContent: string;
  /** ISO-8601 instant, e.g. "2026-12-01T09:30:00Z". */
  occurredAt: string;
}
