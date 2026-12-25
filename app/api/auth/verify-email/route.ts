import { NextResponse } from 'next/server';

export async function POST() {
  return NextResponse.json({
    error: 'Email verification is disabled. You can sign in directly with your email address and password.'
  }, { status: 410 });
}
