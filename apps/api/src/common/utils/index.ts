export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function backoffWithJitter(attempt: number, base = 1000): number {
  const exponential = base * Math.pow(2, attempt - 1);
  const jitter = exponential * 0.25;
  return exponential + (Math.random() * jitter * 2 - jitter);
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 75);
}

export function countWords(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

export function hashId(...parts: string[]): string {
  const crypto = require('crypto');
  return crypto.createHash('sha256').update(parts.join(':')).digest('hex').slice(0, 16);
}

export function chunkArray<T>(arr: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < arr.length; i += size) chunks.push(arr.slice(i, i + size));
  return chunks;
}
