import { EventBridgeClient, PutEventsCommand } from '@aws-sdk/client-eventbridge';
import { CATEGORY_EVENT_SOURCE, CategoryEvent } from './category-event.mapper';

const requireEnv = (name: string): string => {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
};

const EVENT_BUS_ARN = requireEnv('EVENT_BUS_ARN');

const eventBridge = new EventBridgeClient({
  region: process.env.REGION ?? process.env.AWS_REGION ?? 'us-east-1',
});

/** Publica un evento; lanza si EventBridge lo rechaza (también si es parcial). */
export const publishCategoryEvent = async (event: CategoryEvent): Promise<string | undefined> => {
  const response = await eventBridge.send(
    new PutEventsCommand({
      Entries: [
        {
          EventBusName: EVENT_BUS_ARN,
          Source: CATEGORY_EVENT_SOURCE,
          DetailType: event.detailType,
          Detail: JSON.stringify(event.detail),
        },
      ],
    }),
  );

  if (response.FailedEntryCount && response.FailedEntryCount > 0) {
    const entry = response.Entries?.[0];
    throw new Error(
      `EventBridge rejected ${event.detailType}: ${entry?.ErrorCode} ${entry?.ErrorMessage}`,
    );
  }
  return response.Entries?.[0]?.EventId;
};
