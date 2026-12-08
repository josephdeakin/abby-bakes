import { ArrowRight } from 'lucide-react';

export default function EmptyBasket() {
  return <div className="empty-state">
    <h2>Your basket is empty</h2>
    <a href="/shop/" className="button">Shop the bakes <ArrowRight size={17} aria-hidden="true" /></a>
  </div>;
}
