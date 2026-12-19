import mongoose from 'mongoose';
import { describe, expect, it } from 'vitest';
import { useTestDb } from '../../../test/db.ts';
import { createTestUser } from '../../../test/factories.ts';
import { createBackup, describeCounts, readBackup, restoreBackup } from '../backup.ts';

useTestDb();

const db = () => mongoose.connection.db!;

describe('backup', () => {
  it('saves every document and puts them back exactly, dates, ids and all', async () => {
    const { user } = await createTestUser('OWNER');
    await db().collection('notes').insertOne({ at: new Date('2026-12-19T10:00:00Z'), amount: 15_000 });

    const backup = await createBackup(db(), new Date('2026-12-19T21:00:00Z'));
    expect(backup.fileName).toBe('pimp-backup-2026-12-19T21-00Z.json.gz');
    expect(backup.counts).toMatchObject({ notes: 1, users: 1 });
    expect(describeCounts({ notes: 1, users: 1 })).toBe('notes 1, users 1');

    // Things go wrong after the backup…
    await db().collection('users').deleteMany({});
    await db().collection('notes').insertOne({ at: new Date(), amount: 1 });

    const counts = await restoreBackup(db(), readBackup(backup.bytes));
    expect(counts).toMatchObject({ notes: 1, users: 1 });
    const [user2] = await db().collection('users').find().toArray();
    expect(user2?._id).toEqual(user._id);
    expect(user2?.createdAt).toBeInstanceOf(Date);
    expect(await db().collection('notes').find({}, { projection: { _id: 0 } }).toArray()).toEqual([
      { at: new Date('2026-12-19T10:00:00Z'), amount: 15_000 },
    ]);
  });

  it('refuses a file that is not a backup', () => {
    expect(() => readBackup(new TextEncoder().encode('hello'))).toThrow('This is not a backup file');
  });
});
