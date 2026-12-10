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

    try {
      for (const message of event.Records) {
        const webhook = this.parse(message.body);
        await this.process(webhook);
      }
    } catch (e) {
      console.log('ERROR failed to process batch');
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

    await this.client.send(email, body);
  }
}
