/**
 * `yarn seed:demo`: fills a local database with a made-up week of shop life, to try every screen before going live.
 *
 * Adds a Manager (PIN 123456), a Cashier and a Print operator (PIN 1234), four shirts in several colours, ten customers, and then
 * seven shop days: shifts opened and counted, plain shirts sold by every payment method, DTF print orders taken,
 * printed, checked, collected or cancelled, a misprint, a refund, a restock and a count correction. Today's shift is
 * left open. Everything goes through the same services as the app, so stock, takings and the activity log add up;
 * each step is then moved back to the day and hour it stands for.
 *
 * Refuses to run in production, on a database that is not on this computer (it adds staff with PINs anyone can guess,
 * which must never reach the live shop), or twice on the same database.
 */
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { connectDb, disconnectDb, isLocalMongoUri } from '../config/db.ts';
import { env } from '../config/env.ts';
import { createCategory } from '../modules/catalogue/categories.ts';
import { createProduct, updatePricingSettings } from '../modules/catalogue/service.ts';
import type { ProductDoc } from '../modules/catalogue/model.ts';
import { createCustomer } from '../modules/customers/service.ts';
import type { CustomerDoc } from '../modules/customers/model.ts';
import { PrintOrderModel, type PrintOrderDoc } from '../modules/print-orders/model.ts';
import { logSpoilage, movePrintJob } from '../modules/print-orders/production.ts';
import { cancelPrintOrder, collectPrintOrder, createPrintOrder, quotePrintOrder } from '../modules/print-orders/service.ts';
import { createSale, refundSale } from '../modules/sales/service.ts';
import { SaleModel, type SaleDoc } from '../modules/sales/model.ts';
import { ShiftModel } from '../modules/shifts/model.ts';
import { closeShift, expectedCash, startShift } from '../modules/shifts/service.ts';
import { VariantModel } from '../modules/stock/model.ts';
import { adjustStock, receiveStock } from '../modules/stock/service.ts';
import { UserModel, type UserDoc } from '../modules/users/model.ts';
import { createUser } from '../modules/users/service.ts';
import type { PaymentMethod } from '../shared/constants/payments.ts';
import type { Size } from '../shared/constants/catalogue.ts';

/** Managers need 6 digits; the others keep the short demo PIN. */
const STAFF = [
  { key: 'manager', name: 'Rehema Said', phone: '0754111001', role: 'MANAGER', pin: '123456' },
  { key: 'cashier', name: 'Baraka John', phone: '0754111002', role: 'CASHIER', pin: '1234' },
  { key: 'printer', name: 'Hamisi Juma', phone: '0754111003', role: 'PRINT_OPERATOR', pin: '1234' },
] as const;

const CUSTOMERS = [
  ['Juma Hassan', '0713220145'],
  ['Amina Ally', '0754330218'],
  ['Grace Mrema', '0784410392'],
  ['Kelvin Mushi', '0652118734'],
  ['Fatuma Bakari', '0767502281'],
  ['Joseph Mollel', '0715663409'],
  ['Zawadi Kimaro', '0688241730'],
  ['Saidi Omari', '0745019862'],
  ['Neema Lyimo', '0626387514'],
  ['St. Joseph Secondary School', '0713110045'],
] as const;

type ProductKey = 'classic' | 'heavy' | 'vneck' | 'polo';

const PRODUCTS: Record<ProductKey, { name: string; type: 'ROUND_NECK' | 'POLO' | 'V_NECK'; price: number; cost: number; low: number }> = {
  classic: { name: 'Classic round neck', type: 'ROUND_NECK', price: 15_000, cost: 8_000, low: 3 },
  heavy: { name: 'Heavy cotton tee', type: 'ROUND_NECK', price: 20_000, cost: 11_000, low: 3 },
  vneck: { name: 'V-neck tee', type: 'V_NECK', price: 17_000, cost: 9_000, low: 2 },
  polo: { name: 'Polo shirt', type: 'POLO', price: 25_000, cost: 14_000, low: 2 },
};

