export const categories = [
  { id: 'cookies', name: 'Cookies' },
  { id: 'brownies', name: 'Brownies' },
  { id: 'blondies', name: 'Blondies' },
  { id: 'boxes', name: 'Mixed boxes' },
] as const;
export type Category = (typeof categories)[number];
export type Availability = 'available' | 'sold-out';
export type ProductImage = { src: string; alt: string; width: number; height: number };
export type Variant = { id: string; name: string; price: number; availability: Availability };
export type Product = {
  slug: string;
  name: string;
  category: Category['id'];
  description: string;
  images: ProductImage[];
  variants: Variant[];
};

export function photo(name: string, alt: string): ProductImage {
  return { src: `/images/${name}.webp`, alt, width: 512, height: 512 };
}

const packs = (price: number, largePrice: number, availability: Availability = 'available'): Variant[] => [
  { id: 'four', name: 'Box of 4', price, availability },
  { id: 'six', name: 'Box of 6', price: largePrice, availability },
];

const products: Product[] = [
  {
    slug: 'chocolate-chunk-cookies', name: 'Chocolate Chunk Cookies', category: 'cookies',
    description: 'Big, golden cookies with pools of dark chocolate and a soft, chewy middle.',
    images: [photo('cookies', 'Chocolate chunk cookies stacked on baking parchment'), photo('cookies-detail', 'Two chocolate chunk cookies on peach paper')],
    variants: packs(1200, 1650),
  },
  {
    slug: 'fudge-brownies', name: 'Double Chocolate Brownies', category: 'brownies',
    description: 'Dense, dark chocolate brownies with a glossy, crackled top and a soft fudge centre.',
    images: [photo('brownies', 'Stacked fudge brownies on pink and brown parchment')],
    variants: packs(1350, 1800),
  },
  {
    slug: 'raspberry-blondies', name: 'Raspberry & White Chocolate Blondies', category: 'blondies',
    description: 'Buttery blondies with pockets of white chocolate and a little tartness from raspberries.',
    images: [photo('blondies', 'Golden raspberry blondie squares stacked on pink paper')],
    variants: packs(1350, 1800, 'sold-out'),
  },
  {
    slug: 'mixed-treat-box', name: 'The Mixed Treat Box', category: 'boxes',
    description: 'A little of everything: chocolate chunk cookies, fudge brownies and raspberry blondies.',
    images: [photo('mixed', 'An open box with cookies, brownies and blondies')],
    variants: [
      { id: 'six', name: 'Box of 6', price: 1800, availability: 'available' },
      { id: 'twelve', name: 'Box of 12', price: 3200, availability: 'available' },
    ],
  },
];

export const catalogue = {
  list: () => [...products],
  get: (slug: string) => products.find((product) => product.slug === slug),
};

export const money = (pence: number) => new Intl.NumberFormat('en-GB', {
  style: 'currency', currency: 'GBP',
}).format(pence / 100);

export function startingPrice(product: Product) {
  return Math.min(...product.variants.map(({ price }) => price));
}
