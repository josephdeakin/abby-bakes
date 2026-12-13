import { useEffect, useRef, useState, type SubmitEvent } from 'react';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Center } from '@astryxdesign/core/Center';
import { Heading } from '@astryxdesign/core/Heading';
import { Link } from '@astryxdesign/core/Link';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { VStack } from '@astryxdesign/core/VStack';
import AdminTheme from './AdminTheme';

interface Props {
  error?: string;
  available: boolean;
}

export default function AdminSignIn({ error, available }: Props) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState(error);
  const errorSummary = useRef<HTMLElement>(null);

  useEffect(() => {
    if (feedback && available) errorSummary.current?.focus();
  }, [feedback, available]);

  async function onSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    const { action } = event.currentTarget;
    const form = new FormData(event.currentTarget);
    const body = new URLSearchParams({
      email: String(form.get('email') ?? ''),
      password: String(form.get('password') ?? ''),
    });
    setSubmitting(true);
    setFeedback(undefined);

    try {
      const response = await fetch(action, {
        method: 'POST',
        headers: { accept: 'application/json' },
        body,
      });
      if (response.status === 204) {
        window.location.replace('/admin/');
        return;
      }

      const failure: unknown = await response.json();
      setFeedback(
        failure &&
          typeof failure === 'object' &&
          'error' in failure &&
          typeof failure.error === 'string'
          ? failure.error
          : 'Administrator sign-in is unavailable.',
      );
    } catch {
      setFeedback('Administrator sign-in is unavailable.');
    }
    setPassword('');
    setSubmitting(false);
  }

  return (
    <AdminTheme>
      <Center axis="horizontal">
        <VStack gap={4} width="100%" maxWidth="26rem" hAlign="center">
          <p className="admin-wordmark">Abby Bakes.</p>
          <Card padding={6} width="100%">
            <VStack gap={4} hAlign="stretch">
              <Heading level={1}>Administrator sign-in</Heading>
              {feedback && (
                <section
                  ref={errorSummary}
                  tabIndex={-1}
                  className="admin-error"
                  aria-label="Sign-in feedback"
                  aria-describedby="admin-sign-in-error"
                >
                  <Banner
                    status="error"
                    title={
                      <Text color="inherit" id="admin-sign-in-error">
                        {feedback}
                      </Text>
                    }
                  />
                </section>
              )}
              {available && (
                <form
                  className="admin-form"
                  action="/admin/sign-in/"
                  method="post"
                  onSubmit={onSubmit}
                  aria-busy={submitting}
                >
                  <VStack gap={3} hAlign="stretch">
                    <TextInput
                      autoComplete="username"
                      controlClassName="admin-field"
                      htmlName="email"
                      inputMode="email"
                      label="Email address"
                      onChange={setEmail}
                      size="lg"
                      type="email"
                      value={email}
                      isRequired
                    />
                    <TextInput
                      autoComplete="current-password"
                      controlClassName="admin-field"
                      htmlName="password"
                      label="Password"
                      onChange={setPassword}
                      size="lg"
                      type="password"
                      value={password}
                      isRequired
                    />
                    <Button
                      label={submitting ? 'Signing in…' : 'Sign in'}
                      isLoading={submitting}
                      variant="primary"
                      size="lg"
                      width="100%"
                      type="submit"
                    />
                  </VStack>
                </form>
              )}
            </VStack>
          </Card>
          <Link className="admin-return" hasUnderline href="/shop/">
            Back to the shop
          </Link>
        </VStack>
      </Center>
    </AdminTheme>
  );
}
