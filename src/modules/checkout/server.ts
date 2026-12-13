import { z } from 'zod';
import { readUrlEncodedForm } from '../../infrastructure/http/form.server.ts';
import {
  foodProductKey,
  hasApprovedFoodInformation,
} from '../catalogue/server.ts';

const liveProducts = z.array(foodProductKey).min(1).max(100);

// This boundary can reject live requests during the preview. It never creates orders.
export async function rejectLiveCheckout(request: Request) {
  const form = await readUrlEncodedForm(request);
  if (!form.ok)
    return Response.json({ message: form.message }, { status: form.status });
  const parsed = liveProducts.safeParse(form.fields.getAll('productSlug'));
  if (!parsed.success)
    return Response.json(
      { message: 'Supply valid product IDs.' },
      { status: 400 },
    );
  try {
    if (!(await hasApprovedFoodInformation(parsed.data, 'purchase'))) {
      return Response.json(
        {
          message:
            'Food information must be approved for every product before live purchase.',
        },
        { status: 409 },
      );
    }
  } catch (error) {
    console.error(
      'Unable to check food information',
      error instanceof Error ? error.name : 'Unexpected error',
    );
    return Response.json(
      { message: 'Live checkout is unavailable.' },
      { status: 503 },
    );
  }
  return Response.json(
    { message: 'Live checkout is disabled.' },
    { status: 403 },
  );
}
