import { describe, expect, it } from 'vitest';
import { parseEnv } from '../env.ts';

const valid = {
  MONGODB_URI: 'mongodb://localhost:27017/pmt?replicaSet=rs0',
  JWT_SECRET: 'x'.repeat(32),
};

describe('parseEnv', () => {
  it('applies defaults', () => {
    expect(parseEnv(valid)).toEqual({ ...valid, NODE_ENV: 'development', PORT: 4000, TRUST_PROXY: false });
  });

  it('treats empty values as not set, so defaults apply', () => {
    expect(parseEnv({ ...valid, NODE_ENV: '', PORT: '' })).toEqual({
      ...valid,
      NODE_ENV: 'development',
      PORT: 4000,
      TRUST_PROXY: false,
    });
  });

  it('reads TRUST_PROXY as true, false or a number of proxies', () => {
    expect(parseEnv({ ...valid, TRUST_PROXY: 'true' }).TRUST_PROXY).toBe(true);
    expect(parseEnv({ ...valid, TRUST_PROXY: 'false' }).TRUST_PROXY).toBe(false);
    expect(parseEnv({ ...valid, TRUST_PROXY: '2' }).TRUST_PROXY).toBe(2);
    expect(() => parseEnv({ ...valid, TRUST_PROXY: 'maybe' })).toThrow('TRUST_PROXY');
    expect(() => parseEnv({ ...valid, TRUST_PROXY: '0' })).toThrow('TRUST_PROXY');
  });

  it('takes the Telegram bot and chat together, or neither', () => {
    const bot = { TELEGRAM_BOT_TOKEN: `123456789:${'A'.repeat(35)}`, TELEGRAM_CHAT_ID: '987654321' };
    expect(parseEnv({ ...valid, ...bot })).toMatchObject(bot);
    expect(() => parseEnv({ ...valid, TELEGRAM_BOT_TOKEN: bot.TELEGRAM_BOT_TOKEN })).toThrow(/TELEGRAM_CHAT_ID: set TELEGRAM_BOT_TOKEN/);
    expect(() => parseEnv({ ...valid, ...bot, TELEGRAM_BOT_TOKEN: 'nope' })).toThrow(/TELEGRAM_BOT_TOKEN/);
  });

  it('reports an empty required value as missing', () => {
    expect(() => parseEnv({ ...valid, JWT_SECRET: '' })).toThrow(/JWT_SECRET/);
  });

  it('keeps the Cloudinary settings optional, but checks them when given', () => {
    expect(parseEnv(valid).CLOUDINARY_API_KEY).toBeUndefined();
    expect(() => parseEnv({ ...valid, CLOUDINARY_API_KEY: 'abc' })).toThrow(/CLOUDINARY_API_KEY: digits only/);
  });

  it('coerces PORT to a number', () => {
    expect(parseEnv({ ...valid, PORT: '8080' }).PORT).toBe(8080);
  });

  it('fails with a clear message listing every bad variable', () => {
    expect(() => parseEnv({ MONGODB_URI: 'http://nope', JWT_SECRET: 'short' })).toThrow(
      /MONGODB_URI: must start with mongodb[\s\S]*JWT_SECRET: must be at least 32 characters/,
    );
  });
});
