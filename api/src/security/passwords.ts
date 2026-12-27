import argon2 from 'argon2';

// argon2id: slow-by-design KDF appropriate for low-entropy, human-chosen
// secrets. Contrast with security/authenticate.ts, where API keys (already
// high-entropy random strings) are hashed with fast SHA-256 instead —
// using argon2 there would just burn CPU for no security benefit.
export async function hashPassword(plain: string): Promise<string> {
  return argon2.hash(plain, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
}

export async function verifyPassword(hash: string, plain: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, plain);
  } catch {
    return false;
  }
}
