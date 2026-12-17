import { marshall } from '@aws-sdk/util-dynamodb';
import type { DynamoDBRecord, DynamoDBStreamEvent } from 'aws-lambda';
import { categoryEventsPublisher } from '../../../src/data/category-events.publisher';
import { handler as streamCategories } from '../../../src/functions/stream-categories';
import { toCategoryEvent } from '../../../src/functions/stream-categories/category-event.mapper';

jest.mock('../../../src/data/category-events.publisher', () => ({
  categoryEventsPublisher: { publish: jest.fn() },
}));

const publish = jest.mocked(categoryEventsPublisher.publish);

const base = {
  tenantId: 't1',
  sk: 'CATEGORY#c1',
  entity: 'CATEGORY',
  categoryId: 'c1',
  parentId: null,
  type: 'BASE',
  name: 'Ropa',
  slug: 'ropa',
  createdAt: '2026-01-01T00:00:00.000Z',
};

let seq = 0;
const record = (
  eventName: DynamoDBRecord['eventName'],
  oldImage?: Record<string, unknown>,
  newImage?: Record<string, unknown>,
): DynamoDBRecord => ({
  eventName,
  dynamodb: {
    SequenceNumber: String(++seq),
    OldImage: oldImage ? (marshall(oldImage) as never) : undefined,
    NewImage: newImage ? (marshall(newImage) as never) : undefined,
  },
});

describe('toCategoryEvent', () => {
  it('INSERT activa → category.created con el contrato de Nest', () => {
    expect(toCategoryEvent(record('INSERT', undefined, base))).toEqual({
      detailType: 'category.created',
      detail: {
        categoryId: 'c1',
        tenantId: 't1',
        parentId: null,
        type: 'BASE',
        name: 'Ropa',
        slug: 'ropa',
        createdAt: '2026-01-01T00:00:00.000Z',
      },
    });
  });

  it('INSERT de una categoría ya borrada (carga inicial) → nada', () => {
    expect(toCategoryEvent(record('INSERT', undefined, { ...base, deletedAt: 'x' }))).toBeNull();
  });

  it('reservas de slug → nada', () => {
    const slug = { tenantId: 't1', sk: 'SLUG#ropa', entity: 'SLUG', categoryId: 'c1' };
    expect(toCategoryEvent(record('INSERT', undefined, slug))).toBeNull();
    expect(toCategoryEvent(record('REMOVE', slug))).toBeNull();
  });

  it('cambio de nombre o slug → category.updated', () => {
    const next = { ...base, name: 'Ropa mujer', updatedAt: '2026-02-01T00:00:00.000Z' };
    expect(toCategoryEvent(record('MODIFY', base, next))).toEqual({
      detailType: 'category.updated',
      detail: {
        categoryId: 'c1',
        tenantId: 't1',
        name: 'Ropa mujer',
        slug: 'ropa',
        updatedAt: '2026-02-01T00:00:00.000Z',
      },
    });
  });

  it('PATCH sin cambios pero con updatedAt nuevo → category.updated (como Nest)', () => {
    const next = { ...base, updatedAt: '2026-02-01T00:00:00.000Z' };
    expect(toCategoryEvent(record('MODIFY', base, next))?.detailType).toBe('category.updated');
  });

  it('re-escritura idéntica (carga inicial repetida) → nada', () => {
    expect(toCategoryEvent(record('MODIFY', base, base))).toBeNull();
  });

  it('borrado lógico → category.deleted', () => {
    const next = {
      ...base,
      deletedAt: '2026-02-01T00:00:00.000Z',
      updatedAt: '2026-02-01T00:00:00.000Z',
    };
    expect(toCategoryEvent(record('MODIFY', base, next))).toEqual({
      detailType: 'category.deleted',
      detail: { categoryId: 'c1', tenantId: 't1' },
    });
  });

  it('compensaciones: restaurar → created; eliminar el ítem → deleted', () => {
    const deleted = { ...base, deletedAt: '2026-02-01T00:00:00.000Z' };
    expect(toCategoryEvent(record('MODIFY', deleted, base))?.detailType).toBe('category.created');
    expect(toCategoryEvent(record('REMOVE', base))?.detailType).toBe('category.deleted');
    expect(toCategoryEvent(record('REMOVE', deleted))).toBeNull();
  });
});

describe('streamCategories', () => {
  beforeEach(() => {
    publish.mockReset();
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  it('publica en orden y omite lo que no genera evento', async () => {
    publish.mockResolvedValue('event-id');
    const event: DynamoDBStreamEvent = {
      Records: [
        record('INSERT', undefined, base),
        record('INSERT', undefined, {
          tenantId: 't1',
          sk: 'SLUG#ropa',
          entity: 'SLUG',
          categoryId: 'c1',
        }),
        record('MODIFY', base, { ...base, name: 'Ropa 2', updatedAt: '2026-02-01T00:00:00.000Z' }),
      ],
    };

    await expect(streamCategories(event)).resolves.toEqual({ batchItemFailures: [] });
    expect(publish.mock.calls.map(([e]) => e.detailType)).toEqual([
      'category.created',
      'category.updated',
    ]);
  });

  it('ante un fallo devuelve ese registro y no publica los siguientes', async () => {
    publish.mockResolvedValueOnce('ok').mockRejectedValueOnce(new Error('throttled'));
    const failing = record('MODIFY', base, {
      ...base,
      name: 'X',
      updatedAt: '2026-02-01T00:00:00.000Z',
    });
    const event: DynamoDBStreamEvent = {
      Records: [record('INSERT', undefined, base), failing, record('REMOVE', base)],
    };

    await expect(streamCategories(event)).resolves.toEqual({
      batchItemFailures: [{ itemIdentifier: failing.dynamodb!.SequenceNumber }],
    });
    expect(publish).toHaveBeenCalledTimes(2);
  });
});
