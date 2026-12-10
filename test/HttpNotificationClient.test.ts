import { expect, test, vi } from 'vitest';
import { HttpNotificationClient } from '../src/notification/HttpNotificationClient';

const API_URL = new URL('https://notifications.example.com/send');

test('postsToTheApiAndReturnsTheStatus', async () => {
  const http = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 202 }));
  const client = new HttpNotificationClient(http, API_URL);

  expect(await client.send('alice@example.com', 'Your invoice has been paid.')).toBe(202);

  const [url, init] = http.mock.calls[0];
  expect(init?.method).toBe('POST');
  expect(url).toEqual(API_URL);
});
