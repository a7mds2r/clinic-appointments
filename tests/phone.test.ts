import { describe, expect, it } from 'vitest';
import { isMobile, normalizePhone, prettyPhone, whatsappNumber } from '../src/lib/phone';

describe('normalizePhone', () => {
  it('بيقبل رقم مصري عادي', () => {
    expect(normalizePhone('01012345678')).toBe('01012345678');
    expect(normalizePhone('01112345678')).toBe('01112345678');
    expect(normalizePhone('01212345678')).toBe('01212345678');
    expect(normalizePhone('01512345678')).toBe('01512345678');
  });

  it('بيشيل المسافات والشرطات', () => {
    expect(normalizePhone('010 1234 5678')).toBe('01012345678');
    expect(normalizePhone('010-1234-5678')).toBe('01012345678');
  });

  it('بيحوّل صيغة +20', () => {
    expect(normalizePhone('+201012345678')).toBe('01012345678');
    expect(normalizePhone('00201012345678')).toBe('01012345678');
    expect(normalizePhone('201012345678')).toBe('01012345678');
  });

  it('بيحوّل الأرقام العربية', () => {
    expect(normalizePhone('٠١٠١٢٣٤٥٦٧٨')).toBe('01012345678');
    expect(normalizePhone('٠١٠ ١٢٣٤ ٥٦٧٨')).toBe('01012345678');
  });

  it('بيضيف الصفر الناقص', () => {
    expect(normalizePhone('1012345678')).toBe('01012345678');
  });

  it('بيقبل أرقام أرضي', () => {
    expect(normalizePhone('0502222222')).toBe('0502222222');
    expect(normalizePhone('0223456789')).toBe('0223456789');
  });

  it('بيرفض اللي مش رقم', () => {
    expect(normalizePhone('123')).toBeNull();
    expect(normalizePhone('0101234567')).toBeNull();
    expect(normalizePhone('010123456789')).toBeNull();
    expect(normalizePhone('كلام')).toBeNull();
    expect(normalizePhone('')).toBeNull();
    expect(normalizePhone(null)).toBeNull();
    expect(normalizePhone(undefined)).toBeNull();
  });
});

describe('helpers', () => {
  it('بيعرف الموبايل من الأرضي', () => {
    expect(isMobile('01012345678')).toBe(true);
    expect(isMobile('0502222222')).toBe(false);
  });

  it('بيبني رقم واتساب دولي', () => {
    expect(whatsappNumber('01012345678')).toBe('201012345678');
  });

  it('بيزيّن الرقم للعرض', () => {
    expect(prettyPhone('01012345678')).toBe('0101 234 5678');
  });
});
