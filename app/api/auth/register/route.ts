import { NextResponse } from 'next/server';
import { getRequestMetadata, logAuthAudit } from '@/lib/auth/audit';
import { prisma } from '@/lib/prisma';
import { hashPassword } from '@/lib/auth/password';
import { registerSchema } from '@/lib/auth/validation';

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const parsed = registerSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid registration data.' },
        { status: 400 }
      );
    }

    const existing = await prisma.user.findUnique({
      where: { email: parsed.data.email },
      select: { id: true }
    });

    if (existing) {
      return NextResponse.json({ error: 'An account with this email already exists.' }, { status: 409 });
    }

    const requestMetadata = getRequestMetadata(request);
    const passwordHash = await hashPassword(parsed.data.password);

    const user = await prisma.user.create({
      data: {
        name: parsed.data.name,
        email: parsed.data.email,
        passwordHash,
        // Email verification is intentionally disabled. The email field is the login identifier.
        emailVerifiedAt: new Date()
      },
      select: { id: true, email: true, name: true }
    });

    await logAuthAudit({
      action: 'ACCOUNT_REGISTERED',
      userId: user.id,
      email: user.email,
      ...requestMetadata,
      metadata: { emailVerificationRequired: false }
    }).catch(() => null);

    return NextResponse.json({
      ok: true,
      user,
      message: 'Account created successfully. You can now sign in with your email and password.'
    }, { status: 201 });
  } catch (error) {
    console.error('Account registration failed.', error);
    return NextResponse.json({ error: 'Unable to create account.' }, { status: 500 });
  }
}
