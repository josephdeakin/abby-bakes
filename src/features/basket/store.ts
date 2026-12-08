import { persistentAtom } from '@nanostores/persistent';
import { decodeBasket, type Basket } from './basket';

export const basketStore = persistentAtom<Basket>('abby-bakes:basket:v1', [], {
  encode: JSON.stringify,
  decode: decodeBasket,
});
