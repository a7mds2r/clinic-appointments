import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

process.env.PGLITE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'clinic-solo-'));
delete process.env.DATABASE_URL;

const { q } = await import('../src/lib/db');
const { getClinicShape } = await import('../src/lib/data');
const { digestMessage } = await import('../src/lib/panel');

beforeAll(async () => {
  await q(`insert into doctors (id, name, specialty, active) values
            (1, 'د. سارة', 'أسنان', true),
            (2, 'د. محمود', 'أطفال', true)`);
});

beforeEach(async () => {
  await q(`update doctors set active = true`);
});

describe('عيادة فردية', () => {
  it('دكتور واحد = عيادة فردية ومفيش خطوة اختيار', async () => {
    await q(`update doctors set active = false where id = 2`);
    const shape = await getClinicShape();
    expect(shape.solo).toBe(true);
    expect(shape.doctor?.name).toBe('د. سارة');
  });

  it('لو دكتور تاني انضم، الواجهة بترجع تسأل', async () => {
    const shape = await getClinicShape();
    expect(shape.solo).toBe(false);
    expect(shape.doctors.length).toBe(2);
  });

  it('ملخص اليوم بيكتب اسم الدكتور من غير عدد لما يكون واحد', async () => {
    const solo = digestMessage('2026-12-28', [{ name: 'د. سارة', count: 4 }], 4);
    expect(solo).toContain('د. سارة');
    expect(solo).not.toContain('(4)');
    const multi = digestMessage('2026-12-28', [{ name: 'د. سارة', count: 2 }, { name: 'د. محمود', count: 1 }], 3);
    expect(multi).toContain('د. سارة (2)');
  });
});
