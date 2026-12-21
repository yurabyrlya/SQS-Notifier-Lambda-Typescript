import { NotificationClient } from './NotificationClient';

function notificationApiUrl(): URL {
  const value = process.env.NOTIFICATION_API_URL;
  if (!value) {
    throw new Error('NOTIFICATION_API_URL is not set');
  }
  if (!URL.canParse(value)) {
    throw new Error(`NOTIFICATION_API_URL is not a valid URL: "${value}"`);
  }
  return new URL(value);
}

/**
 * Posts notifications to the notification API at `NOTIFICATION_API_URL`.
 */
export class HttpNotificationClient implements NotificationClient {
  constructor(
    private readonly http: typeof fetch = fetch,
    private readonly url: URL = notificationApiUrl(),
  ) {}

  async send(email: string, body: string): Promise<number> {
    const response = await this.http(this.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.NOTIFICATION_API_TOKEN}`,
      },
      body: JSON.stringify({ email, body }),
    });

    return response.status;
  }
}
