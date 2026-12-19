import { describe, expect, it, vi } from 'vitest';
import { createAlerter, QUIET_MS } from '../alerts.ts';

describe('createAlerter', () => {
  it('sends each alert once per quiet time, and different alerts apart', async () => {
    let now = 0;
    const send = vi.fn(async () => {});
    const alert = createAlerter(send, () => now);

    await alert('Server error', 'boom');
    await alert('Server error', 'boom again');
    await alert('Database connection lost');
    expect(send.mock.calls).toEqual([['⚠️ Pimp My T-shirt: Server error\n\nboom'], ['⚠️ Pimp My T-shirt: Database connection lost']]);

    now = QUIET_MS;
    await alert('Server error', 'later');
    expect(send).toHaveBeenLastCalledWith('⚠️ Pimp My T-shirt: Server error\n\nlater');
  });

  it('never throws when the message cannot be sent', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const alert = createAlerter(async () => {
      throw new Error('Telegram is down');
    });
    await expect(alert('Server error')).resolves.toBeUndefined();
    expect(console.error).toHaveBeenCalledWith('[alerts] could not send:', 'Telegram is down');
  });

  it('does nothing when alerts are not set up', async () => {
    await expect(createAlerter(null)('Server error')).resolves.toBeUndefined();
  });
});