/** The colour picked for each demo colour. */
const COLOUR_HEX: Record<string, string> = {
  Black: '#111111',
  White: '#FFFFFF',
  'Navy blue': '#1F2A44',
  Red: '#C62828',
  Grey: '#9E9E9E',
  Maroon: '#6D1B2B',
};

/** What arrives on the first morning: per product, per colour, how many of each size. */
const FIRST_DELIVERY: [ProductKey, string, Partial<Record<Size, number>>][] = [
  ['classic', 'Black', { S: 10, M: 30, L: 30, XL: 15, XXL: 6 }],
  ['classic', 'White', { S: 10, M: 30, L: 30, XL: 15, XXL: 6 }],
  ['classic', 'Navy blue', { S: 5, M: 12, L: 12, XL: 8, XXL: 4 }],
  ['classic', 'Red', { S: 4, M: 8, L: 8, XL: 5, XXL: 2 }],
  ['heavy', 'Black', { M: 20, L: 25, XL: 20, XXL: 8 }],
  ['heavy', 'White', { M: 20, L: 20, XL: 12, XXL: 5 }],
  ['heavy', 'Grey', { M: 6, L: 6, XL: 4 }],
  ['vneck', 'Black', { S: 4, M: 8, L: 8, XL: 4 }],
  ['vneck', 'White', { S: 4, M: 8, L: 8, XL: 4 }],
  ['vneck', 'Maroon', { S: 1, M: 5, L: 5, XL: 3 }],
  ['polo', 'Black', { M: 6, L: 8, XL: 6, XXL: 3 }],
  ['polo', 'White', { M: 6, L: 8, XL: 6, XXL: 3 }],
  ['polo', 'Navy blue', { M: 4, L: 6, XL: 4 }],
];

// ---------------------------------------------------------------------------------------------------------------
// Repeatable randomness, so every run tells the same story.

let seed = 20_261_218;
function random(): number {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
}

function pick<T>(items: readonly T[]): T {
  const item = items[Math.floor(random() * items.length)];
  if (item === undefined) throw new Error('Nothing to pick from.');
  return item;
}

function weighted<T>(choices: readonly (readonly [T, number])[]): T {
  const total = choices.reduce((sum, [, weight]) => sum + weight, 0);
  let roll = random() * total;
  for (const [value, weight] of choices) {
    roll -= weight;
    if (roll <= 0) return value;
  }
  return pick(choices)[0];
}

function need<T>(value: T, what: string): NonNullable<T> {
  if (value === null || value === undefined) throw new Error(`Missing ${what}.`);
  return value;
}

function reference(prefix: string): string {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return prefix + Array.from({ length: 8 }, () => pick([...letters])).join('');
}

// ---------------------------------------------------------------------------------------------------------------
// Shop time: Dar es Salaam is UTC+3 all year.

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const startedAt = Date.now();

/** `daysAgo` days before today, at hh:mm in the shop. */
function shopTime(daysAgo: number, hour: number, minute = 0): Date {
  const local = new Date(startedAt + 3 * HOUR);
  const midnight = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - 3 * HOUR;
  return new Date(midnight - daysAgo * DAY + hour * HOUR + minute * 60_000);
}

const SHIFTED_COLLECTIONS = [
  'users',
  'products',
  'pricing_settings',
  'variants',
  'stockmovements',
  'customers',
  'shifts',
  'sales',
  'printorders',
  'auditlogs',
];

/**
 * Moves every date written between `since` and `until` back by `by` milliseconds, inside documents and their lists.
 * Dates in the future (a due date) are left alone, so later steps do not move them again.
 */
function moveDates(value: unknown, since: number, until: number, by: number): { value: unknown; moved: boolean } {
  if (value instanceof Date) {
    const time = value.getTime();
    return time >= since && time <= until ? { value: new Date(time - by), moved: true } : { value, moved: false };
  }
  if (Array.isArray(value)) {
    let moved = false;
    const items = value.map((item) => {
      const result = moveDates(item, since, until, by);
      moved ||= result.moved;
      return result.value;
    });
    return { value: items, moved };
  }
  if (value && typeof value === 'object' && value.constructor === Object) {
    let moved = false;
    const entries = Object.entries(value).map(([key, item]) => {
      const result = moveDates(item, since, until, by);
      moved ||= result.moved;
      return [key, result.value] as const;
    });
    return { value: Object.fromEntries(entries), moved };
  }
  return { value, moved: false };
}

