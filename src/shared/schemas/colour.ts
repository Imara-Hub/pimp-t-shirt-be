import { z } from 'zod';
import { MAX_PRODUCT_COLOURS } from '../constants/catalogue.ts';
import { colourKey, tidyColour } from '../../modules/stock/sku.ts';

/** A colour's name as typed: spaces tidied, 1 to 30 characters, at least one letter or digit. */
export const colourNameSchema = z
  .string()
  .transform(tidyColour)
  .pipe(z.string().min(1, 'is required').max(30, 'must be at most 30 characters'))
  .refine((colour) => colourKey(colour) !== '', 'must contain a letter or a digit');

/** A picked colour, #RRGGBB, stored in capitals. */
export const hexSchema = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/, 'must be a colour like #1F2A44')
  .transform((hex) => hex.toUpperCase());

/** A product's colours: 1 to 30, each name once ("Navy blue" and "navy-blue" are the same colour). */
export const productColoursSchema = z
  .array(z.object({ name: colourNameSchema, hex: hexSchema }))
  .min(1, 'add at least one colour')
  .max(MAX_PRODUCT_COLOURS, `at most ${MAX_PRODUCT_COLOURS} colours`)
  .refine(
    (colours) => new Set(colours.map((c) => colourKey(c.name))).size === colours.length,
    'list each colour only once',
  );
