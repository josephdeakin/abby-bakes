import {
  productionDateSchema,
  productionLineSchema,
  productionRowSchema,
} from './shared.ts';

export function buildDailyProductionWorksheet(
  dateInput: unknown,
  lineInput: unknown,
) {
  const date = productionDateSchema.safeParse(dateInput);
  if (!date.success)
    return { ok: false as const, code: 'invalid-date' as const };

  const parsedLines = productionLineSchema.array().safeParse(lineInput);
  if (!parsedLines.success)
    return { ok: false as const, code: 'invalid-lines' as const };
  const lines = parsedLines.data;

  const grouped = new Map<
    string,
    {
      slug: string;
      variantId: string;
      productName: string;
      variantName: string;
      quantity: number;
      orderReferences: Set<string>;
    }
  >();
  for (const line of lines) {
    const key = `${line.slug}:${line.variantId}`;
    const row = grouped.get(key) ?? {
      slug: line.slug,
      variantId: line.variantId,
      productName: line.productName,
      variantName: line.variantName,
      quantity: 0,
      orderReferences: new Set<string>(),
    };
    row.quantity += line.quantity;
    row.orderReferences.add(line.reference);
    grouped.set(key, row);
  }

  const rows = [...grouped.values()]
    .sort((a, b) =>
      `${a.productName}:${a.variantName}`.localeCompare(
        `${b.productName}:${b.variantName}`,
        'en-GB',
      ),
    )
    .map(({ orderReferences, ...row }) =>
      productionRowSchema.parse({
        ...row,
        unit: 'ordered unit',
        orderCount: orderReferences.size,
      }),
    );

  return {
    ok: true as const,
    businessDate: date.data,
    rows,
    totalUnits: rows.reduce((total, row) => total + row.quantity, 0),
  };
}
