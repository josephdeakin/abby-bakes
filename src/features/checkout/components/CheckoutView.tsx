import { useEffect, useRef, useState, type SubmitEvent } from 'react';
import { useStore } from '@nanostores/react';
import { ArrowRight } from 'lucide-react';
import { basketLines, subtotal, itemKey } from '../../basket/basket';
import { basketStore } from '../../basket/store';
import EmptyBasket from '../../basket/components/EmptyBasket';
import { money } from '../../../lib/money';
import { checkoutSchema } from '../checkout';
import type { Product } from '../../../modules/catalogue/shared';
import {
  fulfilmentRequirements,
  type FulfilmentId,
  type FulfilmentMethod,
} from '../../../modules/fulfilment/shared';

type FieldErrors = Partial<Record<string, string>>;
type AvailableSlot = {
  id: string;
  businessDate: string;
  localStart: string;
  localEnd: string;
};

function createAttempt() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return {
    idempotencyKey: crypto.randomUUID(),
    stripeSessionId: null as string | null,
    confirmationToken: btoa(binary)
      .replaceAll('+', '-')
      .replaceAll('/', '_')
      .replaceAll('=', ''),
  };
}

function readAttempt() {
  try {
    const raw = sessionStorage.getItem('abby-bakes:checkout-attempt:v1');
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (
        parsed &&
        typeof parsed === 'object' &&
        'idempotencyKey' in parsed &&
        typeof parsed.idempotencyKey === 'string' &&
        /^[0-9a-f-]{36}$/i.test(parsed.idempotencyKey) &&
        'confirmationToken' in parsed &&
        typeof parsed.confirmationToken === 'string' &&
        /^[A-Za-z0-9_-]{43}$/.test(parsed.confirmationToken) &&
        (!('stripeSessionId' in parsed) ||
          parsed.stripeSessionId === null ||
          (typeof parsed.stripeSessionId === 'string' &&
            /^cs_test_[A-Za-z0-9]+$/.test(parsed.stripeSessionId)))
      )
        return parsed as ReturnType<typeof createAttempt>;
    }
    const attempt = createAttempt();
    sessionStorage.setItem(
      'abby-bakes:checkout-attempt:v1',
      JSON.stringify(attempt),
    );
    return attempt;
  } catch {
    return createAttempt();
  }
}

