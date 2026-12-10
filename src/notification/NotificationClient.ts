/**
 * Sends a notification through the downstream notification API.
 *
 * In production this is an HTTP POST to an external API. Assume it behaves like a typical
 * third-party API.
 */
export interface NotificationClient {
  /**
   * @returns the HTTP status code returned by the notification API
   */
  send(email: string, body: string): Promise<number>;
}
