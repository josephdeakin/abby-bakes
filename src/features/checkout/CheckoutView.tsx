import { useRef, useState, type SubmitEvent } from 'react';
import { useStore } from '@nanostores/react';
import { ArrowRight } from 'lucide-react';
import { basketLines, subtotal, itemKey } from '../basket/basket';
import { basketStore } from '../basket/store';
import { money } from '../catalogue/catalogue';
import { submitDemoOrder } from '../orders/orders';
import { checkoutSchema, fulfilmentOptions, type FulfilmentOption } from './checkout';

export default function CheckoutView() {
  const basket = useStore(basketStore);
  const lines = basketLines(basket);
  const [method, setMethod] = useState<FulfilmentOption>(fulfilmentOptions[0]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const submission = useRef(false);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submission.current) return;
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    const result = checkoutSchema.safeParse(data);
    setSubmitError('');
    if (!result.success) {
      const next: Record<string, string> = {};
      for (const issue of result.error.issues) {
        const field = String(issue.path[0]);
        next[field] ??= issue.message;
      }
      setErrors(next);
      const first = Object.keys(next)[0];
      if (first) {
        const control = form.elements.namedItem(first);
        if (control instanceof HTMLElement) control.focus();
      }
      return;
    }
    setErrors({});
    submission.current = true;
    setSubmitting(true);
    await new Promise((resolve) => setTimeout(resolve, 220));
    try {
      submitDemoOrder(basketStore.get(), result.data);
      basketStore.set([]);
      window.location.assign('/order/confirmation/');
    } catch {
      setSubmitError('The demo order could not be saved. Review your basket and browser storage settings, then try again.');
      setSubmitting(false);
      submission.current = false;
    }
  }

  function field(name: string, label: string, autoComplete: string, type = 'text', required = true) {
    return <div className="checkout-field">
      <label htmlFor={name}>{label}</label>
      <input id={name} name={name} type={type} autoComplete={autoComplete} required={required}
        aria-invalid={Boolean(errors[name])} aria-describedby={errors[name] ? `${name}-error` : undefined}
        maxLength={name === 'email' ? 254 : name === 'phone' ? 24 : 160} />
      {errors[name] && <p id={`${name}-error`} className="error">{errors[name]}</p>}
    </div>;
  }

  if (!lines.length && !submitting) return <div className="empty-state">
    <h2>Your basket is empty</h2>
    <a href="/shop/" className="button">Shop the bakes <ArrowRight size={17} aria-hidden="true" /></a>
  </div>;

  const unavailable = lines.some(({ variant }) => variant.availability !== 'available');

  return <form className="commerce-grid checkout-grid" onSubmit={submit} noValidate>
    <div className="checkout-fields">
      <fieldset>
        <legend>Contact details</legend>
        {field('name', 'Full name', 'name')}
        {field('email', 'Email address', 'email', 'email')}
        {field('phone', method.phoneRequired ? 'Telephone number' : 'Telephone number (optional)', 'tel', 'tel', method.phoneRequired)}
      </fieldset>

      <fieldset>
        <legend>Fulfilment</legend>
        {fulfilmentOptions.map((option) => <label className="radio-line" key={option.id}>
          <input type="radio" name="fulfilment" value={option.id} checked={option.id === method.id}
            onChange={() => {
              setMethod(option);
              setErrors(({ name, email }) => Object.fromEntries(Object.entries({ name, email })
                .filter((entry): entry is [string, string] => Boolean(entry[1]))));
            }} />
          <span>{option.name}</span><strong>{option.charge ? money(option.charge) : 'Free'}</strong>
        </label>)}
      </fieldset>

      {method.addressRequired && <fieldset>
        <legend>Delivery address</legend>
        {field('address', 'Street address', 'street-address')}
        {field('city', 'Town or city', 'address-level2')}
        {field('postcode', 'UK postcode', 'postal-code')}
      </fieldset>}
    </div>

    <aside className="order-summary">
      <h2>Order summary</h2>
      <ul className="summary-lines">
        {lines.map((line) => <li key={itemKey(line)}>
          <span>{line.product.name}<small>{line.quantity} × {line.variant.name}</small></span><strong>{money(line.total)}</strong>
        </li>)}
      </ul>
      <dl className="summary-totals">
        <div><dt>Subtotal</dt><dd>{money(subtotal(basket))}</dd></div>
        <div><dt>{method.name}</dt><dd>{money(method.charge)}</dd></div>
        <div className="summary-total"><dt>Total</dt><dd>{money(subtotal(basket) + method.charge)}</dd></div>
      </dl>
      {unavailable && <p className="error">One or more items have sold out. <a href="/basket/">Review your basket</a>.</p>}
      {Object.keys(errors).length > 0 && <p className="error" role="alert">Check the highlighted fields and try again.</p>}
      {submitError && <p className="error" role="alert">{submitError}</p>}
      <button type="submit" className="button" disabled={submitting || unavailable} aria-busy={submitting}>
        {submitting ? 'Saving demo order…' : 'Place demo order'} <ArrowRight size={17} aria-hidden="true" />
      </button>
    </aside>
  </form>;
}
