import { describe, it, expect } from 'vitest';
import { PricingClient } from '../src/clients/pricing-client.js';

// PricingClient has no built-in price table: a model is priced only from a configured
// override (addPricing) or a live source (signed remote URL or litellm). Anything else is
// reported as unpriced rather than given an invented rate.
describe('PricingClient', () => {
  it('prices input tokens from a configured rate', () => {
    const client = new PricingClient();
    client.addPricing('model-a', 5, 15);
    expect(client.calculateCost(1_000_000, 'model-a')).toBe(5);
    expect(client.calculateCost(1000, 'model-a')).toBeCloseTo(0.005, 9);
  });

  it('prices output tokens at the output rate', () => {
    const client = new PricingClient();
    client.addPricing('model-a', 5, 15);
    expect(client.calculateCost(1_000_000, 'model-a', true)).toBe(15);
  });

  it('estimates input plus output cost', () => {
    const client = new PricingClient();
    client.addPricing('model-a', 5, 15);
    expect(client.estimateCost('model-a', 1_000_000, 1_000_000)).toBe(20);
  });

  it('returns pricing for a configured model', () => {
    const client = new PricingClient();
    client.addPricing('model-a', 3, 15);
    expect(client.getPricingForModel('model-a')).toEqual({ input: 3, output: 15 });
  });

  it('does not invent a price for a model it has no rate for', () => {
    const client = new PricingClient();
    expect(client.getPricingForModel('gpt-4o')).toBeNull();
    expect(client.calculateCost(1_000_000, 'gpt-4o')).toBe(0);
    expect(client.calculateCost(1_000_000, 'gpt-4o', true)).toBe(0);
    expect(client.estimateCost('gpt-4o', 1000, 1000)).toBe(0);
  });

  it('rejects a zero-price override', () => {
    const client = new PricingClient();
    client.addPricing('free-model', 0, 0);
    expect(client.getPricingForModel('free-model')).toBeNull();
  });

  it('lists configured models in sorted order', () => {
    const client = new PricingClient();
    client.addPricing('model-b', 1, 2);
    client.addPricing('model-a', 1, 2);
    expect(client.listModels()).toEqual(['model-a', 'model-b']);
  });

  it('starts with no models, and a refresh with nothing configured keeps it empty', async () => {
    const client = new PricingClient();
    expect(client.listModels()).toEqual([]);
    const saved = process.env['MASTYF_AI_PRICING_URL'];
    delete process.env['MASTYF_AI_PRICING_URL'];
    try {
      await client.refreshLivePricing();
    } finally {
      if (saved !== undefined) process.env['MASTYF_AI_PRICING_URL'] = saved;
    }
    expect(client.listModels()).toEqual([]);
  });
});
