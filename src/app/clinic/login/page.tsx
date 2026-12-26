import Link from 'next/link';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Icon, TopBar } from '@/components/chrome';
import { currentStaff } from '@/lib/auth-server';

export const metadata: Metadata = {
  title: 'دخول العيادة',
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

type Search = { error?: string; next?: string; phone?: string };

export default async function ClinicLoginPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  if (await currentStaff()) redirect('/clinic');

  return (
    <div className="wrap">
      <TopBar back="/" title="لوحة العيادة" />
      <div className="card" style={{ marginTop: 24 }}>
        <div className="tile" style={{ marginBottom: 16 }}><Icon name="lock" size={21} /></div>
        <h1 style={{ fontSize: 22, fontWeight: 700, letterSpacing: '-0.02em' }}>دخول العيادة</h1>
        <p className="note" style={{ margin: '6px 0 20px' }}>برقم تليفونك والباسورد بتاعك. كل واحد بيدخل بحسابه.</p>

        {sp.error === 'unconfigured' ? (
          <div className="alert alert-error" style={{ marginBottom: 16 }}>
            السيرفر مش مظبوط: SESSION_SECRET مش متظبط، فالدخول مقفول لحد ما يتظبط.
          </div>
        ) : sp.error === 'blocked' ? (
          <div className="alert alert-error" style={{ marginBottom: 16 }}>
            محاولات دخول كتير على الرقم ده. استنى ربع ساعة وجرّب تاني.
          </div>
        ) : sp.error ? (
          <div className="alert alert-error" style={{ marginBottom: 16 }}>الرقم أو الباسورد غلط. جرّب تاني.</div>
        ) : null}

        <form action="/api/clinic/login" method="post">
          <input type="hidden" name="next" value={sp.next ?? '/clinic'} />
          <div className="field">
            <label htmlFor="phone">رقم التليفون</label>
            <input
              className="input"
              id="phone"
              name="phone"
              type="tel"
              inputMode="tel"
              dir="ltr"
              required
              autoFocus
              autoComplete="tel"
              placeholder="01xxxxxxxxx"
              defaultValue={sp.phone ?? ''}
              style={{ textAlign: 'right' }}
            />
          </div>
          <div className="field">
            <label htmlFor="password">الباسورد</label>
            <input className="input" id="password" name="password" type="password" required autoComplete="current-password" />
          </div>
          <button type="submit" className="btn btn-primary">دخول</button>
        </form>
      </div>
      <p className="note center" style={{ marginTop: 20 }}>
        <Link href="/">رجوع لصفحة الحجز</Link>
      </p>
    </div>
  );
}
