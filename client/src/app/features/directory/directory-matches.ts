export function directoryMatches(query: string, ...fields: readonly string[]): boolean {
  const key = (value: string) => value.trim().toLocaleLowerCase('ru-RU').replace(/ё/g, 'е');
  const words = key(query).split(/\s+/).filter(Boolean);
  const text = key(fields.join(' '));
  return words.every((word) => text.includes(word));
}
