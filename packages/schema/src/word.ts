/** Strip surrounding quotation marks, preserving contractions and hyphens. */
export function wordKey(token: string): string {
  return token.toLowerCase().replace(/’/g, "'").replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '');
}
