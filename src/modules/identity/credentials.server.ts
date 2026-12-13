import { z } from 'zod';

export const passwordMinimum = 14;
export const passwordMaximum = 128;

export const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  password: z.string().min(1).max(passwordMaximum),
});

export const provisioningSchema = credentialsSchema.extend({
  password: z.string().min(passwordMinimum).max(passwordMaximum),
});
