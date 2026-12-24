import Link from 'next/link';
import { redirect } from 'next/navigation';
import { TopBar } from '@/components/chrome';
import { isStaff } from '@/lib/auth-server';

export const dynamic = 'force-dynamic';

type Search = { error?: string; next?: string };

export default async function ClinicLoginPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  if (await isStaff()) redirect('/clinic');

  return (
    <div className="shell">
      <TopBar back="/" title="لوحة العيادة" />
      <div className="card login-card">
        <h2 style={{ fontSize: 20, margin: '0 0 6px' }}>دخول العيادة</h2>
        <p className="muted small" style={{ marginTop: 0, marginBottom: 16 }}>
          الصفحة دي للسكرتارية والدكاتير بس.
        </p>
        {sp.error ? <div className="alert alert-error">الباسورد غلط. جرّب تاني.</div> : null}
        <form action="/api/clinic/login" method="post">
          <input type="hidden" name="next" value={sp.next ?? '/clinic'} />
          <div className="field">
            <label htmlFor="password">باسورد العيادة</label>
            <input id="password" name="password" type="password" required autoFocus autoComplete="current-password" />
          </div>
          <button type="submit" className="btn btn-primary">دخول</button>
        </form>
      </div>
      <p className="footer-note">
        <Link href="/">رجوع لصفحة الحجز</Link>
      </p>
    </div>
  );
}
