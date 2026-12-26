import Link from 'next/link';
import type { Metadata } from 'next';
import WhatsAppFab from '@/components/whatsapp-fab';
import { TopBar } from '@/components/chrome';
import { getSettings } from '@/lib/data';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'سياسة الخصوصية',
  description: 'إيه البيانات اللي بيتم جمعها لما تحجز ميعاد، ومين بيشوفها، وإزاي تتشال.',
  alternates: { canonical: '/privacy' },
};

/**
 * Plain-language description of what the app actually stores and who reads it.
 * It follows the code (see db/schema.mjs, src/lib/notify.ts, src/lib/limits.ts).
 * Any change to what is collected has to be reflected here.
 */
export default async function PrivacyPage() {
  const settings = await getSettings();
  return (
    <div className="wrap">
      <TopBar back="/" title="سياسة الخصوصية" />
      <h1 style={{ fontSize: 24, fontWeight: 700, letterSpacing: '-0.02em' }}>سياسة الخصوصية</h1>
      <p className="note" style={{ margin: '6px 0 18px' }}>
        الصفحة دي بتوصف بالظبط إيه البيانات اللي بيتم تسجيلها لما تحجز ميعاد في {settings.name}، ومين بيشوفها.
      </p>

      <div className="label">البيانات اللي بتتسجل</div>
      <div className="card stack-4">
        <p className="note" style={{ margin: 0 }}>
          وقت الحجز بنسجل: الاسم، رقم الموبايل، الميعاد (الخدمة والدكتور واليوم والساعة)، وحالة الحجز.
          ولو كتبت الإيميل أو الملاحظات، بيتسجلوا كمان. الإيميل والملاحظات اختياريين.
        </p>
        <p className="note" style={{ margin: 0 }}>
          وبنحتفظ بـ «IP address» بتاع الجهاز اللي اتحجز منه، لمدة ساعة، عشان نمنع الحجز الآلي المتكرر.
        </p>
      </div>

      <div className="label">مين بيشوف البيانات</div>
      <div className="card stack-4">
        <p className="note" style={{ margin: 0 }}>
          فريق العيادة بس: على شاشة العيادة المحمية بكلمة سر، وعلى بوت تليجرام بتاع العيادة اللي بيوصل عليه
          كل حجز جديد (الاسم والرقم والخدمة والميعاد ورقم الحجز والملاحظات لو موجودة).
        </p>
        <p className="note" style={{ margin: 0 }}>
          لو كتبت إيميلك، بيتبعتلك عليه تذكير بالميعاد قبلها بيوم عن طريق خدمة إرسال إيميل (Resend أو Brevo).
          الموقع نفسه مش بيستخدم أي تحليلات أو إعلانات أو سكريبتات من مواقع تانية.
        </p>
      </div>

      <div className="label">الكوكيز والتخزين على جهازك</div>
      <div className="card stack-4">
        <p className="note" style={{ margin: 0 }}>
          المريض مش عليه أي كوكيز. اللي بيتحفظ على جهازك هو اختيارك بين الوضع الفاتح والليلي بس.
          كوكي واحد اسمه <code className="mono">clinic_session</code> بيتحفظ لفريق العيادة بس لما يدخلوا الشاشة، وبينتهي بعد ١٢ ساعة.
        </p>
      </div>

      <div className="label">الاحتفاظ والحذف</div>
      <div className="card stack-4">
        <p className="note" style={{ margin: 0 }}>
          الحجز بيفضل محفوظ في قاعدة بيانات العيادة عشان السجل، ومفيش حذف تلقائي. تقدر تلغي الميعاد بنفسك من
          اللينك اللي ظهرلك وقت الحجز، ولو عايز بياناتك تتشال خالص كلم العيادة.
        </p>
        {settings.phone ? (
          <a href={`tel:${settings.phone}`} className="btn btn-ghost">
            <span className="num">{settings.phone}</span>
          </a>
        ) : null}
      </div>

      <p className="note center" style={{ marginTop: 22 }}>
        <Link href="/" style={{ color: 'var(--brand)', fontWeight: 600 }}>رجوع للصفحة الرئيسية</Link>
      </p>
      <WhatsAppFab />
    </div>
  );
}
