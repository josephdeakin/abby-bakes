import {
  useEffect,
  useId,
  useRef,
  useState,
  type SubmitEvent,
  type ReactNode,
} from 'react';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Selector } from '@astryxdesign/core/Selector';
import { Text } from '@astryxdesign/core/Text';
import { TextArea } from '@astryxdesign/core/TextArea';
import { TextInput } from '@astryxdesign/core/TextInput';
import { VStack } from '@astryxdesign/core/VStack';
import AdminTheme from '../AdminTheme';

export type Field = {
  name: string;
  label: string;
  value?: string;
  description?: string;
  required?: boolean;
} & (
  | { kind?: 'text' | 'decimal' | 'textarea' }
  | { kind: 'select'; options: { value: string; label: string }[] }
);

function CatalogueField({ field }: { field: Field }) {
  const [value, setValue] = useState(field.value ?? '');
  const props = {
    htmlName: field.name,
    label: field.label,
    description: field.description,
    isRequired: field.required ?? true,
    controlClassName: 'admin-field',
    size: 'lg' as const,
  };

  if (field.kind === 'select') {
    return (
      <Selector
        {...props}
        options={field.options}
        value={value}
        onChange={setValue}
      />
    );
  }
  if (field.kind === 'textarea') {
    return (
      <TextArea
        {...props}
        rows={4}
        htmlMaxLength={1500}
        value={value}
        onChange={setValue}
      />
    );
  }
  return (
    <TextInput
      {...props}
      inputMode={field.kind === 'decimal' ? 'decimal' : 'text'}
      value={value}
      onChange={setValue}
    />
  );
}

interface Props {
  operation: string;
  label: string;
  fields?: Field[];
  fixed?: Record<string, string>;
  variant?: 'primary' | 'secondary' | 'destructive';
  formLabel?: string;
  children?: ReactNode;
}

export default function CatalogueForm({
  operation,
  label,
  fields = [],
  fixed = {},
  variant = 'primary',
  formLabel,
  children,
}: Props) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const summary = useRef<HTMLElement>(null);
  const errorId = useId();

  useEffect(() => {
    if (error) summary.current?.focus();
  }, [error]);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    const body = new URLSearchParams();
    for (const [key, value] of form) {
      if (typeof value === 'string') body.append(key, value);
    }
    setPending(true);
    setError('');
    try {
      const response = await fetch(event.currentTarget.action, {
        method: 'POST',
        headers: { accept: 'application/json' },
        body,
      });
      const result: unknown = await response.json();
      if (result && typeof result === 'object') {
        if (
          response.ok &&
          'location' in result &&
          typeof result.location === 'string' &&
          result.location.startsWith('/admin/catalogue/')
        ) {
          window.location.assign(result.location);
          return;
        }
        if ('message' in result && typeof result.message === 'string') {
          setError(result.message);
          return;
        }
      }
      setError(
        'The change could not be saved. Refresh the page and try again.',
      );
    } catch {
      setError(
        'The change could not be saved. Refresh the page and try again.',
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <AdminTheme>
      <form
        action="/admin/catalogue/change/"
        method="post"
        onSubmit={submit}
        aria-label={formLabel}
        aria-busy={pending}
      >
        <VStack gap={3} hAlign="stretch">
          <input type="hidden" name="operation" value={operation} />
          {Object.entries(fixed).map(([name, value]) => (
            <input type="hidden" name={name} value={value} key={name} />
          ))}
          {error && (
            <section
              className="admin-error"
              tabIndex={-1}
              ref={summary}
              aria-label="Catalogue feedback"
              aria-describedby={errorId}
            >
              <Banner
                status="error"
                title={
                  <Text color="inherit" id={errorId}>
                    {error}
                  </Text>
                }
              />
            </section>
          )}
          {fields.map((field) => (
            <CatalogueField key={field.name} field={field} />
          ))}
          {children}
          <VStack hAlign="start">
            <Button
              type="submit"
              label={pending ? 'Saving…' : label}
              size="lg"
              isLoading={pending}
              variant={variant}
            />
          </VStack>
        </VStack>
      </form>
    </AdminTheme>
  );
}
