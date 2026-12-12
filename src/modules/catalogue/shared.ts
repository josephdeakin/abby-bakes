export type Availability = 'available' | 'sold-out';
export type ProductImage = {
  src: string;
  alt: string;
  width: number;
  height: number;
};
export type Variant = {
  id: string;
  name: string;
  price: number;
  availability: Availability;
};
export type Product = {
  slug: string;
  name: string;
  category: string;
  description: string;
  images: readonly [ProductImage, ...ProductImage[]];
  variants: readonly [Variant, ...Variant[]];
  featuredImage?: ProductImage;
};

export function startingPrice(product: Product) {
  return Math.min(...product.variants.map(({ price }) => price));
}
