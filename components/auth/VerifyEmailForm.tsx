'use client';

import Link from 'next/link';
import Button from '@/components/ui/Button';

export default function VerifyEmailForm() {
  return (
    <main className="min-h-screen bg-stone-50">
      <div className="mx-auto flex min-h-screen max-w-3xl items-center px-6 py-12">
        <div className="w-full rounded-3xl border border-stone-200 bg-white p-8 shadow-lg md:p-10">
          <div className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-600 text-2xl font-black text-white">S</div>
          <h1 className="mt-6 text-3xl font-black text-stone-950">Email verification is not required</h1>
          <p className="mt-3 text-sm leading-6 text-stone-600">StockSync accounts use email and password sign-in. You do not need to open a verification link or connect a Gmail account.</p>
          <div className="mt-7"><Link href="/login"><Button className="w-full">Go to sign in</Button></Link></div>
        </div>
      </div>
    </main>
  );
}
