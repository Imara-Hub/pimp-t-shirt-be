/**
 * `yarn backup`: copies the whole database to the Owner's Telegram chat as one file (run nightly by Render's cron
 * job). `yarn backup --out <folder>` saves the file there instead. A failure is reported on Telegram too.
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import mongoose from 'mongoose';
import { connectDb, disconnectDb } from '../config/db.ts';
import { env } from '../config/env.ts';
import { alert } from '../lib/alerts/alerts.ts';
import { sendTelegramFile, telegramBot } from '../lib/alerts/telegram.ts';
import { createBackup, describeCounts } from '../lib/backup/backup.ts';

/** Telegram takes files of up to 50 MB from a bot. */
const TELEGRAM_MAX_BYTES = 50 * 1024 * 1024;

const outIndex = process.argv.indexOf('--out');
const outDir = outIndex === -1 ? null : process.argv[outIndex + 1];
const bot = telegramBot();

if (outIndex !== -1 && !outDir) {
  console.error('Usage: yarn backup [--out <folder>]');
  process.exit(1);
}
if (!outDir && !bot) {
  console.error('Set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID, or use yarn backup --out <folder>.');
  process.exit(1);
}

await connectDb(env.MONGODB_URI);
try {
  const backup = await createBackup(mongoose.connection.db!);
  const summary = `${Math.ceil(backup.bytes.length / 1024)} KB · ${describeCounts(backup.counts)}`;
  if (outDir) {
    writeFileSync(join(outDir, backup.fileName), backup.bytes);
    console.info(`Saved ${join(outDir, backup.fileName)} (${summary})`);
  } else if (bot) {
    if (backup.bytes.length > TELEGRAM_MAX_BYTES) throw new Error(`The backup is ${summary}: too big for Telegram (50 MB).`);
    await sendTelegramFile(bot, backup.fileName, backup.bytes, `Pimp My T-shirt backup · ${summary}\nKeep this file: yarn restore puts it back.`);
    console.info(`Sent ${backup.fileName} to Telegram (${summary})`);
  }
} catch (error) {
  console.error(error);
  await alert('Backup failed', error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  await disconnectDb();
}
