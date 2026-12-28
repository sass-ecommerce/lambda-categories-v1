import { DynamoStoreCategoriesReader } from '../../src/data/store-categories.reader';

// Ítem tal como lo guarda event-rule-categories: el mismo de
// test/contract/read-items.ts en lambda-event-rule-v1. Si cambia allá, cambia aquí.
const stored = {
  tenantId: 't1',
  categoryId: 'polos',
  parentId: 'ropa',
  type: 'CHILDREN',
  name: 'Polos',
  slug: 'polos',
  productCount: 3,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-02T00:00:00.000Z',
};

it('lee todas las páginas y entrega solo los campos públicos', async () => {
  const send = jest
    .fn()
    .mockResolvedValueOnce({ Items: [stored], LastEvaluatedKey: { categoryId: 'polos' } })
    .mockResolvedValueOnce({
      Items: [{ categoryId: 'ropa', type: 'BASE', name: 'Ropa', slug: 'r' }],
    });

  const reader = new DynamoStoreCategoriesReader({ send }, () => 'tbl');

  expect(await reader.listByTenant('t1')).toEqual([
    {
      categoryId: 'polos',
      parentId: 'ropa',
      type: 'CHILDREN',
      name: 'Polos',
      slug: 'polos',
      productCount: 3,
    },
    { categoryId: 'ropa', parentId: null, type: 'BASE', name: 'Ropa', slug: 'r', productCount: 0 },
  ]);
  expect(send.mock.calls[0][0].input).toMatchObject({
    TableName: 'tbl',
    ExpressionAttributeValues: { ':tenantId': 't1' },
  });
  expect(send.mock.calls[1][0].input.ExclusiveStartKey).toEqual({ categoryId: 'polos' });
});