/** Runs `action` now, then makes everything it wrote look as if it happened at `when`. */
async function at<T>(when: Date, action: () => Promise<T>): Promise<T> {
  const db = need(mongoose.connection.db, 'database');
  // Shifts go by the day and the action runs today, so while it runs an open shift must look opened today, or the
  // till would close it as yesterday's. Put back afterwards.
  const shifts = db.collection('shifts');
  const openShifts = await shifts.find({ status: 'OPEN' }, { projection: { createdAt: 1 } }).toArray();
  await shifts.updateMany({ status: 'OPEN' }, { $set: { createdAt: new Date(Date.now() - 1_000) } });
  const since = Date.now();
  const result = await action();
  const until = Date.now();
  const by = since - when.getTime();
  for (const shift of openShifts) await shifts.updateOne({ _id: shift._id }, { $set: { createdAt: shift.createdAt } });
  for (const name of SHIFTED_COLLECTIONS) {
    const collection = db.collection(name);
    for await (const doc of collection.find({})) {
      const { value, moved } = moveDates(doc, since, until, by);
      if (moved) await collection.replaceOne({ _id: doc._id }, value as typeof doc);
    }
  }
  return result;
}

// ---------------------------------------------------------------------------------------------------------------
// The week.

type Staff = Record<(typeof STAFF)[number]['key'], UserDoc>;

interface Shop {
  staff: Staff;
  products: Record<ProductKey, ProductDoc>;
  customers: CustomerDoc[];
}

interface Step {
  when: Date;
  run: () => Promise<unknown>;
}

const PAYMENT_WEIGHTS: (readonly [PaymentMethod, number])[] = [
  ['CASH', 50],
  ['MPESA', 25],
  ['MIXX_BY_YAS', 9],
  ['AIRTEL_MONEY', 8],
  ['HALOPESA', 4],
  ['BANK', 4],
];

const REFERENCE_PREFIX: Record<PaymentMethod, string> = {
  CASH: '',
  MPESA: 'SL',
  MIXX_BY_YAS: 'MX',
  AIRTEL_MONEY: 'AM',
  HALOPESA: 'HP',
  BANK: 'TRF',
};

function payWith(method: PaymentMethod, amount: number) {
  return { method, amount, reference: method === 'CASH' ? null : reference(REFERENCE_PREFIX[method]) };
}

/** A sale of 1–3 shirts that are on the shelf right now, paid by `method` or a typical mix of methods. */
async function sellPlainShirts(shop: Shop, cashier: UserDoc, method?: PaymentMethod): Promise<SaleDoc | null> {
  const lineCount = weighted([
    [1, 60],
    [2, 30],
    [3, 10],
  ] as const);
  const lines = new Map<string, { variantId: string; quantity: number; price: number }>();
  for (let i = 0; i < lineCount; i += 1) {
    const productKey = weighted<ProductKey>([
      ['classic', 50],
      ['heavy', 20],
      ['vneck', 15],
      ['polo', 15],
    ]);
    const product = shop.products[productKey];
    const size = weighted<Size>([
      ['S', 8],
      ['M', 32],
      ['L', 32],
      ['XL', 18],
      ['XXL', 10],
    ]);
    const quantity = random() < 0.85 ? 1 : 2;
    const candidates = await VariantModel.find({
      productId: product._id,
      size,
      $expr: { $gte: [{ $subtract: ['$onHand', '$reserved'] }, quantity + 1] },
    });
    if (candidates.length === 0) continue;
    const variant = pick(candidates);
    if (!lines.has(variant.id)) lines.set(variant.id, { variantId: variant.id, quantity, price: product.price });
  }
  if (lines.size === 0) return null;

  const total = [...lines.values()].reduce((sum, line) => sum + line.price * line.quantity, 0);
  const split = !method && total >= 30_000 && random() < 0.12;
  const cashPart = Math.floor(total / 2 / 5_000) * 5_000;
  const payments =
    split && cashPart > 0
      ? [payWith('CASH', cashPart), payWith('MPESA', total - cashPart)]
      : [payWith(method ?? weighted(PAYMENT_WEIGHTS), total)];
  return createSale(cashier, {
    clientRequestId: randomUUID(),
    customerId: random() < 0.3 ? pick(shop.customers).id : null,
    lines: [...lines.values()].map(({ variantId, quantity }) => ({ variantId, quantity })),
    payments,
  });
}

