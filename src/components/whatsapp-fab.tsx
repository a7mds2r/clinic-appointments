import { getSettings } from '@/lib/data';
import { whatsappNumber } from '@/lib/phone';

/**
 * Floating WhatsApp button for the patient side. Opens a chat with the clinic
 * using the number from the clinic settings - no API, no cost.
 */
export default async function WhatsAppFab() {
  const settings = await getSettings();
  if (!settings.phone) return null;

  const text = `السلام عليكم، عايز أستفسر عن ميعاد في ${settings.name}.`;
  const href = `https://wa.me/${whatsappNumber(settings.phone)}?text=${encodeURIComponent(text)}`;

  return (
    <a className="wa-fab" href={href} target="_blank" rel="noreferrer" aria-label="كلم العيادة على واتساب">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M20 11.7a8 8 0 01-11.9 7L4 20l1.4-4A8 8 0 1120 11.7z" />
        <path d="M9 9.5c0 3 2.5 5.5 5.5 5.5.6 0 1-.5 1-1l-1.6-.9-1 1a6 6 0 01-2.9-2.9l1-1L10 8.5c-.5 0-1 .4-1 1z" />
      </svg>
      <span>واتساب العيادة</span>
    </a>
  );
}
