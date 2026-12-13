import { useEffect, useId, useRef, useState, type SubmitEvent } from 'react';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import { Heading } from '@astryxdesign/core/Heading';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { VStack } from '@astryxdesign/core/VStack';
import type { FulfilmentMethod } from '../../../modules/fulfilment/shared';

type EditableMethod = {
  id: FulfilmentMethod['id'];
  revision: number;
  name: string;
  enabled: boolean;
  fee: string;
  minimum: string;
  postcodes: string;
};

const titles: Record<FulfilmentMethod['id'], string> = {
  collection: 'Collection',
  local: 'Local delivery',
  postage: 'Postage',
};

const moneyInput = (pence: number) => (pence / 100).toFixed(2);

export default function FulfilmentSettings({
  methods,
}: {
  methods: readonly FulfilmentMethod[];
}) {
  const [values, setValues] = useState<EditableMethod[]>(() =>
    methods.map((method) => ({
      id: method.id,
      revision: method.revision,
      name: method.name,
      enabled: method.enabled,
      fee: moneyInput(method.feePence),
      minimum: moneyInput(method.minimumSubtotalPence),
      postcodes: method.eligibleOutwardCodes.join(', '),
    })),
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const feedback = useRef<HTMLElement>(null);
  const feedbackId = useId();

  useEffect(() => {
    if (error) feedback.current?.focus();
  }, [error]);

  function update<K extends keyof Omit<EditableMethod, 'id' | 'revision'>>(
    id: EditableMethod['id'],
    key: K,
    value: EditableMethod[K],
  ) {
    setValues((current) =>
      current.map((method) =>
        method.id === id ? { ...method, [key]: value } : method,
      ),
    );
  }

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const body = new URLSearchParams();
    for (const method of values) {
      body.set(`revision.${method.id}`, String(method.revision));
      body.set(`name.${method.id}`, method.name);
      if (method.enabled) body.set(`enabled.${method.id}`, 'on');
      body.set(`fee.${method.id}`, method.fee);
      body.set(`minimum.${method.id}`, method.minimum);
      body.set(`postcodes.${method.id}`, method.postcodes);
    }
    setPending(true);
    setError('');
    try {
      const response = await fetch('/admin/fulfilment/change/', {
        method: 'POST',
        headers: { accept: 'application/json' },
        body,
      });
      const result: unknown = await response.json();
      if (
        response.ok &&
        result &&
        typeof result === 'object' &&
        'location' in result &&
        typeof result.location === 'string' &&
        result.location.startsWith('/admin/fulfilment/')
      ) {
        window.location.assign(result.location);
        return;
      }
      setError(
        result &&
          typeof result === 'object' &&
          'message' in result &&
          typeof result.message === 'string'
          ? result.message
          : 'Settings could not be saved. Refresh the page and try again.',
      );
    } catch {
      setError('Settings could not be saved. Refresh the page and try again.');
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} aria-busy={pending}>
      <VStack gap={5} hAlign="stretch">
        {error && (
          <section
            ref={feedback}
            tabIndex={-1}
            aria-label="Fulfilment settings feedback"
            aria-describedby={feedbackId}
          >
            <Banner
              status="error"
              title={
                <Text color="inherit" id={feedbackId}>
                  {error}
                </Text>
              }
            />
          </section>
        )}
        {values.map((method) => (
          <VStack as="section" key={method.id} gap={3} hAlign="stretch">
            <Heading level={2}>{titles[method.id]}</Heading>
            <fieldset className="fulfilment-settings-group">
              <legend className="sr-only">{titles[method.id]} settings</legend>
              <VStack gap={3} hAlign="stretch">
                <CheckboxInput
                  label={`Offer ${titles[method.id].toLowerCase()}`}
                  description="Preview setting only. Live ordering remains disabled."
                  htmlName={`enabled.${method.id}`}
                  value={method.enabled}
                  onChange={(value) => update(method.id, 'enabled', value)}
                  isDisabled={pending}
                />
                <TextInput
                  label="Customer-facing name"
                  htmlName={`name.${method.id}`}
                  value={method.name}
                  onChange={(value) => update(method.id, 'name', value)}
                  isRequired
                  size="lg"
                  isDisabled={pending}
                />
                <TextInput
                  label="Fee in pounds"
                  description="Enter a GBP amount, such as 3.50."
                  htmlName={`fee.${method.id}`}
                  inputMode="decimal"
                  value={method.fee}
                  onChange={(value) => update(method.id, 'fee', value)}
                  isRequired
                  size="lg"
                  isDisabled={pending}
                />
                <TextInput
                  label="Minimum basket subtotal in pounds"
                  description="The minimum applies to bake items before the fulfilment fee."
                  htmlName={`minimum.${method.id}`}
                  inputMode="decimal"
                  value={method.minimum}
                  onChange={(value) => update(method.id, 'minimum', value)}
                  isRequired
                  size="lg"
                  isDisabled={pending}
                />
                {method.id !== 'collection' && (
                  <TextInput
                    label="Eligible postcode outward codes"
                    description="Separate exact outward codes with commas. Leave blank to allow every valid UK postcode. Example: SW1A, SE1."
                    htmlName={`postcodes.${method.id}`}
                    value={method.postcodes}
                    onChange={(value) => update(method.id, 'postcodes', value)}
                    size="lg"
                    isDisabled={pending}
                  />
                )}
              </VStack>
            </fieldset>
          </VStack>
        ))}
        <VStack hAlign="start">
          <Button
            type="submit"
            label={pending ? 'Saving settings…' : 'Save fulfilment settings'}
            size="lg"
            variant="primary"
            isLoading={pending}
          />
        </VStack>
      </VStack>
    </form>
  );
}
