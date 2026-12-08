import { useStore } from '@nanostores/react';
import { ShoppingBag } from 'lucide-react';
import { basketStore } from '../features/basket/store';

export default function BasketLink() {
  const basket = useStore(basketStore);
  const count = basket.reduce((sum, item) => sum + item.quantity, 0);
  return <a className="basket-link" href="/basket/" aria-label={`Basket, ${count} ${count === 1 ? 'item' : 'items'}`}>
    <ShoppingBag size={19} aria-hidden="true" /> <span className="basket-word">Basket</span> <span className="basket-count">{count}</span>
  </a>;
}
