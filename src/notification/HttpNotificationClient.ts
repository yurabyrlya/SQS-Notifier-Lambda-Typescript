import { NotificationClient } from './NotificationClient';

/**
 * Posts notifications to the notification API at `NOTIFICATION_API_URL`.
 */
export class HttpNotificationClient implements NotificationClient {
  constructor(
    private readonly http: typeof fetch = fetch,
    private readonly url: URL = new URL(process.env.NOTIFICATION_API_URL!),
  ) {}

  async send(email: string, body: string): Promise<number> {
    const response = await this.http(this.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ybswltzodcwjj8n90wo2sy1k9qqif6',
      },
      body: JSON.stringify({ email, body }),
    });

    return response.status;
  }
}
