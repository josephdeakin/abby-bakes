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

export const regulatedAllergens = {
  celery: 'Celery',
  'gluten-cereals': 'Cereals containing gluten',
  crustaceans: 'Crustaceans',
  eggs: 'Eggs',
  fish: 'Fish',
  lupin: 'Lupin',
  milk: 'Milk',
  molluscs: 'Molluscs',
  mustard: 'Mustard',
  peanuts: 'Peanuts',
  sesame: 'Sesame',
  soya: 'Soya',
  sulphites: 'Sulphur dioxide and sulphites',
  'tree-nuts': 'Tree nuts',
} as const;

export const allergenKinds = {
  contains: 'Contains',
  'may-contain': 'May contain',
} as const;

export const specificAllergens = {
  'gluten-cereals': 'Specific cereals',
  'tree-nuts': 'Specific tree nuts',
} as const;

export type Allergen = keyof typeof regulatedAllergens;
export type AllergenKind = keyof typeof allergenKinds;

export interface AllergenDeclaration {
  allergen: Allergen;
  kind: AllergenKind;
  details: string;
}
