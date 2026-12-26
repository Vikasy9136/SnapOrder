export interface SearchableSelectOption {
  value: string;
  label: string;
  subtitle?: string;
  keywords?: string[];
  disabled?: boolean;
}

/**
 * Default threshold from UX spec:
 * - <= 5 items: render normal clean dropdown
 * - > 5 items: automatically enable real-time search input inside selector
 */
export const DEFAULT_SEARCHABLE_THRESHOLD = 5;

export function shouldShowSelectSearch(
  optionCount: number,
  threshold: number = DEFAULT_SEARCHABLE_THRESHOLD
): boolean {
  return optionCount > threshold;
}

/**
 * Filters options instantaneously across value (ID), label, subtitle (phone/slug/city),
 * and any extra searchable keywords (e.g. owner email, SKU, batch).
 */
export function filterSelectOptions<T extends SearchableSelectOption>(
  options: T[],
  query: string
): T[] {
  const q = (query || '').trim().toLowerCase();
  if (!q) return options;
  return options.filter((opt) => {
    const parts = [opt.label, opt.value, opt.subtitle || '', ...(opt.keywords || [])];
    return parts.some((p) => String(p || '').toLowerCase().includes(q));
  });
}

/**
 * Computes the next highlighted option index for ArrowUp/ArrowDown/Home/End navigation,
 * wrapping cleanly around enabled options.
 */
export function getNextHighlightedIndex(
  currentIndex: number,
  direction: 'next' | 'prev' | 'first' | 'last',
  options: Pick<SearchableSelectOption, 'disabled'>[]
): number {
  const enabledIndices: number[] = [];
  for (let i = 0; i < options.length; i += 1) {
    if (!options[i].disabled) enabledIndices.push(i);
  }
  if (enabledIndices.length === 0) return -1;
  if (direction === 'first') return enabledIndices[0];
  if (direction === 'last') return enabledIndices[enabledIndices.length - 1];

  const pos = enabledIndices.indexOf(currentIndex);
  if (pos === -1) {
    return direction === 'next' ? enabledIndices[0] : enabledIndices[enabledIndices.length - 1];
  }
  if (direction === 'next') {
    return enabledIndices[(pos + 1) % enabledIndices.length];
  }
  return enabledIndices[(pos - 1 + enabledIndices.length) % enabledIndices.length];
}
