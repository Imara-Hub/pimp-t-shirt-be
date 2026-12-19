import { sendTelegramMessage, telegramBot } from './telegram.ts';

/** The same alert is sent at most once in this time, so an error on every request does not flood the phone. */
export const QUIET_MS = 10 * 60_000;

type Send = (text: string) => Promise<void>;

/**
 * Sends alerts through `send`, each title at most once per QUIET_MS. Never throws: an alert that cannot be sent is
 * logged and dropped, so a Telegram outage cannot take the shop down with it.
 */
export function createAlerter(send: Send | null, now: () => number = Date.now) {
  const lastSent = new Map<string, number>();
  return async function alert(title: string, detail?: string): Promise<void> {
    if (!send) return;
    const at = now();
    const last = lastSent.get(title);
    if (last !== undefined && at - last < QUIET_MS) return;
    lastSent.set(title, at);
    try {
      await send(`⚠️ Pimp My T-shirt: ${title}${detail ? `\n\n${detail}` : ''}`);
    } catch (error) {
      console.error('[alerts] could not send:', error instanceof Error ? error.message : error);
    }
  };
}

const bot = telegramBot();

/** Tells the Owner on Telegram, when TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID are set; otherwise does nothing. */
export const alert = createAlerter(bot && ((text) => sendTelegramMessage(bot, text)));

/** For an error nobody planned for: logged, and the Owner is told. */
export function reportError(error: unknown): Promise<void> {
  console.error(error);
  const detail = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  return alert('Server error', detail);
}
