import { createHash } from 'node:crypto';
import { env } from '../../config/env.ts';
import { appError, ErrorCode } from '../../lib/errors/errors.ts';

/** Where customer designs are kept in Cloudinary. */
export const DESIGN_FOLDER = 'pimp/designs';
/** Pictures and PDFs only; Cloudinary refuses anything else because the format list is signed. */
export const DESIGN_FORMATS = 'jpg,jpeg,png,webp,pdf';
/** Checked in the browser before uploading; Cloudinary has its own account limit too. */
export const MAX_DESIGN_BYTES = 10 * 1024 * 1024;

export interface CloudinaryConfig {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
}

export interface SignedUpload {
  uploadUrl: string;
  apiKey: string;
  timestamp: number;
  folder: string;
  allowedFormats: string;
  signature: string;
  maxBytes: number;
}

/** The Cloudinary settings, or null when uploads are not set up. */
export function cloudinaryConfig(): CloudinaryConfig | null {
  const { CLOUDINARY_CLOUD_NAME: cloudName, CLOUDINARY_API_KEY: apiKey, CLOUDINARY_API_SECRET: apiSecret } = env;
  return cloudName && apiKey && apiSecret ? { cloudName, apiKey, apiSecret } : null;
}

/**
 * Cloudinary's upload signature: the signed parameters sorted by name as `a=1&b=2`, followed by the API secret,
 * hashed with SHA-1. The secret never leaves the server.
 */
export function cloudinarySignature(params: Record<string, string | number>, apiSecret: string): string {
  const toSign = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join('&');
  return createHash('sha1').update(toSign + apiSecret).digest('hex');
}

/** Lets the browser upload one design straight to Cloudinary, for the next hour (Cloudinary's limit). */
export function signUpload(config = cloudinaryConfig(), now = new Date()): SignedUpload {
  if (!config) throw appError(ErrorCode.BAD_USER_INPUT, 'Design uploads are not set up. Paste a link to the design instead.');
  const timestamp = Math.floor(now.getTime() / 1000);
  const signed = { allowed_formats: DESIGN_FORMATS, folder: DESIGN_FOLDER, timestamp };
  return {
    uploadUrl: `https://api.cloudinary.com/v1_1/${config.cloudName}/auto/upload`,
    apiKey: config.apiKey,
    timestamp,
    folder: DESIGN_FOLDER,
    allowedFormats: DESIGN_FORMATS,
    signature: cloudinarySignature(signed, config.apiSecret),
    maxBytes: MAX_DESIGN_BYTES,
  };
}
