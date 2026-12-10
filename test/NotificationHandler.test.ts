import type { Context, SQSBatchResponse, SQSEvent, SQSRecord } from 'aws-lambda';
import { beforeEach, expect, test } from 'vitest';
import { NotificationHandler } from '../src/NotificationHandler';
import { NotificationClient } from '../src/notification/NotificationClient';

/** Records successful sends. Throws for any address in `failFor`, like a network error. */
class FakeClient implements NotificationClient {
  readonly failFor = new Set<string>();
  readonly sentTo: string[] = [];

  async send(email: string, body: string): Promise<number> {
    if (this.failFor.has(email)) {
      throw new Error('connection reset');
    }
    this.sentTo.push(email);
    return 200;
  }
}

let client: FakeClient;
let handler: NotificationHandler;

beforeEach(() => {
  client = new FakeClient();
  handler = new NotificationHandler(client, { appName: async () => 'ScriptRunner for Jira' });
});

test('sendsNotification', async () => {
  const response = await handler.handleRequest(batch(message('msg-1', event('evt-1', 'Alice@Example.com'))), {} as Context);

  expect(response.batchItemFailures).toEqual([]);
  expect(client.sentTo).toEqual(['alice@example.com']);
});

test('malformedMessageIsReportedAsFailed', async () => {
  const response = await handler.handleRequest(batch(message('msg-1', 'not json')), {} as Context);

  expect(failedIds(response)).toEqual(['msg-1']);
  expect(client.sentTo).toEqual([]);
});

test('oneFailureDoesNotStopTheRestOfTheBatch', async () => {
  client.failFor.add('b@example.com');

  const response = await handler.handleRequest(batch(
    message('msg-1', event('evt-1', 'a@example.com')),
    message('msg-2', event('evt-2', 'b@example.com')),
    message('msg-3', event('evt-3', 'c@example.com'))), {} as Context);

  expect(failedIds(response)).toEqual(['msg-2']);
  expect(client.sentTo).toEqual(['a@example.com', 'c@example.com']);
});

function failedIds(response: SQSBatchResponse): string[] {
  return response.batchItemFailures.map((failure) => failure.itemIdentifier);
}

function event(eventId: string, email: string): string {
  return JSON.stringify({
    eventId,
    customerId: 'cus-1',
    customerEmail: email,
    appKey: 'com.onresolve.jira.groovy.groovyrunner',
    messageContent: 'Your invoice has been paid.',
    occurredAt: '2026-12-01T09:30:00Z',
  });
}

function message(messageId: string, body: string): SQSRecord {
  return { messageId, body } as SQSRecord;
}

function batch(...messages: SQSRecord[]): SQSEvent {
  return { Records: messages };
}
