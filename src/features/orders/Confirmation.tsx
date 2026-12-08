import { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { money } from '../catalogue/catalogue';
import { fulfilmentOptions } from '../checkout/checkout';
import { readDemoOrder, type Order } from './orders';

export default function Confirmation() {
  const [order, setOrder] = useState<Order | undefined | null>(null);
  useEffect(() => setOrder(readDemoOrder()), []);
  if (order === null) return <p role="status">Loading your demo order…</p>;
  if (!order) return <div className="empty-state"><h2>No demo order found</h2><p>Place a demo order in this browser tab to see its confirmation.</p><a className="button" href="/shop/">Return to the shop</a></div>;

  const { customer } = order;
  const method = fulfilmentOptions.find(({ id }) => id === customer.fulfilment);
  return <div className="commerce-grid confirmation-grid">
    <section className="confirmation-details">
      <p className="reference">{order.reference}</p>
      <h2>Demo order received</h2>
      <p>Thanks for trying the Abby Bakes checkout. No payment was taken, and this order won’t be fulfilled or emailed.</p>
      <h3>Contact details</h3>
      <address>{customer.name}<br />{customer.email}{customer.phone && <><br />{customer.phone}</>}</address>
      <h3>{method?.name}</h3>
      {customer.fulfilment !== 'collection' && <address>{customer.address}<br />{customer.city}<br />{customer.postcode}</address>}
      <a className="button" href="/shop/">Return to the shop <ArrowRight size={17} aria-hidden="true" /></a>
    </section>
    <aside className="order-summary">
      <h2>Order summary</h2>
      <ul className="summary-lines">
        {order.lines.map((line) => <li key={`${line.name}:${line.variant}`}>
          <span>{line.name}<small>{line.quantity} × {line.variant}</small></span><strong>{money(line.total)}</strong>
        </li>)}
      </ul>
      <dl className="summary-totals">
        <div><dt>Subtotal</dt><dd>{money(order.subtotal)}</dd></div>
        <div><dt>{method?.name}</dt><dd>{money(order.charge)}</dd></div>
        <div className="summary-total"><dt>Demo total</dt><dd>{money(order.subtotal + order.charge)}</dd></div>
      </dl>
    </aside>
  </div>;
}
