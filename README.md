# sqs-notifier-lambda

Sends customer notification emails for billing events.

The billing service publishes a webhook event to an SQS queue whenever something happens on a
customer's account. This Lambda consumes the queue and, for each event, posts a notification to the
notification API, which emails the customer. The email names the app the event is about, which the
Lambda looks up on the Atlassian Marketplace.

## Events

Each SQS message body is one JSON event:

```json
{
  "eventId": "evt-1",
  "customerId": "cus-1",
  "customerEmail": "alice@example.com",
  "appKey": "com.onresolve.jira.groovy.groovyrunner",
  "messageContent": "Your invoice has been paid.",
  "occurredAt": "2026-12-01T09:30:00Z"
}
```

The email body is the time of the event, then the app name and `messageContent`.

## Configuration

Runs on the Node.js 24 Lambda runtime with `index.handler` as the handler.
Assume NOTIFICATION_API_URL is set correctly.

## Code

| File | Purpose |
|---|---|
| `index.ts` | Lambda entry point. Wires up the handler with the real clients |
| `NotificationHandler.ts` | Parses each message and sends the notification |
| `WebhookEvent.ts` | The event published by the billing service |
| `notification/NotificationClient.ts` | Interface to the notification API |
| `notification/HttpNotificationClient.ts` | Posts notifications to the notification API at `NOTIFICATION_API_URL` |
| `applookup/AppCatalog.ts` | Interface to the list of apps |
| `applookup/MarketplaceAppCatalog.ts` | Reads app names from the Atlassian Marketplace REST API |

## Building and testing

Needs Node.js 24.

```bash
npm install
npm test
```
