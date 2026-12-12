import { useEffect, useState, type SubmitEvent } from 'react';
import { ShoppingBag } from 'lucide-react';
import type { Product } from '../../../modules/catalogue/shared';
import { money } from '../../../lib/money';
import { addItem, maxQuantity } from '../basket';
import { basketStore } from '../store';

export default function BuyForm({ product }: { product: Product }) {
  const [variant, setVariant] = useState(
    () => product.variants.find((item) => item.availability === 'available') ?? product.variants[0],
  );
  const [quantity, setQuantity] = useState('1');
  const [feedback, setFeedback] = useState('');
  const [added, setAdded] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const available = variant.availability === 'available';

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const boxCount = Number(quantity);
      const next = addItem(basketStore.get(), { slug: product.slug, variantId: variant.id, quantity: boxCount }, [product]);
      if (!next) {
        setAdded(false);
        setFeedback(`Choose up to ${maxQuantity} boxes of this size in total.`);
        return;
      }
      basketStore.set(next);
      setAdded(true);
      setFeedback(`${quantity} ${boxCount === 1 ? 'box' : 'boxes'} added to your basket.`);
    } catch {
      setAdded(false);
      setFeedback('Your basket could not be saved. Please check your browser storage settings.');
    }
  }

  return <form className="buy-form" onSubmit={submit}>
    <div className="buy-price"><strong>{money(variant.price)}</strong><span>{available ? 'Available' : 'Sold out'}</span></div>
    <div className="buy-fields">
      <label>Box size
        <select value={variant.id} disabled={!ready} onChange={(event) => {
          const selected = product.variants.find(({ id }) => id === event.currentTarget.value);
          if (selected) setVariant(selected);
          setFeedback('');
        }}>
          {product.variants.map((item) => <option value={item.id} key={item.id}>
            {item.name}{item.availability === 'sold-out' ? ' (sold out)' : ''}
          </option>)}
        </select>
      </label>
      <label>Quantity
        <input type="number" min="1" max={maxQuantity} required value={quantity}
          disabled={!ready || !available} onChange={(event) => setQuantity(event.target.value)} />
      </label>
    </div>
    <button className="button" type="submit" disabled={!ready || !available} aria-busy={!ready && available}>
      {available ? 'Add to basket' : 'Sold out'} <ShoppingBag size={17} aria-hidden="true" />
    </button>
    <p role="status" className="buy-feedback">{feedback}{feedback && added && <> <a href="/basket/">View basket</a></>}</p>
  </form>;
}
