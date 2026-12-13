import { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { money } from '../../../lib/money';
import { basketStore } from '../../basket/store';
import {
  orderSnapshotSchema,
  type PublicOrder,
} from '../../../modules/orders/shared';

type ConfirmationState =
  | { status: 'loading' }
  | { status: 'missing' }
  | { status: 'ready'; order: PublicOrder };

export default function Confirmation() {
  const [state, setState] = useState<ConfirmationState>({ status: 'loading' });
  useEffect(() => {
    const parameters = new URLSearchParams(window.location.search);
    const sessionId = parameters.get('session_id');
    let token = sessionId ? null : parameters.get('token');
    if (sessionId && /^cs_test_[A-Za-z0-9]+$/.test(sessionId)) {
      try {
        const raw = sessionStorage.getItem('abby-bakes:checkout-attempt:v1');
        const attempt: unknown = raw && JSON.parse(raw);
        if (
          attempt &&
          typeof attempt === 'object' &&
          'confirmationToken' in attempt &&
          typeof attempt.confirmationToken === 'string' &&
          /^[A-Za-z0-9_-]{43}$/.test(attempt.confirmationToken) &&
          'stripeSessionId' in attempt &&
          attempt.stripeSessionId === sessionId
        )
          token = attempt.confirmationToken;
      } catch {
        token = null;
      }
    }
    if (!token) {
      setState({ status: 'missing' });
      return;
    }
    const controller = new AbortController();
    fetch(`/api/order/confirmation/?token=${encodeURIComponent(token)}`, {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) {
          setState({ status: 'missing' });
          return;
        }
        const value: unknown = await response.json();
        if (!value || typeof value !== 'object' || !('snapshot' in value))
          return;
        const snapshot = orderSnapshotSchema.safeParse(value.snapshot);
        if (
          !snapshot.success ||
          !('reference' in value) ||
          typeof value.reference !== 'string'
        )
          return;
        setState({
          status: 'ready',
          order: {
            reference: value.reference,
            status: 'pending',
            paymentStatus: 'unpaid',
            snapshot: snapshot.data,
          },
        });
        if (sessionId) {
          basketStore.set([]);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setState({ status: 'missing' });
      });
    return () => controller.abort();
  }, []);

  if (state.status === 'loading')
    return <p role="status">Loading your sample order…</p>;
  if (state.status === 'missing')
    return (
      <section className="empty-state">
        <h2>No sample order found</h2>
        <p>Use the private confirmation link shown after sample checkout.</p>
        <a className="button" href="/shop/">
          Return to the shop
        </a>
      </section>
    );

  const { order } = state;
  const { snapshot } = order;
  const { customer, fulfilment } = snapshot;
  const stripeReturn =
    typeof window !== 'undefined' &&
    /^cs_test_[A-Za-z0-9]+$/.test(
      new URLSearchParams(window.location.search).get('session_id') ?? '',
    );
  return (
    <section className="commerce-grid confirmation-grid">
      <section className="confirmation-details">
        <p className="reference">{order.reference}</p>
        <h2>
          {stripeReturn
            ? 'Payment awaiting verification'
            : 'Sample order saved'}
        </h2>
        <p>
          {stripeReturn
            ? 'Stripe returned you to the site. This page has not verified payment; the order remains unpaid until a verified provider event confirms it.'
            : 'This is a test order. No payment was taken, and it will not be fulfilled or emailed.'}
        </p>
        <h3>Contact details</h3>
        <address>
          {customer.name}
          <br />
          {customer.email}
          {customer.phone && (
            <>
              <br />
              {customer.phone}
            </>
          )}
        </address>
        <h3>{fulfilment.name}</h3>
        <p>
          {new Intl.DateTimeFormat('en-GB', {
            timeZone: 'Europe/London',
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          }).format(new Date(`${fulfilment.businessDate}T12:00:00Z`))}
          {`, ${fulfilment.localStart}–${fulfilment.localEnd}`}
        </p>
        {customer.fulfilment !== 'collection' && (
          <address>
            {customer.address}
            <br />
            {customer.city}
            <br />
            {customer.postcode}
          </address>
        )}
        <a className="button" href="/shop/">
          Return to the shop <ArrowRight size={17} aria-hidden="true" />
        </a>
      </section>
      <aside className="order-summary">
        <h2>Order summary</h2>
        <ul className="summary-lines">
          {snapshot.lines.map((line) => (
            <li key={`${line.slug}:${line.variantId}`}>
              <section>
                {line.productName}
                <small>
                  {line.quantity} × {line.variantName}
                </small>
              </section>
              <strong>{money(line.lineTotalPence)}</strong>
            </li>
          ))}
        </ul>
        <dl className="summary-totals checkout-summary-totals">
          <dt>Subtotal</dt>
          <dd>{money(snapshot.itemsSubtotalPence)}</dd>
          <dt>{fulfilment.name}</dt>
          <dd>{money(fulfilment.feePence)}</dd>
          <dt className="checkout-total-label">Sample total</dt>
          <dd className="summary-total">{money(snapshot.totalPence)}</dd>
        </dl>
      </aside>
    </section>
  );
}
