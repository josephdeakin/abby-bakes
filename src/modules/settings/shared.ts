export type BusinessSettings = {
  contactEmail: string | null;
  contactPhone: string | null;
  contactAddress: string | null;
  storefrontAvailable: boolean;
};

export const defaultBusinessSettings: BusinessSettings = {
  contactEmail: null,
  contactPhone: null,
  contactAddress: null,
  storefrontAvailable: true,
};
