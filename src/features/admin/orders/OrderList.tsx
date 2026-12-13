import { List, ListItem } from '@astryxdesign/core/List';
import { Table } from '@astryxdesign/core/Table';
import { Text } from '@astryxdesign/core/Text';
import { Link } from '@astryxdesign/core/Link';
import type { OrderStatus } from '../../../modules/orders/shared';

type OrderRow = {
  id: string;
  reference: string;
  status: OrderStatus;
  createdAt: Date | string;
  snapshot: {
    customer: { name: string };
    fulfilment: { name: string; businessDate: string; localStart: string };
    totalPence: number;
  };
};

const money = new Intl.NumberFormat('en-GB', {
  style: 'currency',
  currency: 'GBP',
});
const dateTime = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Europe/London',
});
const slotDate = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  timeZone: 'Europe/London',
});
const statusLabels: Record<OrderStatus, string> = {
  pending: 'Pending',
  accepted: 'Accepted',
  ready: 'Ready',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

function createdAt(value: Date | string) {
  return dateTime.format(new Date(value));
}

function orderHref(order: OrderRow) {
  return `/admin/orders/${encodeURIComponent(order.id)}/`;
}

export default function OrderList({ orders }: { orders: OrderRow[] }) {
  const columns = [
    {
      key: 'reference',
      header: 'Order',
      renderCell: (order: OrderRow) => (
        <Link href={orderHref(order)}>{order.reference}</Link>
      ),
    },
    {
      key: 'customer',
      header: 'Customer',
      renderCell: (o: OrderRow) => o.snapshot.customer.name,
    },
    {
      key: 'status',
      header: 'Status',
      renderCell: (o: OrderRow) => statusLabels[o.status],
    },
    {
      key: 'created',
      header: 'Placed',
      renderCell: (o: OrderRow) => createdAt(o.createdAt),
    },
    {
      key: 'fulfilment',
      header: 'Fulfilment',
      renderCell: (o: OrderRow) =>
        `${o.snapshot.fulfilment.businessDate} · ${o.snapshot.fulfilment.localStart}`,
    },
    {
      key: 'total',
      header: 'Total',
      align: 'end' as const,
      renderCell: (o: OrderRow) => money.format(o.snapshot.totalPence / 100),
    },
  ];

  return (
    <section className="admin-orders-list" aria-label="Orders">
      <section className="admin-orders-table" aria-label="Order table">
        <Table data={orders} columns={columns} idKey="id" hasHover />
      </section>
      <section className="admin-orders-mobile" aria-label="Order list">
        <List hasDividers>
          {orders.map((order) => (
            <ListItem
              key={order.id}
              href={orderHref(order)}
              label={
                <Text weight="semibold">
                  {order.reference} · {order.snapshot.customer.name}
                </Text>
              }
              description={`${statusLabels[order.status]} · ${slotDate.format(new Date(`${order.snapshot.fulfilment.businessDate}T12:00:00.000Z`))}, ${order.snapshot.fulfilment.localStart}`}
              endContent={
                <Text>{money.format(order.snapshot.totalPence / 100)}</Text>
              }
            />
          ))}
        </List>
      </section>
    </section>
  );
}
