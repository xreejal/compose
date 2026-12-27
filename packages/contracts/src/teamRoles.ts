import * as Schema from "effect/Schema";

export const TEAM_ROLE_LABELS = {
  chief: "Chief of Staff",
  productManager: "Product Manager",
  product: "Product specialists",
  sweManager: "SWE Manager",
  engineering: "Engineering & testing",
} as const;

export const TeamDelegateRole = Schema.Literals([
  "productManager",
  "sweManager",
  "product",
  "engineering",
]);
export type TeamDelegateRole = typeof TeamDelegateRole.Type;
