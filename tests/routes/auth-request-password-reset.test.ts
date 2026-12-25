import { describe, expect, it } from 'vitest';

describe('POST /api/auth/request-password-reset', () => {
  it('disables self-service password recovery and directs users to an administrator', async () => {
    const { POST } = await import('@/app/api/auth/request-password-reset/route');
    const response = await POST();

    expect(response.status).toBe(410);
    expect(await response.json()).toEqual({
      error: 'Self-service password recovery is disabled. Contact your shop administrator to generate a secure password reset link.'
    });
  });
});
