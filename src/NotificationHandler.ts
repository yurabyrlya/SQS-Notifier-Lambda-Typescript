import type { Context, SQSBatchItemFailure, SQSBatchResponse, SQSEvent } from 'aws-lambda';
import { AppCatalog } from './applookup/AppCatalog';
import { NotificationClient } from './notification/NotificationClient';
import { WebhookEvent } from './WebhookEvent';

const DATE_FORMAT = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/**
 * Consumes webhook events from SQS and sends a customer notification for each one. The notification
 * names the app the event is about.
 */
export class NotificationHandler {
  constructor(
    private readonly client: NotificationClient,
    private readonly catalog: AppCatalog,
  ) {}

  async handleRequest(event: SQSEvent, context: Context): Promise<SQSBatchResponse> {
    const failures: SQSBatchItemFailure[] = [];

      for (const message of event.Records) {

        try {
          const webhook = this.parse(message.body);
          await this.process(webhook);
        } catch (e) {
          console.error('Failed to process message ', message.messageId, e);
          failures.push({itemIdentifier: message.messageId});

        }
      }
    
    return { batchItemFailures: failures };
  }

  private parse(body: string): WebhookEvent {
    return JSON.parse(body) as WebhookEvent;
  }

  private async process(webhook: WebhookEvent): Promise<void> {
    const email = webhook.customerEmail.trim().toLowerCase();
    const when = `${DATE_FORMAT.format(new Date(webhook.occurredAt))} UTC`;
    const appName = await this.catalog.appName(webhook.appKey);
    const body = `${when}\n${appName}: ${webhook.messageContent}`;

    const status = await this.client.send(email, body);

    if (status < 200 || status >= 300) {
      throw new Error(`Failed to send notification, status: ${status}`);
    }

  }
}
