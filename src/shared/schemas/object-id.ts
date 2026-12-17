import { isValidObjectId } from 'mongoose';
import { z } from 'zod';

/** A MongoDB id sent by the client. */
export const objectIdSchema = z.string().refine(isValidObjectId, 'must be a valid id');
