import { generateKeyPairSync } from 'crypto';
import { describe, expect, it, beforeEach } from 'vitest';
import {
  signEntitlement,
  verifyEntitlement,
  canonicalizeEntitlement,
  DEFAULT_KEY_ID,
  SignedEntitlement,
} from '../lib/ed25519-signer';

const testKeys = generateKeyPairSync('ed25519');
process.env.MASTYF_ED25519_PRIVATE_KEY = testKeys.privateKey.export({ format: 'der', type: 'pkcs8' }).subarray(-32).toString('base64');
process.env.MASTYF_ED25519_PUBLIC_KEY = testKeys.publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('base64');

describe('Phase 3: Activation and Ed25519 Cryptography', () => {
  describe('2. Asymmetric Ed25519 Entitlement Signer & Verifier', () => {
    const basePayload = {
      schema: 1 as const,
      product: 'mastyf-guard-pro' as const,
      license_id: 'lic_12345',
      instance_id: 'inst_abc123',
      activation_id: 'act_xyz789',
      model_repo: 'Rudraneel93/mastyf-guard-1.5b-v2-boundary-sharpened',
      model_revision: 'd59a6aa01f9139dff106146addb04109afa69c03',
      gateway_version: '0.1.1',
      issued_at: '2026-09-06T04:30:00Z',
      expires_at: '2026-10-06T04:30:00Z',
      grace_until: '2026-10-13T04:30:00Z',
    };

    it('signs and verifies valid Ed25519 entitlement token', () => {
      const signed = signEntitlement(basePayload, DEFAULT_KEY_ID);
      expect(signed.signature).toBeTruthy();
      expect(signed.key_id).toBe(DEFAULT_KEY_ID);

      const verification = verifyEntitlement(signed);
      expect(verification.valid).toBe(true);
    });

    it('produces zero PII in the signed entitlement payload', () => {
      const signed = signEntitlement(basePayload);
      const keys = Object.keys(signed);
      expect(keys).not.toContain('customer_email');
      expect(keys).not.toContain('email');
      expect(keys).not.toContain('user_name');
      expect(keys).not.toContain('hf_username');
    });

    it('rejects tampered entitlement payload', () => {
      const signed = signEntitlement(basePayload);
      const tampered: SignedEntitlement = {
        ...signed,
        expires_at: '2030-01-01T00:00:00Z', // Tampered date!
      };

      const verification = verifyEntitlement(tampered);
      expect(verification.valid).toBe(false);
      expect(verification.reason).toContain('verification failed');
    });

    it('rejects unknown or untrusted key_id', () => {
      const signed = signEntitlement(basePayload);
      const forgedKey: SignedEntitlement = {
        ...signed,
        key_id: 'attacker-untrusted-key-2026',
      };

      const verification = verifyEntitlement(forgedKey);
      expect(verification.valid).toBe(false);
      expect(verification.reason).toContain('Unknown or untrusted key_id');
    });

    it('canonicalizeEntitlement produces deterministic JSON regardless of key insertion order', () => {
      const objA = { ...basePayload, key_id: DEFAULT_KEY_ID };
      // Reverse order of keys
      const objB: any = {};
      Object.keys(objA)
        .reverse()
        .forEach((k) => {
          objB[k] = (objA as any)[k];
        });

      expect(canonicalizeEntitlement(objA)).toBe(canonicalizeEntitlement(objB));
    });
  });

  describe('3. Entitlement Renewal Endpoint Handler', () => {
    it('rejects renewal request when licenseKey is missing', async () => {
      const { POST: renewPOST } = await import('../app/api/v1/license/renew/route');
      const res = await renewPOST(
        new Request('http://localhost/api/v1/license/renew', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        }),
      );

      expect(res.status).toBe(400);
    });
  });
});
