import { useEffect, useRef, useState, type SubmitEvent } from 'react';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { FileInput } from '@astryxdesign/core/FileInput';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack } from '@astryxdesign/core/HStack';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { VStack } from '@astryxdesign/core/VStack';
import AdminTheme from '../AdminTheme';
import type { ProductImage } from '../../../modules/catalogue/shared';

interface Props {
  slug: string;
  images: ProductImage[];
  published: boolean;
  maxImages: number;
}

async function responseMessage(response: Response) {
  const body: unknown = await response.json().catch(() => null);
  return body &&
    typeof body === 'object' &&
    'message' in body &&
    typeof body.message === 'string'
    ? body.message
    : 'The image change could not be saved. Refresh the page and try again.';
}

export default function ProductImageManager({
  slug,
  images,
  published,
  maxImages,
}: Props) {
  const [current, setCurrent] = useState(images);
  const [file, setFile] = useState<File | null>(null);
  const [uploadAlt, setUploadAlt] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const errorSummary = useRef<HTMLElement>(null);

  useEffect(() => {
    if (error) errorSummary.current?.focus();
  }, [error]);

  async function saveImages(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError('');
    setNotice('');
    const body = new URLSearchParams({
      operation: 'save-product-images',
      slug,
      expectedImages: JSON.stringify(images),
      images: JSON.stringify(current),
    });
    try {
      const response = await fetch('/admin/catalogue/change/', {
        method: 'POST',
        headers: { accept: 'application/json' },
        body,
      });
      if (!response.ok) {
        setError(await responseMessage(response));
        return;
      }
      const result: unknown = await response.json();
      if (
        result &&
        typeof result === 'object' &&
        'location' in result &&
        typeof result.location === 'string'
      ) {
        window.location.assign(result.location);
        return;
      }
      setError(
        'The image change could not be saved. Refresh the page and try again.',
      );
    } catch {
      setError(
        'The image change could not be saved. Refresh the page and try again.',
      );
    } finally {
      setPending(false);
    }
  }

  async function uploadImage(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (!file) {
      setError('Choose an image to upload.');
      return;
    }
    setPending(true);
    setError('');
    setNotice('');
    const body = new FormData();
    body.set('image', file);
    body.set('alt', uploadAlt);
    try {
      const response = await fetch(
        `/admin/catalogue/images/${encodeURIComponent(slug)}/`,
        {
          method: 'POST',
          headers: { accept: 'application/json' },
          body,
        },
      );
      if (!response.ok) {
        setError(await responseMessage(response));
        return;
      }
      const result: unknown = await response.json();
      if (
        result &&
        typeof result === 'object' &&
        'location' in result &&
        typeof result.location === 'string'
      ) {
        window.location.assign(`${result.location}?uploaded=1`);
        return;
      }
      setError(
        'The image could not be uploaded. Refresh the page and try again.',
      );
    } catch {
      setError(
        'The image could not be uploaded. Check your connection and try again.',
      );
    } finally {
      setPending(false);
    }
  }

  function moveImage(index: number, offset: -1 | 1) {
    const destination = index + offset;
    if (destination < 0 || destination >= current.length) return;
    setCurrent((items) => {
      const next = [...items];
      const first = next[index];
      const second = next[destination];
      if (!first || !second) return items;
      next[index] = second;
      next[destination] = first;
      return next;
    });
    setNotice(
      `Image moved to position ${destination + 1}. Save image changes to apply it.`,
    );
  }

  function removeImage(index: number) {
    setCurrent((items) => items.filter((_, itemIndex) => itemIndex !== index));
    setNotice('Image removed from this list. Save image changes to apply it.');
  }

  return (
    <AdminTheme>
      <VStack gap={4} hAlign="stretch">
        <Card padding={5}>
          <VStack gap={3} hAlign="stretch">
            <Heading level={2}>Upload a product image</Heading>
            <Text as="p">
              JPEG, PNG or WebP, up to 8 MB. Images are checked and saved as
              WebP.
            </Text>
            <form
              action={`/admin/catalogue/images/${encodeURIComponent(slug)}/`}
              method="post"
              encType="multipart/form-data"
              onSubmit={uploadImage}
              aria-label="Upload product image"
              aria-busy={pending}
            >
              <VStack gap={3} hAlign="stretch">
                <FileInput
                  label="Image file"
                  value={file}
                  onChange={(files) =>
                    setFile(files instanceof File ? files : null)
                  }
                  accept="image/jpeg,image/png,image/webp"
                  maxSize={8 * 1024 * 1024}
                  isRequired
                  mode="dropzone"
                  isDisabled={pending || current.length >= maxImages}
                  disabledMessage={`This product already has ${maxImages} images.`}
                  description="Choose one image. The server verifies its actual content before saving it."
                />
                <TextInput
                  label="Image alt text"
                  htmlName="alt"
                  value={uploadAlt}
                  onChange={setUploadAlt}
                  isRequired
                  isDisabled={pending}
                  description="Describe the bake and what is visible in the image."
                  controlClassName="admin-field"
                />
                <Button
                  type="submit"
                  label="Upload image"
                  isLoading={pending}
                  isDisabled={pending || current.length >= maxImages}
                  size="lg"
                />
              </VStack>
            </form>
          </VStack>
        </Card>

        <Card padding={5}>
          <VStack gap={3} hAlign="stretch">
            <Heading level={2}>Product gallery</Heading>
            <Text as="p">
              Images appear in this order on the product page. Edit alt text or
              remove a sample or uploaded image, then save.
            </Text>
            {published && current.length === 0 && (
              <Banner
                status="error"
                title="A published product needs at least one image."
              />
            )}
            {error && (
              <section
                ref={errorSummary}
                tabIndex={-1}
                aria-label="Image feedback"
              >
                <Banner status="error" title={error} />
              </section>
            )}
            {notice && (
              <Text as="p" aria-live="polite">
                {notice}
              </Text>
            )}
            {current.length ? (
              <form
                onSubmit={saveImages}
                aria-label="Edit product gallery"
                aria-busy={pending}
              >
                <VStack gap={3} hAlign="stretch">
                  <ol className="product-image-list">
                    {current.map((image, index) => (
                      <li className="product-image-item" key={image.src}>
                        <HStack gap={3} vAlign="center" wrap="wrap">
                          <img
                            src={image.src}
                            alt=""
                            width={image.width}
                            height={image.height}
                          />
                          <VStack
                            gap={2}
                            hAlign="stretch"
                            className="product-image-fields"
                          >
                            <Text as="p">
                              Image {index + 1}
                              {index === 0 ? ' · First image shown' : ''}
                            </Text>
                            <TextInput
                              label={`Alt text for image ${index + 1}`}
                              value={image.alt}
                              isRequired
                              description="Up to 250 characters."
                              onChange={(alt) =>
                                setCurrent((items) =>
                                  items.map((item, itemIndex) =>
                                    itemIndex === index
                                      ? { ...item, alt }
                                      : item,
                                  ),
                                )
                              }
                              controlClassName="admin-field"
                            />
                            <HStack gap={2} wrap="wrap">
                              <Button
                                type="button"
                                variant="secondary"
                                size="md"
                                label="Move up"
                                isDisabled={pending || index === 0}
                                onClick={() => moveImage(index, -1)}
                              />
                              <Button
                                type="button"
                                variant="secondary"
                                size="md"
                                label="Move down"
                                isDisabled={
                                  pending || index === current.length - 1
                                }
                                onClick={() => moveImage(index, 1)}
                              />
                              <Button
                                type="button"
                                variant="destructive"
                                size="md"
                                label={`Remove image ${index + 1}`}
                                isDisabled={
                                  pending || (published && current.length === 1)
                                }
                                onClick={() => removeImage(index)}
                              />
                            </HStack>
                          </VStack>
                        </HStack>
                      </li>
                    ))}
                  </ol>
                  <Button
                    type="submit"
                    label="Save image changes"
                    size="lg"
                    isLoading={pending}
                    isDisabled={pending}
                  />
                </VStack>
              </form>
            ) : (
              <Text as="p">
                No product images yet. Upload an image to add it to this
                gallery.
              </Text>
            )}
          </VStack>
        </Card>
      </VStack>
    </AdminTheme>
  );
}
