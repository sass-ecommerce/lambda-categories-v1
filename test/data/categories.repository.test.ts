import { TransactionCanceledException } from '@aws-sdk/client-dynamodb';
import {
  CategoryConflictError,
  DynamoCategoriesRepository,
  ParentNotFoundError,
  SlugTakenError,
} from '../../src/data/categories.repository';
import type { Category } from '../../src/models/category';

// Único test que mira el formato de DynamoDB: el cliente se reemplaza por un
// falso para ver las transacciones que arma el adaptador.
const TABLE = 'ctv-tbl-categories-write-test';
const client = { send: jest.fn() };
const repository = new DynamoCategoriesRepository(client as never, TABLE);

const category: Category = {
  tenantId: 't1',
  categoryId: 'c1',
  parentId: 'p1',
  type: 'CHILDREN',
  name: 'Polos',
  slug: 'polos',
  createdAt: '2026-01-01T00:00:00.000Z',
};

const transactItems = () => client.send.mock.calls[0][0].input.TransactItems;

const cancelled = (...codes: string[]) =>
  new TransactionCanceledException({
    message: 'cancelled',
    $metadata: {},
    CancellationReasons: codes.map((Code) => ({ Code })),
  });

beforeEach(() => client.send.mockReset());

describe('create', () => {
  it('categoría + reserva del slug + verificación del padre en una transacción', async () => {
    client.send.mockResolvedValue({});

    await repository.create(category);

    expect(transactItems()).toEqual([
      {
        Put: {
          TableName: TABLE,
          Item: { ...category, sk: 'CATEGORY#c1', entity: 'CATEGORY' },
          ConditionExpression: 'attribute_not_exists(sk)',
        },
      },
      {
        Put: {
          TableName: TABLE,
          Item: { tenantId: 't1', sk: 'SLUG#polos', entity: 'SLUG', categoryId: 'c1' },
          ConditionExpression: 'attribute_not_exists(sk)',
        },
      },
      {
        ConditionCheck: {
          TableName: TABLE,
          Key: { tenantId: 't1', sk: 'CATEGORY#p1' },
          ConditionExpression: 'attribute_exists(sk) AND attribute_not_exists(deletedAt)',
        },
      },
    ]);
  });

  it('sin padre no verifica padre', async () => {
    client.send.mockResolvedValue({});
    await repository.create({ ...category, parentId: null, type: 'BASE' });
    expect(transactItems()).toHaveLength(2);
  });

  it.each([
    [['None', 'ConditionalCheckFailed', 'None'], SlugTakenError],
    [['None', 'None', 'ConditionalCheckFailed'], ParentNotFoundError],
    [['None', 'ConditionalCheckFailed', 'ConditionalCheckFailed'], SlugTakenError],
  ])('condiciones %j → %p', async (codes, expected) => {
    client.send.mockRejectedValue(cancelled(...codes));
    await expect(repository.create(category)).rejects.toBeInstanceOf(expected);
  });
});

describe('update', () => {
  const next = { ...category, slug: 'polos-hombre', updatedAt: '2026-02-01T00:00:00.000Z' };

  it('con cambio de slug: libera el anterior y reserva el nuevo', async () => {
    client.send.mockResolvedValue({});
    await repository.update(category, next);

    const [update, release, reserve] = transactItems();
    expect(update.Update.ConditionExpression).toContain('slug = :currentSlug');
    expect(release.Delete.Key).toEqual({ tenantId: 't1', sk: 'SLUG#polos' });
    expect(reserve.Put.Item.sk).toBe('SLUG#polos-hombre');
  });

  it('sin cambio de slug: solo actualiza la categoría', async () => {
    client.send.mockResolvedValue({});
    await repository.update(category, { ...category, name: 'Polos hombre' });
    expect(transactItems()).toHaveLength(1);
  });

  it('slug nuevo ocupado → SlugTakenError; categoría cambiada → CategoryConflictError', async () => {
    client.send.mockRejectedValueOnce(cancelled('None', 'None', 'ConditionalCheckFailed'));
    await expect(repository.update(category, next)).rejects.toBeInstanceOf(SlugTakenError);

    client.send.mockRejectedValueOnce(cancelled('ConditionalCheckFailed'));
    await expect(repository.update(category, { ...category, name: 'X' })).rejects.toBeInstanceOf(
      CategoryConflictError,
    );
  });
});

it('softDelete marca deletedAt y libera el slug; si ya no está activa → CategoryConflictError', async () => {
  client.send.mockResolvedValueOnce({});
  await repository.softDelete(category, '2026-02-01T00:00:00.000Z');
  const [update, release] = transactItems();
  expect(update.Update.UpdateExpression).toBe('SET deletedAt = :now, updatedAt = :now');
  expect(release.Delete.Key).toEqual({ tenantId: 't1', sk: 'SLUG#polos' });

  client.send.mockRejectedValueOnce(cancelled('ConditionalCheckFailed', 'None'));
  await expect(repository.softDelete(category, 'x')).rejects.toBeInstanceOf(CategoryConflictError);
});

it('listByTenant pagina, usa lectura consistente y devuelve categorías sin campos de la tabla', async () => {
  client.send
    .mockResolvedValueOnce({
      Items: [{ ...category, sk: 'CATEGORY#c1', entity: 'CATEGORY' }],
      LastEvaluatedKey: { tenantId: 't1', sk: 'x' },
    })
    .mockResolvedValueOnce({ Items: [{ tenantId: 't1', sk: 'SLUG#polos', entity: 'SLUG' }] });

  await expect(repository.listByTenant('t1')).resolves.toEqual([category]);
  expect(client.send).toHaveBeenCalledTimes(2);
  expect(client.send.mock.calls[0][0].input).toMatchObject({
    ConsistentRead: true,
    ExpressionAttributeValues: { ':tenantId': 't1', ':prefix': 'CATEGORY#' },
  });
});

it('findById devuelve null si no existe', async () => {
  client.send.mockResolvedValue({});
  await expect(repository.findById('t1', 'c1')).resolves.toBeNull();
});
