import { useState } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { Heading } from '@astryxdesign/core/Heading';
import { Text } from '@astryxdesign/core/Text';
import { TextArea } from '@astryxdesign/core/TextArea';
import { VStack } from '@astryxdesign/core/VStack';
import type { OrderStatus } from '../../../modules/orders/shared';

const nextStatuses: Record<OrderStatus, OrderStatus[]> = {
  pending: ['accepted', 'cancelled'],
  accepted: ['ready', 'cancelled'],
  ready: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
};

const labels: Record<OrderStatus, string> = {
  pending: 'Pending',
  accepted: 'Accepted',
  ready: 'Ready for collection',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

export default function OrderActions({
  orderId,
  status,
}: {
  orderId: string;
  status: OrderStatus;
}) {
  const [note, setNote] = useState('');
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const endpoint = `/admin/orders/${encodeURIComponent(orderId)}/change/`;

  async function submit(
    payload:
      | { action: 'transition'; status: OrderStatus }
      | { action: 'note'; note: string },
  ) {
    setPending(true);
    setMessage('');
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const result: { message?: string } = await response.json();
      if (!response.ok) {
        setMessage(
          result.message ?? 'The update could not be saved. Try again.',
        );
        return;
      }
      window.location.reload();
    } catch {
      setMessage(
        'The update could not be saved. Check your connection and try again.',
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <VStack
      as="section"
      gap={5}
      hAlign="stretch"
      className="admin-order-actions"
    >
      <Heading level={2}>Order actions</Heading>
      {message && (
        <section role="alert" aria-live="assertive">
          <Text as="p" color="accent">
            {message}
          </Text>
        </section>
      )}
      {nextStatuses[status].length > 0 ? (
        <VStack as="section" gap={3} hAlign="start">
          <Text as="p">Current status: {labels[status]}</Text>
          {nextStatuses[status].map((next) => (
            <Button
              key={next}
              label={
                next === 'cancelled'
                  ? 'Cancel order'
                  : `Mark ${labels[next].toLowerCase()}`
              }
              variant={next === 'cancelled' ? 'destructive' : 'primary'}
              size="lg"
              isLoading={pending}
              onClick={() => {
                if (
                  next === 'cancelled' &&
                  !window.confirm(
                    'Cancel this sample order? Its collection place will be released.',
                  )
                )
                  return;
                void submit({ action: 'transition', status: next });
              }}
            />
          ))}
        </VStack>
      ) : (
        <Text as="p">
          This order is closed. No further status changes are available.
        </Text>
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void submit({ action: 'note', note });
        }}
      >
        <VStack gap={3} hAlign="stretch">
          <TextArea
            label="Add an internal note"
            value={note}
            onChange={setNote}
            isRequired
            htmlMaxLength={1000}
            rows={4}
            description="Visible to administrators only. Do not add payment details."
          />
          <Button
            label="Save note"
            type="submit"
            size="lg"
            variant="secondary"
            isLoading={pending}
            isDisabled={!note.trim()}
          />
        </VStack>
      </form>
    </VStack>
  );
}
