export type QuoteLine = {
  slug: string;
  variantId: string;
  productName: string;
  variantName: string;
  quantity: number;
  unitPrice: number;
};

export type QuoteFulfilment = {
  methodId: 'collection' | 'local' | 'postage';
  name: string;
  feePence: number;
  outwardCode?: string;
};
