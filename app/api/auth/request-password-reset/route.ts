import { NextResponse } from 'next/server';

export async function POST() {
  return NextResponse.json({
    error: 'Self-service password recovery is disabled. Contact your shop administrator to generate a secure password reset link.'
  }, { status: 410 });
}
