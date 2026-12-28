import { z } from "@/lib/zod";

/**
 * Password of a list. It hides the list, it does not encrypt it: the library stays readable in the
 * files of the browser. Only a digest is kept, so that the password itself cannot be read there.
 */

export const passwordSchema = z.string().min(1).max(200);

export const passwordDigestSchema = z.object({
  salt: z.string().min(1).max(100),
  hash: z.string().min(1).max(100),
  iterations: z.number().int().min(1).max(10_000_000),
});
export type PasswordDigest = z.infer<typeof passwordDigestSchema>;

const ITERATIONS = 600_000;

const encode = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes));

async function hash(password: string, salt: string, iterations: number): Promise<string> {
  const text = new TextEncoder();
  // The same accent can be typed in two ways, depending on the keyboard.
  const typed = text.encode(password.normalize("NFC"));
  const key = await crypto.subtle.importKey("raw", typed, "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: text.encode(salt), iterations },
    key,
    256,
  );
  return encode(new Uint8Array(bits));
}

export async function digestPassword(password: string): Promise<PasswordDigest> {
  const salt = encode(crypto.getRandomValues(new Uint8Array(16)));
  return { salt, hash: await hash(password, salt, ITERATIONS), iterations: ITERATIONS };
}

export const isPassword = async (digest: PasswordDigest, password: string): Promise<boolean> =>
  (await hash(password, digest.salt, digest.iterations)) === digest.hash;
