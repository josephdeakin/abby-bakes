import { useState } from 'react';
import { useStore } from '@nanostores/react';
import { ArrowRight, Minus, Plus } from 'lucide-react';
import { money } from '../catalogue/catalogue';
import { basketLines, itemKey, maxQuantity, removeItem, subtotal, updateQuantity, type Basket } from './basket';
import { basketStore } from './store';

export default function BasketView() {
  const basket = useStore(basketStore);
  const lines = basketLines(basket);
  const [message, setMessage] = useState('');

  function save(next: Basket | undefined, success: string) {
    if (!next) return;
    try {
      basketStore.set(next);
      setMessage(success);
    } catch {
      setMessage('Your basket could not be saved. Please check your browser storage settings.');
    }
  }

  return <>
    <p className="sr-only" role="status">{message}</p>
    {!lines.length ? <div className="empty-state">
      <h2>Your basket is empty</h2>
      <a href="/shop/" className="button">Shop the bakes <ArrowRight size={17} aria-hidden="true" /></a>
    </div> : <div className="commerce-grid">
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
        <div className="summary-total"><span>Subtotal</span><strong>{money(subtotal(basket))}</strong></div>
        <p>Fulfilment charges are calculated at checkout.</p>
        {lines.every(({ variant }) => variant.availability === 'available') &&
          <a className="button" href="/checkout/">Go to checkout <ArrowRight size={17} aria-hidden="true" /></a>}
        <a className="text-link" href="/shop/">Continue shopping</a>
        {message.includes('could not') && <p className="error">{message}</p>}
      </aside>
    </div>}
  </>;
}
