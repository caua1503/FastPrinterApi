export interface AutocompleteOption {
  value: string;
  label?: string;
  sublabel?: string;
  badge?: string;
  count?: number;
  priority?: number;
  keywords?: string;
  meta?: Record<string, string>;
}

export interface PreparedAutocompleteOption {
  option: AutocompleteOption;
  displayLabel: string;
  normalizedValue: string;
  normalizedLabel: string;
  normalizedKeywords: string;
}

export interface HighlightSegment {
  text: string;
  match: boolean;
}

export function normalizeSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

export function prepareAutocompleteOptions(
  options: AutocompleteOption[]
): PreparedAutocompleteOption[] {
  return options.map((option) => {
    const displayLabel =
      option.label && option.label.length > 0 ? option.label : option.value;
    return {
      option,
      displayLabel,
      normalizedValue: normalizeSearchText(option.value),
      normalizedLabel: normalizeSearchText(displayLabel),
      normalizedKeywords: normalizeSearchText(option.keywords ?? ""),
    };
  });
}

function comparePreparedOptions(
  a: PreparedAutocompleteOption,
  b: PreparedAutocompleteOption
): number {
  const priorityDiff = (b.option.priority ?? 0) - (a.option.priority ?? 0);
  if (priorityDiff !== 0) return priorityDiff;

  const countDiff = (b.option.count ?? 0) - (a.option.count ?? 0);
  if (countDiff !== 0) return countDiff;

  return a.normalizedLabel.localeCompare(b.normalizedLabel);
}

export function filterAutocompleteOptions(
  prepared: PreparedAutocompleteOption[],
  query: string,
  maxVisible: number
): { items: PreparedAutocompleteOption[]; hasExactMatch: boolean } {
  const limit = Math.max(0, maxVisible);
  const normalizedQuery = normalizeSearchText(query);

  if (normalizedQuery === "") {
    return {
      items: [...prepared].sort(comparePreparedOptions).slice(0, limit),
      hasExactMatch: false,
    };
  }

  let hasExactMatch = false;
  const ranked: Array<{ tier: 0 | 1 | 2; item: PreparedAutocompleteOption }> = [];

  for (const item of prepared) {
    if (
      item.normalizedValue === normalizedQuery ||
      item.normalizedLabel === normalizedQuery
    ) {
      hasExactMatch = true;
    }

    if (
      item.normalizedLabel.startsWith(normalizedQuery) ||
      item.normalizedValue.startsWith(normalizedQuery)
    ) {
      ranked.push({ tier: 0, item });
    } else if (
      item.normalizedLabel.includes(normalizedQuery) ||
      item.normalizedValue.includes(normalizedQuery)
    ) {
      ranked.push({ tier: 1, item });
    } else if (item.normalizedKeywords.includes(normalizedQuery)) {
      ranked.push({ tier: 2, item });
    }
  }

  ranked.sort((a, b) => {
    if (a.tier !== b.tier) return a.tier - b.tier;
    return comparePreparedOptions(a.item, b.item);
  });

  return {
    items: ranked.slice(0, limit).map((entry) => entry.item),
    hasExactMatch,
  };
}

export function getHighlightSegments(
  text: string,
  query: string
): HighlightSegment[] {
  const normalizedQuery = normalizeSearchText(query);
  if (normalizedQuery === "" || text.length === 0) {
    return [{ text, match: false }];
  }

  const normalizedChars: string[] = [];
  const charStartIndices: number[] = [];
  const charEndIndices: number[] = [];

  for (let i = 0; i < text.length; ) {
    const codePoint = text.codePointAt(i);
    const charLen = codePoint !== undefined && codePoint > 0xffff ? 2 : 1;
    const rawChar = text.slice(i, i + charLen);
    const stripped = rawChar
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();

    for (let k = 0; k < stripped.length; k += 1) {
      const ch = stripped[k];
      if (ch !== undefined) {
        normalizedChars.push(ch);
        charStartIndices.push(i);
        charEndIndices.push(i + charLen);
      }
    }

    i += charLen;
  }

  const normalizedText = normalizedChars.join("");
  const matchIndex = normalizedText.indexOf(normalizedQuery);
  if (matchIndex === -1) {
    return [{ text, match: false }];
  }

  const origStart = charStartIndices[matchIndex];
  let origEnd = charEndIndices[matchIndex + normalizedQuery.length - 1];
  if (origStart === undefined || origEnd === undefined) {
    return [{ text, match: false }];
  }

  while (origEnd < text.length) {
    const nextChar = text[origEnd];
    if (nextChar && /[\u0300-\u036f]/.test(nextChar)) {
      origEnd += 1;
    } else {
      break;
    }
  }

  const segments: HighlightSegment[] = [];
  if (origStart > 0) {
    segments.push({ text: text.slice(0, origStart), match: false });
  }
  segments.push({ text: text.slice(origStart, origEnd), match: true });
  if (origEnd < text.length) {
    segments.push({ text: text.slice(origEnd), match: false });
  }

  return segments;
}