export default function CheckoutView({
  products,
  methods: configuredMethods,
  paymentEnabled,
}: {
  products: readonly Product[];
  methods: readonly FulfilmentMethod[];
  paymentEnabled: boolean;
}) {
  const basket = useStore(basketStore);
  const lines = basketLines(basket, products);
  const methods = configuredMethods.filter(({ enabled }) => enabled);
  const [methodId, setMethodId] = useState<FulfilmentId>(
    methods[0]?.id ?? 'collection',
  );
  const method = methods.find(({ id }) => id === methodId);
  const [availableSlots, setAvailableSlots] = useState<AvailableSlot[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(true);
  const [slotError, setSlotError] = useState('');
  const [slotId, setSlotId] = useState('');
  const requirements = fulfilmentRequirements[methodId];
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [pendingQuote, setPendingQuote] = useState<{
    id: string;
    total: number;
    fulfilment: { methodId: FulfilmentId; name: string; feePence: number };
    lines: {
      slug: string;
      variantId: string;
      productName: string;
      variantName: string;
      quantity: number;
      unitPrice: number;
    }[];
  }>();
  const [quoteError, setQuoteError] = useState('');
  const pendingCheckout = useRef<{
    basket: typeof basket;
    details: ReturnType<typeof checkoutSchema.parse>;
    slotId: string;
  } | null>(null);
  const submission = useRef(false);
  const attempt = useRef<ReturnType<typeof createAttempt> | null>(null);

  useEffect(() => {
    let active = true;
    setSlotsLoading(true);
    setSlotError('');
    setSlotId('');
    fetch(`/api/fulfilment/slots?method=${encodeURIComponent(methodId)}`, {
      cache: 'no-store',
    })
      .then(async (response) => {
        const result: unknown = await response.json();
        if (
          !response.ok ||
          !result ||
          typeof result !== 'object' ||
          !('slots' in result) ||
          !Array.isArray(result.slots) ||
          !result.slots.every(
            (slot: unknown) =>
              slot !== null &&
              typeof slot === 'object' &&
              'id' in slot &&
              typeof slot.id === 'string' &&
              'businessDate' in slot &&
              typeof slot.businessDate === 'string' &&
              /^\d{4}-\d{2}-\d{2}$/.test(slot.businessDate) &&
              'localStart' in slot &&
              typeof slot.localStart === 'string' &&
              /^([01]\d|2[0-3]):[0-5]\d$/.test(slot.localStart) &&
              'localEnd' in slot &&
              typeof slot.localEnd === 'string' &&
              /^([01]\d|2[0-3]):[0-5]\d$/.test(slot.localEnd),
          )
        )
          throw new Error(
            'Times could not be loaded. Refresh checkout and try again.',
          );
        return result.slots as AvailableSlot[];
      })
      .then((slots) => {
        if (!active) return;
        setAvailableSlots(slots);
        setSlotId(slots[0]?.id ?? '');
      })
      .catch((error: unknown) => {
        if (!active) return;
        setAvailableSlots([]);
        setSlotError(
          error instanceof Error ? error.message : 'Times could not be loaded.',
        );
      })
      .finally(() => {
        if (active) setSlotsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [methodId]);

  async function requestQuote(body: unknown) {
    const response = await fetch('/api/basket/quote/', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    return {
      response,
      data: (await response.json()) as {
        status?: string;
        message?: string;
        invalidItems?: unknown[];
        quote?: {
          id: string;
          total: number;
          fulfilment: {
            methodId: FulfilmentId;
            name: string;
            feePence: number;
          };
          lines: {
            slug: string;
            variantId: string;
            productName: string;
            variantName: string;
            quantity: number;
            unitPrice: number;
          }[];
        };
      },
    };
  }

  async function placePersistentOrder(quote: NonNullable<typeof pendingQuote>) {
    const details = pendingCheckout.current?.details;
    const selected = pendingCheckout.current;
    if (!details || !selected) throw new Error('Checkout details are missing.');
    attempt.current ??= readAttempt();
    const response = await fetch('/api/checkout/', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        quoteId: quote.id,
        slotId: selected.slotId,
        customer: details,
        ...attempt.current,
      }),
    });
    const result: {
      code?: string;
      message?: string;
      reference?: string;
      confirmationToken?: string;
      checkoutUrl?: string;
      checkoutSessionId?: string;
    } = await response.json();
    if (!response.ok || !result.reference || !result.confirmationToken) {
      if (
        result.code === 'quote-changed' ||
        result.code === 'fulfilment-changed'
      ) {
        setQuoteError(
          `${result.message ?? 'Your quote changed.'} Request a fresh quote to continue.`,
        );
      } else if (result.code === 'slot-unavailable') {
        setSlotError(result.message ?? 'Choose another collection time.');
        const refreshed = await fetch(
          `/api/fulfilment/slots?method=${encodeURIComponent(details.fulfilment)}`,
          { cache: 'no-store' },
        );
        if (refreshed.ok) {
          const payload: unknown = await refreshed.json();
          if (
            payload &&
            typeof payload === 'object' &&
            'slots' in payload &&
            Array.isArray(payload.slots)
          ) {
            const next = payload.slots as AvailableSlot[];
            setAvailableSlots(next);
            setSlotId(next[0]?.id ?? '');
          }
        }
      } else {
        setQuoteError(
          result.message ?? 'Checkout could not be completed. Try again.',
        );
      }
      setSubmitting(false);
      submission.current = false;
      return;
    }
    if (result.checkoutUrl) {
      try {
        const paymentUrl = new URL(result.checkoutUrl);
        if (
          paymentUrl.origin !== 'https://checkout.stripe.com' ||
          !result.checkoutSessionId ||
          !/^cs_test_[A-Za-z0-9]+$/.test(result.checkoutSessionId)
        )
          throw new Error('Unexpected payment provider URL.');
        attempt.current = {
          ...attempt.current!,
          stripeSessionId: result.checkoutSessionId,
        };
        sessionStorage.setItem(
          'abby-bakes:checkout-attempt:v1',
          JSON.stringify(attempt.current),
        );
        window.location.assign(paymentUrl.toString());
        return;
      } catch {
        setQuoteError('Stripe test Checkout could not be opened. Try again.');
        setSubmitting(false);
        submission.current = false;
        return;
      }
    }
    try {
      sessionStorage.removeItem('abby-bakes:checkout-attempt:v1');
    } catch {
      // The order is already saved; the scoped confirmation token is in the redirect URL.
    }
    basketStore.set([]);
    window.location.assign(
      `/order/confirmation/?token=${encodeURIComponent(result.confirmationToken)}`,
    );
  }

  async function confirmPriceChanges() {
    if (!pendingQuote) return;
    setQuoteError('');
    setSubmitting(true);
    try {
      const { response, data } = await requestQuote({
        action: 'confirm',
        quoteId: pendingQuote.id,
      });
      if (!response.ok || !data.quote) {
        if (data.status === 'confirmation-required' && data.quote)
          setPendingQuote(data.quote);
        else
          setQuoteError(
            data.status === 'invalid'
              ? 'An item is no longer available. Review your basket.'
              : (data.message ?? 'The quote could not be confirmed.'),
          );
        setSubmitting(false);
        submission.current = false;
        return;
      }
      await placePersistentOrder(data.quote);
    } catch {
      setQuoteError('Basket pricing is unavailable. Please try again.');
      setSubmitting(false);
      submission.current = false;
    }
  }

  function editCheckoutDetails() {
    setPendingQuote(undefined);
    pendingCheckout.current = null;
    setQuoteError('');
    submission.current = false;
    attempt.current = createAttempt();
    try {
      sessionStorage.setItem(
        'abby-bakes:checkout-attempt:v1',
        JSON.stringify(attempt.current),
      );
    } catch {
      // An in-memory key still protects retries for this page view.
    }
  }

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submission.current) return;
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    const result = checkoutSchema.safeParse(data);
    setSubmitError('');
    if (!result.success) {
      const next: FieldErrors = {};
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
    const selectedSlotId = typeof data.slotId === 'string' ? data.slotId : '';
    if (
      !selectedSlotId ||
      !availableSlots.some(({ id }) => id === selectedSlotId)
    ) {
      setSlotError('Choose an available collection time.');
      return;
    }
    setErrors({});
    submission.current = true;
    setSubmitting(true);
    try {
      const currentBasket = basketStore.get();
      const pricedLines = basketLines(currentBasket, products);
      if (!method) {
        setQuoteError('No fulfilment methods are currently available.');
        setSubmitting(false);
        submission.current = false;
        return;
      }
      const postcode =
        'postcode' in result.data ? result.data.postcode : undefined;
      pendingCheckout.current = {
        basket: currentBasket,
        details: result.data,
        slotId: selectedSlotId,
      };
      const { response, data } = await requestQuote({
        action: 'quote',
        lines: pricedLines.map(({ slug, variant, quantity }) => ({
          slug,
          variantId: variant.id,
          quantity,
          price: variant.price,
        })),
        fulfilment: {
          methodId,
          ...(postcode && { postcode }),
          expectedFeePence: method.feePence,
        },
      });
      if (!response.ok || !data.quote) {
        if (data.status === 'confirmation-required' && data.quote) {
          pendingCheckout.current = {
            basket: currentBasket,
            details: result.data,
            slotId: selectedSlotId,
          };
          setPendingQuote(data.quote);
          setSubmitting(false);
          return;
        }
        setQuoteError(
          data.message ??
            (data.status === 'invalid'
              ? 'One or more basket items are no longer available. Review your basket.'
              : 'Basket pricing is unavailable.'),
        );
        setSubmitting(false);
        submission.current = false;
        return;
      }
      await placePersistentOrder(data.quote);
    } catch {
      setSubmitError(
        'The sample order could not be saved. Review your basket and try again.',
      );
      setSubmitting(false);
      submission.current = false;
    }
  }

  function field(
    name: string,
    label: string,
    autoComplete: string,
    type = 'text',
    required = true,
  ) {
    const error = errors[name];
    return (
      <section className="checkout-field">
        <label htmlFor={name}>{label}</label>
        <input
          id={name}
          name={name}
          type={type}
          autoComplete={autoComplete}
          required={required}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${name}-error` : undefined}
          maxLength={name === 'email' ? 254 : name === 'phone' ? 24 : 160}
        />
        {error && (
          <p id={`${name}-error`} className="error">
            {error}
          </p>
        )}
      </section>
    );
  }

  if (!basket.length && !submitting) return <EmptyBasket />;

  const unavailable =
    lines.length !== basket.length ||
    lines.some(({ variant }) => variant.availability !== 'available');
  const itemsSubtotal = subtotal(lines);

  return (
    <form className="commerce-grid checkout-grid" onSubmit={submit} noValidate>
      <section className="checkout-fields">
        <fieldset disabled={Boolean(pendingQuote)}>
          <legend>Contact details</legend>
          {field('name', 'Full name', 'name')}
          {field('email', 'Email address', 'email', 'email')}
          {field(
            'phone',
            requirements.phoneRequired
              ? 'Telephone number'
              : 'Telephone number (optional)',
            'tel',
            'tel',
            requirements.phoneRequired,
          )}
        </fieldset>

        <fieldset disabled={Boolean(pendingQuote)}>
          <legend>Fulfilment</legend>
          {methods.map((option) => (
            <label className="radio-line" key={option.id}>
              <input
                type="radio"
                name="fulfilment"
                value={option.id}
                checked={option.id === methodId}
                onChange={() => {
                  setMethodId(option.id);
                  setErrors(({ name, email }) => ({
                    ...(name && { name }),
                    ...(email && { email }),
                  }));
                }}
              />
              <section>
                <strong>{option.name}</strong>
                {option.minimumSubtotalPence > 0 && (
                  <small>
                    Minimum basket {money(option.minimumSubtotalPence)}
                  </small>
                )}
                {option.id !== 'collection' &&
                  option.eligibleOutwardCodes.length > 0 && (
                    <small>
                      Available for {option.eligibleOutwardCodes.join(', ')}
                    </small>
                  )}
              </section>
              <strong>
                {option.feePence ? money(option.feePence) : 'Free'}
              </strong>
            </label>
          ))}
          {!methods.length && (
            <p className="error">
              No fulfilment methods are currently available.
            </p>
          )}
        </fieldset>

        <fieldset disabled={Boolean(pendingQuote) || slotsLoading}>
          <legend>Fulfilment time</legend>
          <label className="checkout-field" htmlFor="slotId">
            Choose a sample fulfilment time
            <select
              id="slotId"
              name="slotId"
              required
              value={slotId}
              onChange={(event) => setSlotId(event.currentTarget.value)}
              disabled={
                Boolean(pendingQuote) || slotsLoading || !availableSlots.length
              }
            >
              <option value="">
                {slotsLoading ? 'Loading times…' : 'Choose a time'}
              </option>
              {availableSlots.map((slot) => (
                <option value={slot.id} key={slot.id}>
                  {new Intl.DateTimeFormat('en-GB', {
                    timeZone: 'Europe/London',
                    weekday: 'long',
                    day: 'numeric',
                    month: 'long',
                  }).format(new Date(`${slot.businessDate}T12:00:00Z`))}
                  {`, ${slot.localStart}–${slot.localEnd} (sample)`}
                </option>
              ))}
            </select>
          </label>
          {!slotsLoading && !availableSlots.length && (
            <p className="error">
              No sample collection times are currently available.
            </p>
          )}
          {slotError && (
            <p className="error" role="alert">
              {slotError}
            </p>
          )}
        </fieldset>

        {requirements.addressRequired && (
          <fieldset disabled={Boolean(pendingQuote)}>
            <legend>Delivery address</legend>
            {field('address', 'Street address', 'street-address')}
            {field('city', 'Town or city', 'address-level2')}
            {field('postcode', 'UK postcode', 'postal-code')}
          </fieldset>
        )}
      </section>

      <aside className="order-summary">
        <h2>Order summary</h2>
        <ul className="summary-lines">
          {lines.map((line) => (
            <li key={itemKey(line)}>
              <section>
                {line.product.name}
                <small>
                  {line.quantity} × {line.variant.name}
                </small>
              </section>
              <strong>{money(line.total)}</strong>
            </li>
          ))}
        </ul>
        <dl className="summary-totals checkout-summary-totals">
          <dt>Subtotal</dt>
          <dd>{money(itemsSubtotal)}</dd>
          <dt>{method?.name ?? 'Fulfilment'}</dt>
          <dd>{money(method?.feePence ?? 0)}</dd>
          <dt className="checkout-total-label">Total</dt>
          <dd className="summary-total">
            {money(itemsSubtotal + (method?.feePence ?? 0))}
          </dd>
        </dl>
        {unavailable && (
          <p className="error">
            One or more items are no longer available.{' '}
            <a href="/basket/">Review your basket</a>.
          </p>
        )}
        {pendingQuote && (
          <section className="demo-note" aria-labelledby="price-review-heading">
            <h3 id="price-review-heading">Review updated prices</h3>
            <ul className="summary-lines">
              {pendingQuote.lines.map((line) => (
                <li key={`${line.slug}:${line.variantId}`}>
                  <section>
                    {line.productName}
                    <small>
                      {line.quantity} × {line.variantName}
                    </small>
                  </section>
                  <strong>{money(line.unitPrice)}</strong>
                </li>
              ))}
            </ul>
            <p>
              Basket prices or fulfilment fees changed. Confirm the updated
              {` ${pendingQuote.fulfilment.name} `}quote to continue.
            </p>
            <p>
              Updated total: <strong>{money(pendingQuote.total)}</strong>
            </p>
            <p>
              {pendingQuote.fulfilment.name}:{' '}
              {money(pendingQuote.fulfilment.feePence)}
            </p>
            <button
              type="button"
              className="text-link"
              onClick={editCheckoutDetails}
              disabled={submitting}
            >
              Edit checkout details
            </button>
            <button
              type="button"
              className="button"
              onClick={confirmPriceChanges}
              disabled={submitting}
            >
              {submitting ? 'Checking prices…' : 'Confirm updated prices'}
            </button>
          </section>
        )}
        {quoteError && (
          <p className="error" role="alert">
            {quoteError}
          </p>
        )}
        {Object.keys(errors).length > 0 && (
          <p className="error" role="alert">
            Check the highlighted fields and try again.
          </p>
        )}
        {submitError && (
          <p className="error" role="alert">
            {submitError}
          </p>
        )}
        {!pendingQuote && (
          <button
            type="submit"
            className="button"
            disabled={
              submitting ||
              unavailable ||
              slotsLoading ||
              !slotId ||
              !method ||
              itemsSubtotal < (method?.minimumSubtotalPence ?? 0)
            }
            aria-busy={submitting}
          >
            {submitting
              ? paymentEnabled
                ? 'Opening Stripe test Checkout…'
                : 'Saving sample order…'
              : paymentEnabled
                ? 'Continue to Stripe test Checkout'
                : 'Place sample order'}{' '}
            <ArrowRight size={17} aria-hidden="true" />
          </button>
        )}
      </aside>
    </form>
  );
}
