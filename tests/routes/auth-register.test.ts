import { beforeEach, describe, expect, it, vi } from 'vitest';

const getRequestMetadata = vi.fn();
const logAuthAudit = vi.fn();
const findUnique = vi.fn();
const create = vi.fn();
const hashPassword = vi.fn();

vi.mock('@/lib/auth/audit', () => ({ getRequestMetadata, logAuthAudit }));
vi.mock('@/lib/prisma', () => ({ prisma: { user: { findUnique, create } } }));
vi.mock('@/lib/auth/password', () => ({ hashPassword }));

describe('POST /api/auth/register', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    getRequestMetadata.mockReturnValue({ ipAddress: '127.0.0.1', userAgent: 'Vitest' });
    logAuthAudit.mockResolvedValue(undefined);
    hashPassword.mockResolvedValue('hashed-password');
    create.mockResolvedValue({ id: 'user-1', email: 'new@example.com', name: 'New User' });
  });

  it('creates an account without SMTP or email verification', async () => {
    findUnique.mockResolvedValue(null);
    const { POST } = await import('@/app/api/auth/register/route');
    const response = await POST(new Request('http://localhost/api/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'New User',
        email: 'new@example.com',
        password: 'strongpass123',
        confirmPassword: 'strongpass123'
      })
    }));

    expect(response.status).toBe(201);
    expect(create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        email: 'new@example.com',
        passwordHash: 'hashed-password',
        emailVerifiedAt: expect.any(Date)
      })
    }));
    expect(logAuthAudit).toHaveBeenCalledWith(expect.objectContaining({ action: 'ACCOUNT_REGISTERED' }));
  });

  it('returns 409 when the email already exists', async () => {
    findUnique.mockResolvedValue({ id: 'existing-1' });
    const { POST } = await import('@/app/api/auth/register/route');
    const response = await POST(new Request('http://localhost/api/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Existing User',
        email: 'existing@example.com',
        password: 'strongpass123',
        confirmPassword: 'strongpass123'
      })
    }));

    expect(response.status).toBe(409);
    expect(create).not.toHaveBeenCalled();
  });
});
