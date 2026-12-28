/** The shape of the public feed endpoints, for tests that stand in for the API. */
export function feedPage(items: unknown[] = [], nextCursor: string | null = null) {
  return { items, next_cursor: nextCursor, categories: feedCategories(items) };
}

function feedCategories(items: unknown[]): string[] {
  return [
    ...new Set(
      items.flatMap((item) => {
        const category = (item as { category?: unknown }).category;
        return typeof category === "string" ? [category] : [];
      }),
    ),
  ];
}
