import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Icon, TopBar } from '@/components/chrome';
import { isStaff } from '@/lib/auth-server';

export const dynamic = 'force-dynamic';

type Search = { error?: string; next?: string };

export default async function ClinicLoginPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  if (await isStaff()) redirect('/clinic');

  return (
    <div className="wrap">
      <TopBar back="/" title="لوحة العيادة" />
      <div className="card" style={{ marginTop: 24 }}>
        <div className="tile" style={{ marginBottom: 16 }}><Icon name="lock" size={21} /></div>
        <h1 style={{ fontSize: 22, fontWeight: 700, letterSpacing: '-0.02em' }}>دخول العيادة</h1>
        <p className="note" style={{ margin: '6px 0 20px' }}>الصفحة دي للسكرتارية والدكاترة بس.</p>

        {sp.error ? <div className="alert alert-error" style={{ marginBottom: 16 }}>الباسورد غلط. جرّب تاني.</div> : null}

        <form action="/api/clinic/login" method="post">
          <input type="hidden" name="next" value={sp.next ?? '/clinic'} />
          <div className="field">
            <label htmlFor="password">باسورد العيادة</label>
            <input className="input" id="password" name="password" type="password" required autoFocus autoComplete="current-password" />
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
