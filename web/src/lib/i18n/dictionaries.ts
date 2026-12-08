import type { Locale } from "./config";
import { bn } from "./dictionaries/bn";
import { en, type Dictionary } from "./dictionaries/en";

export type { Dictionary };

const dictionaries: Record<Locale, Dictionary> = { en, bn };

export function getDictionary(locale: Locale): Dictionary {
  return dictionaries[locale];
}
