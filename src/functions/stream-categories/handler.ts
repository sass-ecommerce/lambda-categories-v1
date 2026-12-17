import type { DynamoDBBatchResponse, DynamoDBStreamEvent } from 'aws-lambda';
import { categoryEventsPublisher } from '../../data/category-events.publisher';
import { toCategoryEvent } from './category-event.mapper';

/**
 * Lee el stream de ctv-tbl-categories-write-<env> y publica category.* en
 * EventBridge. Los registros se procesan en orden; ante el primer fallo se
 * devuelve ese registro como batchItemFailure (ReportBatchItemFailures), así
 * Lambda reintenta desde ahí sin republicar los anteriores ni saltarse el orden.
 * Agotados los reintentos, el lote va a la cola ctv-sqs-categories-stream-dlq.
 */
export const handler = async (event: DynamoDBStreamEvent): Promise<DynamoDBBatchResponse> => {
  for (const record of event.Records) {
    const sequenceNumber = record.dynamodb?.SequenceNumber ?? '';
    try {
      const categoryEvent = toCategoryEvent(record);
      if (!categoryEvent) continue;

      const eventId = await categoryEventsPublisher.publish(categoryEvent);
      console.log(
        JSON.stringify({
          message: 'category event published',
          detailType: categoryEvent.detailType,
          categoryId: categoryEvent.detail.categoryId,
          eventId,
          sequenceNumber,
        }),
      );
    } catch (error) {
      console.error(
        JSON.stringify({
          message: 'category event publish failed',
          sequenceNumber,
          eventName: record.eventName,
          error: error instanceof Error ? error.message : String(error),
        }),
      );
      return { batchItemFailures: [{ itemIdentifier: sequenceNumber }] };
    }
  }
  return { batchItemFailures: [] };
};
