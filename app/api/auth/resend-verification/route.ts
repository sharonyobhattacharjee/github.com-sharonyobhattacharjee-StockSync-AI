import { NextResponse } from 'next/server';

export async function POST() {
  return NextResponse.json({
    error: 'Email verification is not required. Sign in using your email address and password.'
  }, { status: 410 });
}
