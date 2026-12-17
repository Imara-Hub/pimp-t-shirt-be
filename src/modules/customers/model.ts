import { model, Schema, type HydratedDocument } from 'mongoose';

interface CustomerRecord {
  name: string;
  /** Normalised to +255XXXXXXXXX; one customer per number. */
  phone: string;
  /** Anything staff want to remember, e.g. "Prefers WhatsApp". */
  note: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const customerSchema = new Schema<CustomerRecord>(
  {
    name: { type: String, required: true, trim: true },
    phone: { type: String, required: true, unique: true },
    note: { type: String, default: null },
  },
  { timestamps: true },
);

export type CustomerDoc = HydratedDocument<CustomerRecord>;

export const CustomerModel = model<CustomerRecord>('Customer', customerSchema);
