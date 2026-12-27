import { generateUUID } from './id';

async function sha256Hex(input: string): Promise<string> {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new Error('Web Crypto tidak tersedia. Buka MoneyFlow lewat HTTPS atau localhost.');
  }
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function createPinHash(pin: string): Promise<{ hash: string; salt: string }> {
  const salt = generateUUID();
  const hash = await sha256Hex(`${salt}:${pin}`);
  return { hash, salt };
}

export async function verifyPin(pin: string, expectedHash: string, salt: string): Promise<boolean> {
  if (!expectedHash || !salt) return false;
  try {
    const computed = await sha256Hex(`${salt}:${pin}`);
    return computed === expectedHash;
  } catch {
    return false;
  }
}
