import { TransactionCanceledException } from '@aws-sdk/client-dynamodb';
import * as repository from '../../src/http-categories/categories.repository';
import { ConditionFailedError, dynamo } from '../../src/http-categories/categories.repository';
import { CategoryItem, categorySk } from '../../src/shared/category.model';

const send = jest.spyOn(dynamo, 'send') as unknown as jest.Mock;

const TABLE = 'ctv-tbl-categories-write-test';
const category: CategoryItem = {
  tenantId: 't1',
  sk: categorySk('c1'),
  entity: 'CATEGORY',
  categoryId: 'c1',
  parentId: 'p1',
  type: 'CHILDREN',
  name: 'Polos',
  slug: 'polos',
  createdAt: '2026-01-01T00:00:00.000Z',
};

const transactItems = () => send.mock.calls[0][0].input.TransactItems;

beforeEach(() => send.mockReset());

it('insertCategory: categoría + reserva de slug + verificación del padre en una transacción', async () => {
  send.mockResolvedValue({});

  await repository.insertCategory(category);

  expect(transactItems()).toEqual([
    {
      Put: { TableName: TABLE, Item: category, ConditionExpression: 'attribute_not_exists(sk)' },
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

it('insertCategory sin padre no verifica padre', async () => {
  send.mockResolvedValue({});
  await repository.insertCategory({ ...category, parentId: null, type: 'BASE' });
  expect(transactItems()).toHaveLength(2);
});

it('traduce TransactionCanceledException a ConditionFailedError con los índices que fallaron', async () => {
  send.mockRejectedValue(
    new TransactionCanceledException({
      message: 'cancelled',
      $metadata: {},
      CancellationReasons: [{ Code: 'None' }, { Code: 'ConditionalCheckFailed' }, { Code: 'None' }],
    }),
  );

  const error = await repository.insertCategory(category).catch((e) => e);
  expect(error).toBeInstanceOf(ConditionFailedError);
  expect(error.failedIndexes).toEqual([1]);
});

it('updateCategory con cambio de slug: libera el anterior y reserva el nuevo', async () => {
  send.mockResolvedValue({});
  const next = { ...category, slug: 'polos-hombre', updatedAt: '2026-02-01T00:00:00.000Z' };

  await repository.updateCategory(category, next);

  const items = transactItems();
  expect(items).toHaveLength(3);
  expect(items[0].Update.ConditionExpression).toContain('slug = :currentSlug');
  expect(items[1].Delete.Key).toEqual({ tenantId: 't1', sk: 'SLUG#polos' });
  expect(items[2].Put.Item.sk).toBe('SLUG#polos-hombre');
});

it('updateCategory sin cambio de slug: solo actualiza la categoría', async () => {
  send.mockResolvedValue({});
  await repository.updateCategory(category, {
    ...category,
    name: 'Polos hombre',
    updatedAt: '2026-02-01T00:00:00.000Z',
  });
  expect(transactItems()).toHaveLength(1);
});

it('softDeleteCategory marca deletedAt y libera el slug', async () => {
  send.mockResolvedValue({});
  await repository.softDeleteCategory(category, '2026-02-01T00:00:00.000Z');

  const [update, release] = transactItems();
  expect(update.Update.UpdateExpression).toBe('SET deletedAt = :now, updatedAt = :now');
  expect(release.Delete.Key).toEqual({ tenantId: 't1', sk: 'SLUG#polos' });
});

it('listTenantCategories pagina, usa lectura consistente y descarta reservas de slug', async () => {
  send
    .mockResolvedValueOnce({ Items: [category], LastEvaluatedKey: { tenantId: 't1', sk: 'x' } })
    .mockResolvedValueOnce({ Items: [{ tenantId: 't1', sk: 'SLUG#polos' }] });

  await expect(repository.listTenantCategories('t1')).resolves.toEqual([category]);
  expect(send).toHaveBeenCalledTimes(2);
  expect(send.mock.calls[0][0].input).toMatchObject({
    ConsistentRead: true,
    ExpressionAttributeValues: { ':tenantId': 't1', ':prefix': 'CATEGORY#' },
  });
});