/** The Manager counts the cashier's drawer at the end of the day; `off` is how far the count is from what it should be. */
async function closeCashierShift(shop: Shop, off: number, note: string | null): Promise<void> {
  const { cashier, manager } = shop.staff;
  const shift = need(await ShiftModel.findOne({ userId: cashier._id, status: 'OPEN' }), `${cashier.name}'s open shift`);
  await closeShift(manager, shift.id, { countedCash: Math.max(0, expectedCash(shift) + off), note });
}

interface PlannedOrder {
  day: number;
  hour: number;
  product: ProductKey;
  colour: string;
  sizes: Partial<Record<Size, number>>;
  sheets: number;
  placements: { position: 'FRONT' | 'BACK' | 'SLEEVE'; printSize: 'A6' | 'A5' | 'A4' | 'A3' }[];
  rush?: boolean;
  dueInDays: number;
  depositPercent?: number;
  payBy: PaymentMethod;
  notes: string;
  /** What happens next, each step on its own day (days ago) and hour. */
  later: { day: number; hour: number; what: 'PRINTING' | 'QUALITY_CHECK' | 'READY' | 'FAILED_CHECK' | 'MISPRINT' | 'COLLECT' | 'CANCEL' }[];
}

const ORDERS: PlannedOrder[] = [
  {
    day: 6, hour: 10, product: 'classic', colour: 'White', sizes: { M: 4, L: 4, XL: 2 }, sheets: 3,
    placements: [{ position: 'FRONT', printSize: 'A4' }], dueInDays: 2, payBy: 'MPESA', notes: 'Church choir logo on the front',
    later: [{ day: 5, hour: 9, what: 'PRINTING' }, { day: 5, hour: 13, what: 'QUALITY_CHECK' }, { day: 5, hour: 15, what: 'READY' }, { day: 4, hour: 11, what: 'COLLECT' }],
  },
  {
    day: 6, hour: 15, product: 'heavy', colour: 'Black', sizes: { L: 6, XL: 4 }, sheets: 4,
    placements: [{ position: 'FRONT', printSize: 'A3' }, { position: 'BACK', printSize: 'A4' }], dueInDays: 3, payBy: 'CASH', notes: 'Gym crew, name on the back',
    later: [{ day: 5, hour: 10, what: 'PRINTING' }, { day: 4, hour: 9, what: 'QUALITY_CHECK' }],
  },
  {
    day: 5, hour: 11, product: 'classic', colour: 'Black', sizes: { S: 2, M: 3, L: 3 }, sheets: 2, rush: true,
    placements: [{ position: 'FRONT', printSize: 'A5' }], dueInDays: 1, payBy: 'CASH', notes: 'Birthday party, rush',
    later: [{ day: 5, hour: 14, what: 'PRINTING' }, { day: 4, hour: 10, what: 'MISPRINT' }, { day: 4, hour: 12, what: 'QUALITY_CHECK' }, { day: 4, hour: 14, what: 'READY' }, { day: 3, hour: 10, what: 'COLLECT' }],
  },
  {
    day: 5, hour: 16, product: 'heavy', colour: 'White', sizes: { M: 5, L: 5 }, sheets: 3,
    placements: [{ position: 'FRONT', printSize: 'A4' }], dueInDays: 3, payBy: 'MPESA', notes: 'Company launch',
    later: [{ day: 4, hour: 15, what: 'CANCEL' }],
  },
  {
    day: 4, hour: 10, product: 'classic', colour: 'Black', sizes: { M: 6, L: 6, XL: 3 }, sheets: 4,
    placements: [{ position: 'FRONT', printSize: 'A4' }, { position: 'SLEEVE', printSize: 'A6' }], dueInDays: 3, payBy: 'AIRTEL_MONEY', notes: 'Football team',
    later: [{ day: 3, hour: 9, what: 'PRINTING' }, { day: 3, hour: 13, what: 'QUALITY_CHECK' }, { day: 3, hour: 14, what: 'FAILED_CHECK' }, { day: 2, hour: 11, what: 'QUALITY_CHECK' }, { day: 2, hour: 13, what: 'READY' }, { day: 1, hour: 16, what: 'COLLECT' }],
  },
  {
    day: 3, hour: 12, product: 'heavy', colour: 'Black', sizes: { M: 3, L: 2 }, sheets: 2,
    placements: [{ position: 'BACK', printSize: 'A3' }], dueInDays: 3, payBy: 'CASH', notes: 'Music band tour',
    later: [{ day: 2, hour: 9, what: 'PRINTING' }, { day: 1, hour: 10, what: 'QUALITY_CHECK' }, { day: 1, hour: 11, what: 'READY' }],
  },
  {
    day: 2, hour: 9, product: 'classic', colour: 'White', sizes: { S: 2, M: 2, L: 2 }, sheets: 2,
    placements: [{ position: 'FRONT', printSize: 'A4' }], dueInDays: 3, payBy: 'MIXX_BY_YAS', notes: 'Family reunion',
    later: [{ day: 1, hour: 9, what: 'PRINTING' }, { day: 1, hour: 13, what: 'QUALITY_CHECK' }, { day: 1, hour: 15, what: 'READY' }, { day: 0, hour: 10, what: 'COLLECT' }],
  },
  {
    day: 2, hour: 14, product: 'heavy', colour: 'Black', sizes: { XL: 5, XXL: 2 }, sheets: 3, rush: true,
    placements: [{ position: 'FRONT', printSize: 'A3' }], dueInDays: 2, payBy: 'MPESA', notes: 'Campaign shirts, rush',
    later: [{ day: 0, hour: 9, what: 'PRINTING' }],
  },
  {
    day: 1, hour: 11, product: 'classic', colour: 'Black', sizes: { M: 10, L: 10 }, sheets: 5, depositPercent: 100,
    placements: [{ position: 'FRONT', printSize: 'A4' }], dueInDays: 4, payBy: 'BANK', notes: 'School sports day, paid in full',
    later: [],
  },
  {
    day: 0, hour: 10, product: 'heavy', colour: 'White', sizes: { M: 2, L: 2 }, sheets: 1,
    placements: [{ position: 'FRONT', printSize: 'A5' }], dueInDays: 3, payBy: 'CASH', notes: 'Couple shirts',
    later: [],
  },
];

