import Link from 'next/link';
import { Icon, TopBar } from '@/components/chrome';

/** A missing page in the clinic's own language and look, with a way back. */
export default function NotFound() {
  return (
    <div className="wrap">
      <TopBar title="حجز المواعيد" />
      <div className="card center stack-4" style={{ marginTop: 20 }}>
        <div className="empty-icon"><Icon name="inbox" size={30} /></div>
        <h1 style={{ fontSize: 22, fontWeight: 700, letterSpacing: '-0.02em' }}>الصفحة مش موجودة</h1>
        <p className="note">يمكن اللينك قديم أو فيه غلطة في الكتابة. تقدر ترجع من هنا.</p>
        <Link href="/" className="btn btn-primary">رجوع للصفحة الرئيسية</Link>
        <Link href="/book" className="btn btn-ghost">احجز ميعاد</Link>
      </div>
    </div>
  );
}
