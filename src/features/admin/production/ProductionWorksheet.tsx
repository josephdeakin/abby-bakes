import { List, ListItem } from '@astryxdesign/core/List';
import { Table } from '@astryxdesign/core/Table';
import { Text } from '@astryxdesign/core/Text';
import type { ProductionRow } from '../../../modules/production/shared';

export default function ProductionWorksheet({
  rows,
}: {
  rows: ProductionRow[];
}) {
  const columns = [
    {
      key: 'productName',
      header: 'Product',
      renderCell: (row: ProductionRow) => row.productName,
    },
    {
      key: 'variantName',
      header: 'Variant',
      renderCell: (row: ProductionRow) => row.variantName,
    },
    {
      key: 'quantity',
      header: 'Ordered units',
      align: 'end' as const,
      renderCell: (row: ProductionRow) => row.quantity,
    },
    {
      key: 'orders',
      header: 'Orders',
      align: 'end' as const,
      renderCell: (row: ProductionRow) => row.orderCount,
    },
  ];

  return (
    <section
      className="admin-production-worksheet"
      aria-label="Production worksheet"
    >
      <section className="admin-production-table" aria-label="Production table">
        <Table
          data={rows}
          columns={columns}
          idKey={(row) => `${row.slug}:${row.variantId}`}
          hasHover
          emptyState={
            <Text>No accepted orders are scheduled for this date.</Text>
          }
        />
      </section>
      <section className="admin-production-mobile" aria-label="Production list">
        {rows.length ? (
          <List hasDividers>
            {rows.map((row) => (
              <ListItem
                key={`${row.slug}:${row.variantId}`}
                label={<Text weight="semibold">{row.productName}</Text>}
                description={`${row.variantName} · ${row.orderCount} ${row.orderCount === 1 ? 'order' : 'orders'}`}
                endContent={<Text weight="semibold">{row.quantity}</Text>}
              />
            ))}
          </List>
        ) : (
          <Text>No accepted orders are scheduled for this date.</Text>
        )}
      </section>
    </section>
  );
}
