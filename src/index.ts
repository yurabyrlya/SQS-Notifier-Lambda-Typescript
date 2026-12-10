import type { Context, SQSEvent } from 'aws-lambda';
import { MarketplaceAppCatalog } from './applookup/MarketplaceAppCatalog';
import { HttpNotificationClient } from './notification/HttpNotificationClient';
import { NotificationHandler } from './NotificationHandler';

const notificationHandler = new NotificationHandler(new HttpNotificationClient(), new MarketplaceAppCatalog());

export const handler = (event: SQSEvent, context: Context) => notificationHandler.handleRequest(event, context);
