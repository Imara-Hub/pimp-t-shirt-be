import { describe, expect, it } from 'vitest';
import { useTestDb } from '../../../test/db.ts';
import { createTestUser } from '../../../test/factories.ts';
import { execute } from '../../../test/graphql.ts';
import { itEnforcesPermissions } from '../../../test/permissions.ts';
import { cloudinarySignature, signUpload } from '../service.ts';

const SIGN = /* GraphQL */ `mutation { signUpload { signature } }`;
const ENABLED = /* GraphQL */ `query { uploadsEnabled }`;

useTestDb();

describe('cloudinarySignature', () => {
  it('matches the example in Cloudinary\'s documentation', () => {
    const params = { timestamp: 1315060510, public_id: 'sample_image', eager: 'w_400,h_300,c_pad|w_260,h_200,c_crop' };
    expect(cloudinarySignature(params, 'abcd')).toBe('bfd09f95f331f558cbd1320e67aa8d488770583e');
  });
});

describe('signUpload', () => {
  it('signs the folder, the allowed formats and the time, without giving out the secret', () => {
    const config = { cloudName: 'pimp-shop', apiKey: '123456789', apiSecret: 'top-secret-value' };
    const signed = signUpload(config, new Date('2026-12-17T10:00:00Z'));
    expect(signed).toEqual({
      uploadUrl: 'https://api.cloudinary.com/v1_1/pimp-shop/auto/upload',
      apiKey: '123456789',
      timestamp: 1_797_501_600,
      folder: 'pimp/designs',
      allowedFormats: 'jpg,jpeg,png,webp,pdf',
      signature: cloudinarySignature(
        { allowed_formats: 'jpg,jpeg,png,webp,pdf', folder: 'pimp/designs', timestamp: 1_797_501_600 },
        'top-secret-value',
      ),
      maxBytes: 10_485_760,
    });
    expect(JSON.stringify(signed)).not.toContain('top-secret-value');
  });

  it('says uploads are off when Cloudinary is not set up', async () => {
    const { token } = await createTestUser('CASHIER');
    expect((await execute(ENABLED, { token })).data).toEqual({ uploadsEnabled: false });
    expect((await execute(SIGN, { token })).errors?.[0]?.message).toBe(
      'Design uploads are not set up. Paste a link to the design instead.',
    );
  });
});

describe('permissions', () => {
  itEnforcesPermissions([{ permission: 'signUpload', query: SIGN }]);
});
