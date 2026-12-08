const pounds = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' });

export function money(pence: number): string {
  return pounds.format(pence / 100);
}
