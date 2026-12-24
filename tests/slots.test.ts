import { describe, expect, it } from 'vitest';
import { isBookableSlot, mergeRanges, slotsForDay } from '../src/lib/slots';

const EVENING = [{ start_min: 1020, end_min: 1260 }]; // 17:00 - 21:00

describe('slotsForDay', () => {
  it('يقسّم الوردية لمواعيد ٢٠ دقيقة', () => {
    const slots = slotsForDay(EVENING, 20, []);
    expect(slots).toHaveLength(12);
    expect(slots[0].start_min).toBe(1020);
    expect(slots[11].start_min).toBe(1240);
    expect(slots[11].end_min).toBe(1260);
  });

  it('بيشيل المواعيد المحجوزة', () => {
    const slots = slotsForDay(EVENING, 20, [1020, 1100]);
    expect(slots.map((slot) => slot.start_min)).not.toContain(1020);
    expect(slots.map((slot) => slot.start_min)).not.toContain(1100);
    expect(slots).toHaveLength(10);
  });

  it('بيشيل اللي فات من النهاردة', () => {
    const slots = slotsForDay(EVENING, 20, [], 1100);
    expect(slots.every((slot) => slot.start_min >= 1100)).toBe(true);
    expect(slots[0].start_min).toBe(1100);
  });

  it('بيجمع ورديتين في يوم واحد', () => {
    const slots = slotsForDay(
      [
        { start_min: 540, end_min: 660 }, // 9:00 - 11:00
        { start_min: 1020, end_min: 1080 }, // 17:00 - 18:00
      ],
      20,
      [],
    );
    expect(slots.map((slot) => slot.start_min)).toEqual([540, 560, 580, 600, 620, 640, 1020, 1040, 1060]);
  });

  it('مفيش مواعيد لو الوردية أقصر من الميعاد', () => {
    expect(slotsForDay([{ start_min: 600, end_min: 610 }], 20, [])).toEqual([]);
  });

  it('بيرتّب المواعيد تصاعدي', () => {
    const slots = slotsForDay(
      [
        { start_min: 1020, end_min: 1060 },
        { start_min: 540, end_min: 580 },
      ],
      20,
      [],
    );
    expect(slots.map((slot) => slot.start_min)).toEqual([540, 560, 1020, 1040]);
  });
});

describe('isBookableSlot', () => {
  it('بيقبل ميعاد على الشبكة', () => {
    expect(isBookableSlot(1020, EVENING, 20)).toBe(true);
    expect(isBookableSlot(1240, EVENING, 20)).toBe(true);
  });

  it('بيرفض ميعاد مش على الشبكة', () => {
    expect(isBookableSlot(1030, EVENING, 20)).toBe(false);
  });

  it('بيرفض ميعاد قبل الفتح', () => {
    expect(isBookableSlot(1000, EVENING, 20)).toBe(false);
  });

  it('بيرفض ميعاد بيخلص بعد القفل', () => {
    expect(isBookableSlot(1250, EVENING, 20)).toBe(false);
  });

  it('بيرفض ميعاد مش رقم صحيح', () => {
    expect(isBookableSlot(1020.5, EVENING, 20)).toBe(false);
    expect(isBookableSlot(-20, EVENING, 20)).toBe(false);
  });

  it('بيقبل الميعاد في الوردية التانية', () => {
    const ranges = [
      { start_min: 540, end_min: 660 },
      { start_min: 1020, end_min: 1260 },
    ];
    expect(isBookableSlot(560, ranges, 20)).toBe(true);
    expect(isBookableSlot(700, ranges, 20)).toBe(false);
  });
});

describe('mergeRanges', () => {
  it('بيضم الورديات المتلاصقة', () => {
    expect(mergeRanges([
      { start_min: 1020, end_min: 1100 },
      { start_min: 1100, end_min: 1200 },
    ])).toEqual([{ start_min: 1020, end_min: 1200 }]);
  });

  it('بيسيب الورديات المنفصلة', () => {
    expect(mergeRanges([
      { start_min: 1020, end_min: 1100 },
      { start_min: 1200, end_min: 1260 },
    ])).toHaveLength(2);
  });
});
