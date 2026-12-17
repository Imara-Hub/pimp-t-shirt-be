import { model, Schema, type HydratedDocument } from 'mongoose';

/** The shop was set up: written once, by the first Owner's sign-up. */
interface ShopSetupRecord {
  _id: 'shop';
  completedAt: Date;
}

const shopSetupSchema = new Schema<ShopSetupRecord>(
  {
    _id: { type: String, enum: ['shop'], required: true },
    completedAt: { type: Date, required: true },
  },
  { collection: 'shop_setup', versionKey: false },
);

export type ShopSetupDoc = HydratedDocument<ShopSetupRecord>;
export const ShopSetupModel = model<ShopSetupRecord>('ShopSetup', shopSetupSchema);
