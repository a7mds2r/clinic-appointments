# النشر على لينك عام (مجاني)

المشروع محتاج حاجتين: مكان يشغّل Next.js، وقاعدة Postgres. الاتنين ليهم خطة مجانية.

## ١. قاعدة البيانات — Supabase

1. اعمل حساب على [supabase.com](https://supabase.com) (مجاني).
2. New project → اختار اسم، ومنطقة قريبة (Frankfurt أو Ireland).
3. من Project Settings → Database → Connection string → **URI**، انسخ اللينك وبدّل `[YOUR-PASSWORD]` بباسورد الداتابيز اللي اخترته.

## ٢. الموقع — Vercel

1. اعمل حساب على [vercel.com](https://vercel.com) بـ GitHub (مجاني).
2. Add New → Project → اختار ريبو `clinic-appointments` → Import.
3. قبل ما تدوس Deploy، افتح **Environment Variables** وضيف:

| الاسم | القيمة |
| --- | --- |
| `DATABASE_URL` | لينك Postgres من Supabase |
| `STAFF_PASSWORD` | باسورد العيادة |
| `SESSION_SECRET` | أي نص عشوائي طويل |

4. Deploy. أول ما يخلص هيطلعلك لينك زي `https://clinic-appointments.vercel.app`.

## ٣. تحميل بيانات العيادة مرة واحدة

من جهازك، في فولدر المشروع:

```powershell
$env:DATABASE_URL="لينك Postgres"
npm run seed
```

الجداول بتتعمل لوحدها أول ما الموقع يشتغل، فمش محتاج migrations.

## ٤. تثبيت التطبيق على أندرويد

افتح اللينك في Chrome → من القائمة (⋮) → **Add to Home screen / إضافة إلى الشاشة الرئيسية**. هيظهر بأيقونة واسم، ويفتح full screen من غير شريط المتصفح.

لو عايز APK حقيقي (ملف تثبيت) بدل ده: بعد ما اللينك يشتغل، بنلف نفس الموقع بـ [PWABuilder](https://www.pwabuilder.com) — مجاني ومش محتاج كود جديد.
