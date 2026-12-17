import { EventBridgeClient, PutEventsCommand } from '@aws-sdk/client-eventbridge';
import type { CategoryEvent } from '../models/category-event';
import { config } from '../shared/config';

/** Source de los eventos category.* en el bus (el mismo que usaba Nest). */
export const CATEGORY_EVENT_SOURCE = 'ctv.categories';

export interface CategoryEventsPublisher {
  /** Publica un evento; lanza si EventBridge lo rechaza. Devuelve el id del evento. */
  publish(event: CategoryEvent): Promise<string | undefined>;
}

class EventBridgeCategoryEventsPublisher implements CategoryEventsPublisher {
  constructor(private readonly client: EventBridgeClient) {}

  async publish(event: CategoryEvent): Promise<string | undefined> {
    const response = await this.client.send(
      new PutEventsCommand({
        Entries: [
          {
            EventBusName: config.eventBusArn,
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
  }
}

export const categoryEventsPublisher: CategoryEventsPublisher =
  new EventBridgeCategoryEventsPublisher(new EventBridgeClient({ region: config.region }));
