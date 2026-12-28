export function normalizeSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("ro-RO");
}

export type TextPart = { text: string; match: boolean };

/** Splits `text` where words of `query` occur, ignoring diacritics and case. */
export function highlightParts(text: string, query: string): TextPart[] {
  const words = normalizeSearchText(query).split(/\s+/).filter(Boolean);
  // Folding changes lengths, so remember which character each one came from.
  let folded = "";
  const origin: number[] = [];
  let offset = 0;
  for (const char of text) {
    const plain = normalizeSearchText(char);
    folded += plain;
    for (let index = 0; index < plain.length; index += 1) origin.push(offset);
    offset += char.length;
  }
  origin.push(text.length);

  const marked = new Array<boolean>(text.length).fill(false);
  for (const word of words) {
    for (let at = folded.indexOf(word); at >= 0; at = folded.indexOf(word, at + 1)) {
      // Up to the next folded character, so a trailing combining mark is kept.
      marked.fill(true, origin[at], origin[at + word.length]);
    }
  }

  const parts: TextPart[] = [];
  let start = 0;
  for (let index = 1; index <= text.length; index += 1) {
    if (index === text.length || marked[index] !== marked[start]) {
      parts.push({ text: text.slice(start, index), match: marked[start] });
      start = index;
    }
  }
  return parts;
}
