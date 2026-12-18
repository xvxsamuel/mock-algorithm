import type { PersonaId } from "../algorithm/reflection";

export const PORTRAITS = {
  firebrand: { id: "tin-truther", name: "The Tin Truther" },
  customer: { id: "easy-target", name: "The Easy Target" },
  regular: { id: "fence-sitter", name: "The Fence Sitter" },
  moth: { id: "thrill-seeker", name: "The Thrill Seeker" },
  skimmer: { id: "goldfish", name: "The Goldfish" },
  skeptic: { id: "expert", name: "The Expert" },
  hermit: { id: "innocent", name: "The Innocent" },
} as const satisfies Record<PersonaId, { id: string; name: string }>;

export type Portrait = (typeof PORTRAITS)[PersonaId];
