# النشر على لينك عام (مجاني)

المشروع محتاج مكان يشغّل Next.js، وقاعدة Postgres. الاتنين ليهم خطة مجانية. النسخة الإنجليزية الكاملة في `README.md`.

## ١. قاعدة البيانات — Supabase

1. حساب على [supabase.com](https://supabase.com) → New project (منطقة Frankfurt أو Ireland).
2. Project Settings → Database → Connection string → **URI**، وبدّل `[YOUR-PASSWORD]` بباسورد الداتابيز.
3. اللينك ده هو `DATABASE_URL`. خليه في مكان آمن، مش في الريبو.

## ٢. الموقع — Vercel

الطريقة اللي بنستخدمها: من غير GitHub، بأمر واحد من المجلد.

```bash
npx vercel --prod
```

وقبل أول نشر، ضيف المتغيرات (مرة واحدة لكل مشروع):

```bash
npx vercel env add DATABASE_URL production
npx vercel env add SESSION_SECRET production
npx vercel env add CRON_SECRET production
npx vercel env add PUBLIC_BASE_URL production      # https://<project>.vercel.app
npx vercel env add TELEGRAM_BOT_TOKEN production
npx vercel env add TELEGRAM_CHAT_ID production
npx vercel env add TELEGRAM_WEBHOOK_SECRET production
```

القيم الاختيارية: `CLINIC_TZ` (افتراضي `Africa/Cairo`)، `MAIL_PROVIDER` و`MAIL_FROM` و`RESEND_API_KEY`/`BREVO_API_KEY`.

مهم: إعدادات المشروع في Vercel لازم تكون Framework = **Next.js**، وإلا كل الصفحات ترجع 404.

## ٣. تحميل بيانات العيادة

بعد أول نشر، شغّل السكربت مرة واحدة على قاعدة الإنتاج:

```bash
DATABASE_URL='postgresql://…' npm run seed
```

ده بيحمّل `clinic.config.json`: اسم العيادة، الخدمات، الدكتور ومواعيده، وفريق العمل (٥ أفراد كحد أقصى). أي حد تشيله من الملف بيتقفل أول seed.

## ٤. ربط بوت تليجرام

```bash
curl "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/setWebhook" \
  -d "url=$PUBLIC_BASE_URL/api/telegram/webhook" \
  -d "secret_token=$TELEGRAM_WEBHOOK_SECRET"
```

وبعدها ابعت `/start` للبوت من موبايلك مرة واحدة. رقمك لازم يكون في قائمة `staff` لو هتستخدم البوت من جهاز تاني.

## ٥. المهام اليومية

متعرّفة في `vercel.json` وبتشتغل لوحدها بعد النشر:

- `06:00 UTC` → ملخص الصبح لكل دكتور + جدول العيادة في تليجرام.
- `18:00 UTC` → تذكير مرضى بكرة + ملخص اليوم.

خطة Hobby بتسمح بمهمتين بس في اليوم، عشان كده التذكير والملخص في endpoint واحد.

## ٦. التحديث

```bash
npx vercel --prod
```

لو غيّرت `clinic.config.json`، شغّل `npm run seed` تاني بنفس `DATABASE_URL`.
