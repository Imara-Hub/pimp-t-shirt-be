import { describe, expect, it } from 'vitest';
import { isLocalMongoUri } from '../db.ts';

describe('isLocalMongoUri', () => {
  it('is true only when every server is on this computer', () => {
    expect(isLocalMongoUri('mongodb://localhost:27017/pimp')).toBe(true);
    expect(isLocalMongoUri('mongodb://127.0.0.1:27017,localhost:27018/pimp?replicaSet=rs0')).toBe(true);
    expect(isLocalMongoUri('mongodb://user:secret@LOCALHOST/pimp')).toBe(true);
    expect(isLocalMongoUri('mongodb://[::1]:27017/pimp')).toBe(true);

    expect(isLocalMongoUri('mongodb+srv://user:secret@shop.abc12.mongodb.net/pimp')).toBe(false);
    expect(isLocalMongoUri('mongodb://db.example.com:27017/pimp')).toBe(false);
    expect(isLocalMongoUri('mongodb://localhost:27017,db.example.com:27017/pimp')).toBe(false);
    expect(isLocalMongoUri('mongodb://localhost.example.com/pimp')).toBe(false);
  });
});