/** The steps of one print order: taken at the till, then moved through the workshop, then collected or cancelled. */
function orderSteps(shop: Shop, plan: PlannedOrder, index: number): Step[] {
  const { cashier, manager, printer } = shop.staff;
  let order: PrintOrderDoc | null = null;
  const current = () => need(order, `print order ${index + 1}`);
  const customer = shop.customers[index % shop.customers.length];
  const when = shopTime(plan.day, plan.hour, 15);

  const steps: Step[] = [
    {
      when,
      run: async () => {
        const spec = {
          productId: shop.products[plan.product].id,
          sizes: Object.entries(plan.sizes).map(([size, quantity]) => ({ size, quantity })),
          placements: plan.placements,
          sheets: plan.sheets,
          rush: plan.rush ?? false,
          depositPercent: plan.depositPercent ?? 50,
        };
        // The deposit the till would ask for: from the server's own quote.
        const { depositDue } = await quotePrintOrder(spec);
        order = await createPrintOrder(
          cashier,
          {
            ...spec,
            clientRequestId: randomUUID(),
            customerId: need(customer, 'customer').id,
            colour: plan.colour,
            notes: plan.notes,
            designUrl: null,
            // Must be in the future for the real clock; set to the planned day just below.
            dueDate: new Date(Date.now() + DAY),
            payments: [payWith(plan.payBy, depositDue)],
          },
        );
        // Due at 6 pm, `dueInDays` shop days after the order was taken.
        await PrintOrderModel.updateOne({ _id: order._id }, { dueDate: shopTime(plan.day - plan.dueInDays, 18) });
      },
    },
  ];

  for (const step of plan.later) {
    const stepWhen = shopTime(step.day, step.hour, 30);
    steps.push({
      when: stepWhen,
      run: async () => {
        const id = current().id;
        switch (step.what) {
          case 'PRINTING':
          case 'QUALITY_CHECK':
          case 'READY':
            await movePrintJob(printer, id, { stage: step.what });
            return;
          case 'FAILED_CHECK':
            await movePrintJob(printer, id, { stage: 'PRINTING', note: 'Colours faded on the sleeve print, printing again' });
            return;
          case 'MISPRINT':
            await logSpoilage(printer, id, { size: 'M', quantity: 1, reason: 'Print came out smudged' });
            return;
          case 'COLLECT': {
            const fresh = need(await PrintOrderModel.findById(id), 'print order');
            const balance = fresh.total - fresh.paid;
            await collectPrintOrder(cashier, id, { payments: balance > 0 ? [payWith(pick(['CASH', 'MPESA'] as const), balance)] : [] });
            return;
          }
          case 'CANCEL':
            await cancelPrintOrder(manager, id, { reason: 'Customer changed the design and will order later' });
            return;
        }
      },
    });
  }
  return steps;
}

