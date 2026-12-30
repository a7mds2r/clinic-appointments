import crypto from 'node:crypto';

/**
 * The short reference the clinic quotes on the phone and the patient sees on
 * their receipt.
 *
 * It used to be the first six characters of the patient's private token, which
 * handed half of the key to anyone who saw a reference: a reference is printed,
 * screenshotted, read out loud and forwarded on WhatsApp. This is a hash of the
 * token instead, so a reference says nothing about the token. Same length, same
 * alphabet, same role.
 */
export function bookingRef(token: string): string {
  const digest = crypto.createHash('sha256').update(String(token ?? '')).digest('base64url');
  return digest.slice(0, 6).toUpperCase();
}
