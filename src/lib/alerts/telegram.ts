import { env } from '../../config/env.ts';

/** Telegram's limit for one message is 4096 characters. */
const MAX_TEXT = 4000;
const TIMEOUT_MS = 15_000;

interface TelegramBot {
  token: string;
  chatId: string;
}

/** The bot and the chat it writes to, or null when alerts are not set up. */
export function telegramBot(): TelegramBot | null {
  return env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID ? { token: env.TELEGRAM_BOT_TOKEN, chatId: env.TELEGRAM_CHAT_ID } : null;
}

async function call(bot: TelegramBot, method: string, body: FormData): Promise<void> {
  body.set('chat_id', bot.chatId);
  const response = await fetch(`https://api.telegram.org/bot${bot.token}/${method}`, {
    method: 'POST',
    body,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) {
    // The reply never has the token in it; the URL does, so it is not logged.
    throw new Error(`Telegram ${method} failed: ${response.status} ${(await response.text()).slice(0, 300)}`);
  }
}

/** Sends a plain-text message to the shop's chat. */
export async function sendTelegramMessage(bot: TelegramBot, text: string): Promise<void> {
  const body = new FormData();
  body.set('text', text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}…` : text);
  await call(bot, 'sendMessage', body);
}

/** Sends a file (up to Telegram's 50 MB for bots) to the shop's chat. */
export async function sendTelegramFile(bot: TelegramBot, fileName: string, bytes: Uint8Array<ArrayBuffer>, caption: string): Promise<void> {
  const body = new FormData();
  body.set('document', new Blob([bytes]), fileName);
  body.set('caption', caption);
  await call(bot, 'sendDocument', body);
}
