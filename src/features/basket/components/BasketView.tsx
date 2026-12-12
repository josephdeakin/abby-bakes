import { useState } from 'react';
import { useStore } from '@nanostores/react';
import { ArrowRight, Minus, Plus } from 'lucide-react';
import { money } from '../../../lib/money';
import { basketLines, itemKey, maxQuantity, removeItem, subtotal, updateQuantity, type Basket } from '../basket';
import { basketStore } from '../store';
import EmptyBasket from './EmptyBasket';
import type { Product } from '../../../modules/catalogue/shared';

export default function BasketView({ products }: { products: readonly Product[] }) {
  const basket = useStore(basketStore);
  const lines = basketLines(basket, products);
  const missingItems = lines.length !== basket.length;
  const [status, setStatus] = useState({ message: '', error: false });

  function save(next: Basket | undefined, success: string) {
    if (!next) return;
    try {
      basketStore.set(next);
      setStatus({ message: success, error: false });
    } catch {
      setStatus({ message: 'Your basket could not be saved. Please check your browser storage settings.', error: true });
    }
  }

  function removeMissingItems() {
    const saved = basketStore.get();
    const visible = new Set(basketLines(saved, products).map(itemKey));
    save(saved.filter((item) => visible.has(itemKey(item))), 'Unavailable items removed.');
  }

  return <>
    <p className="sr-only" role="status">{status.message}</p>
    {missingItems && <div className="demo-note">
      <p>Some saved items are no longer on the menu.</p>
      <button type="button" className="text-link" onClick={removeMissingItems}>Remove unavailable items</button>
      {status.error && !lines.length && <p className="error">{status.message}</p>}
    </div>}
    {!lines.length ? <EmptyBasket /> : <div className="commerce-grid">
      <ul className="basket-lines">
        {lines.map((line) => {
          const key = itemKey(line);
          return <li className="basket-row" key={key}>
            <a href={`/shop/${line.slug}/`} tabIndex={-1} aria-hidden="true"><img {...line.product.images[0]} alt="" /></a>
            <div>
              <h2><a href={`/shop/${line.slug}/`}>{line.product.name}</a></h2>
              <p>{line.variant.name} · {money(line.variant.price)} each</p>
              {line.variant.availability !== 'available' && <p className="error">Sold out. Remove this item to continue.</p>}
              <div className="basket-actions">
                <div className="stepper" role="group" aria-label={`Quantity for ${line.product.name}, ${line.variant.name}`}>
                  <button type="button" aria-label={`Decrease quantity of ${line.product.name}`} disabled={line.quantity <= 1}
                    onClick={() => save(updateQuantity(basketStore.get(), key, line.quantity - 1), `Quantity updated to ${line.quantity - 1}.`)}>
                    <Minus size={16} aria-hidden="true" />
                  </button>
                  <span>{line.quantity}</span>
                  <button type="button" aria-label={`Increase quantity of ${line.product.name}`} disabled={line.quantity >= maxQuantity}
                    onClick={() => save(updateQuantity(basketStore.get(), key, line.quantity + 1), `Quantity updated to ${line.quantity + 1}.`)}>
                    <Plus size={16} aria-hidden="true" />
                  </button>
                </div>
                <button type="button" className="remove" aria-label={`Remove ${line.product.name}, ${line.variant.name}`}
                  onClick={() => save(removeItem(basketStore.get(), key), `${line.product.name} removed.`)}>Remove</button>
              </div>
            </div>
            <strong>{money(line.total)}</strong>
          </li>;
        })}
      </ul>
      <aside className="order-summary">
        <h2>Basket summary</h2>
        <div className="summary-total"><span>Subtotal</span><strong>{money(subtotal(lines))}</strong></div>
        <p>Fulfilment charges are calculated at checkout.</p>
        {!missingItems && lines.every(({ variant }) => variant.availability === 'available') &&
          <a className="button" href="/checkout/">Go to checkout <ArrowRight size={17} aria-hidden="true" /></a>}
        <a className="text-link" href="/shop/">Continue shopping</a>
        {status.error && <p className="error">{status.message}</p>}
      </aside>
    </div>}
  </>;
}