/** One shop day: the cashier opens the app, sells through the day and the Manager counts the drawer (not today). */
function daySteps(shop: Shop, day: number, closeOff: number, closeNote: string | null): Step[] {
  const { cashier } = shop.staff;
  const steps: Step[] = [{ when: shopTime(day, 8, 30), run: () => startShift(cashier) }];
  const sales = 5 + Math.floor(random() * 5);
  // The day's first sale takes each payment method in turn, so every one shows up in the week.
  const firstMethod = PAYMENT_WEIGHTS[day % PAYMENT_WEIGHTS.length]?.[0];
  for (let i = 0; i < sales; i += 1) {
    const minutes = i === 0 ? 9 * 60 + 10 : 9 * 60 + 30 + Math.floor(random() * (8 * 60));
    steps.push({ when: shopTime(day, 0, minutes), run: () => sellPlainShirts(shop, cashier, i === 0 ? firstMethod : undefined) });
  }
  if (day > 0) steps.push({ when: shopTime(day, 18, 0), run: () => closeCashierShift(shop, closeOff, closeNote) });
  return steps;
}

async function main(): Promise<void> {
  if (env.NODE_ENV === 'production') throw new Error('The demo data is for trying the app locally, never production.');
  if (!isLocalMongoUri(env.MONGODB_URI)) {
    throw new Error('The demo data only goes into a database on this computer (localhost): MONGODB_URI points elsewhere.');
  }
  await connectDb(env.MONGODB_URI);
  try {
    if (await UserModel.exists({ phone: '+255754111001' })) {
      throw new Error('This database already has the demo data (Rehema Said exists).');
    }
    const owner = need(await UserModel.findOne({ role: 'OWNER', active: true }), 'an Owner: sign up in the app first');

    const setupDay = 7;
    const staff = {} as Staff;
    for (const [index, person] of STAFF.entries()) {
      staff[person.key] = await at(shopTime(setupDay, 7, index * 5), () =>
        createUser(owner, { name: person.name, phone: person.phone, role: person.role, pin: person.pin }),
      );
    }
    await at(shopTime(setupDay, 7, 20), () => updatePricingSettings(owner, { designFee: 5_000, rushFee: 10_000 }));

    const plain = await at(shopTime(setupDay, 7, 25), () => createCategory(staff.manager, { name: 'Plain' }));
    await at(shopTime(setupDay, 7, 26), () => createCategory(staff.manager, { name: 'Printed' }));
    const products = {} as Record<ProductKey, ProductDoc>;
    for (const [index, [key, product]] of Object.entries(PRODUCTS).entries()) {
      products[key as ProductKey] = await at(shopTime(setupDay, 7, 30 + index * 2), () =>
        createProduct(staff.manager, {
          name: product.name,
          type: product.type,
          categoryId: plain.id,
          colours: FIRST_DELIVERY.filter(([of]) => of === key).map(([, name]) => ({ name, hex: COLOUR_HEX[name] ?? '#9E9E9E' })),
          price: product.price,
          cost: product.cost,
          lowStockLevel: product.low,
        }),
      );
    }
    for (const [index, [key, colour, sizes]] of FIRST_DELIVERY.entries()) {
      await at(shopTime(setupDay, 8, index * 3), () =>
        receiveStock(staff.manager, {
          productId: products[key].id,
          colour,
          quantities: Object.entries(sizes).map(([size, quantity]) => ({ size, quantity })),
          note: 'Opening stock from the supplier',
        }),
      );
    }
    const customers: CustomerDoc[] = [];
    for (const [index, [name, phone]] of CUSTOMERS.entries()) {
      customers.push(await at(shopTime(setupDay, 10, index * 7), () => createCustomer({ name, phone, note: null })));
    }
    const shop: Shop = { staff, products, customers };

    const steps: Step[] = [
      ...daySteps(shop, 6, 0, null),
      ...daySteps(shop, 5, 0, null),
      ...daySteps(shop, 4, -2_000, 'Gave wrong change to a customer'),
      ...daySteps(shop, 3, 0, null),
      ...daySteps(shop, 2, 1_000, 'Customer left the change'),
      ...daySteps(shop, 1, 0, null),
      ...daySteps(shop, 0, 0, null),
      ...ORDERS.flatMap((plan, index) => orderSteps(shop, plan, index)),
      // Midweek delivery of the shirts that sell most.
      {
        when: shopTime(3, 8, 0),
        run: async () => {
          await receiveStock(staff.manager, { productId: products.classic.id, colour: 'Black', quantities: [{ size: 'M', quantity: 10 }, { size: 'L', quantity: 10 }], note: 'Restock' });
          await receiveStock(staff.manager, { productId: products.heavy.id, colour: 'Black', quantities: [{ size: 'L', quantity: 8 }, { size: 'XL', quantity: 8 }], note: 'Restock' });
        },
      },
      // A count that found one shirt missing.
      {
        when: shopTime(2, 18, 20),
        run: async () => {
          const variant = need(await VariantModel.findOne({ productId: products.classic._id, colour: 'White', size: 'L' }), 'White L');
          await adjustStock(staff.manager, { variantId: variant.id, reason: 'ADJUST', quantity: -1, note: 'Counted after closing, one missing', expectedOnHand: variant.onHand });
        },
      },
      // A customer brings back a shirt that was paid by M-Pesa.
      {
        when: shopTime(3, 16, 0),
        run: async () => {
          const sale = await SaleModel.findOne({ status: 'COMPLETED', 'payments.method': 'MPESA', 'payments.1': { $exists: false } }).sort({ createdAt: -1 });
          if (!sale) return;
          await refundSale(staff.manager, sale.id, { reason: 'Wrong size, customer will come back' });
        },
      },
    ];

    // Today only up to now; then everything in the order it happened.
    const now = Date.now() - 5 * 60_000;
    const ordered = steps.filter((step) => step.when.getTime() < now).sort((a, b) => a.when.getTime() - b.when.getTime());
    for (const [index, step] of ordered.entries()) {
      await at(step.when, step.run);
      if ((index + 1) % 20 === 0) console.info(`[demo] ${index + 1} of ${ordered.length} steps done`);
    }

    const openShifts = await ShiftModel.countDocuments({ status: 'OPEN', userId: staff.cashier._id });
    console.info(`[demo] Done: ${ordered.length} steps over 7 days.`);
    console.info('[demo] Log in as:');
    for (const person of STAFF) console.info(`[demo]   ${person.name} (${person.role}): ${person.phone}, PIN ${person.pin}`);
    console.info(`[demo] ${STAFF[1].name}'s shift is ${openShifts ? 'open for today' : 'closed'}.`);
  } finally {
    await disconnectDb();
  }
}

await main();
