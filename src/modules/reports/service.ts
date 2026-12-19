import type { QueryFilter } from 'mongoose';
import { z } from 'zod';
import { fieldError, parseInput } from '../../lib/validation/validation.ts';
import { nextDate, shopDate, shopDayStart, shopHour } from '../../lib/time/shop-time.ts';
import { PAYMENT_METHODS, type PaymentMethod } from '../../shared/constants/payments.ts';
import { ProductModel } from '../catalogue/model.ts';
import { PrintOrderModel, type PrintOrderDoc } from '../print-orders/model.ts';
import { SaleModel, type PaymentRecord } from '../sales/model.ts';
import { ShiftModel, type ShiftDoc } from '../shifts/model.ts';
import { cashDifference } from '../shifts/service.ts';
import { VariantModel } from '../stock/model.ts';

/** Longest range one report covers, so a report stays quick. */
export const MAX_REPORT_DAYS = 92;
/** Unpaid orders listed on the report; the count and total cover them all. */
const UNPAID_LISTED = 50;
/** Products listed among the best sellers. */
const TOP_SELLERS = 5;

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'must be a date like 2026-12-17');

const reportSchema = z.object({ input: z.object({ from: dateSchema, to: dateSchema }) });

export interface ReportDay {
  date: string;
  salesCount: number;
  tillNet: number;
  printNet: number;
  total: number;
}

export interface ReportData {
  from: string;
  to: string;
  money: {
    salesCount: number;
    tillSales: number;
    tillRefunds: number;
    printPayments: number;
    printRefunds: number;
    total: number;
  };
  days: ReportDay[];
  byMethod: { method: PaymentMethod; amount: number }[];
  margin: { revenue: number; cost: number; profit: number };
  shirtsSold: number;
  topSellers: { productName: string; quantity: number }[];
  byHour: { hour: number; salesCount: number }[];
  biggestSale: number;
  printOrdersTaken: number;
  unpaid: { count: number; total: number; orders: PrintOrderDoc[] };
  stock: { onHand: number; reserved: number; available: number; lowCount: number; outCount: number; costValue: number; priceValue: number };
  shifts: ShiftDoc[];
  cashDifference: number;
}

/**
 * What the shop took and how it stands, for shop days `from` to `to` inclusive. Money is counted when it comes in or
 * goes back out (like the shifts): till sales, print-order payments, and the refunds of both. The margin covers goods
 * handed over in the range: till sales not refunded, and print orders collected; so do the shirts sold and the best
 * sellers. Sales by hour count every till sale made, refunded or not. Unpaid balances and stock are as
 * they are now.
 */
export async function buildReport(input: unknown): Promise<ReportData> {
  const { from, to } = parseInput(reportSchema, input).input;
  const start = shopDayStart(from);
  const end = shopDayStart(nextDate(to));
  const days = (end.getTime() - start.getTime()) / 86_400_000;
  if (days < 1) throw fieldError('to', 'must be on or after the start date');
  if (days > MAX_REPORT_DAYS) throw fieldError('to', `a report covers at most ${MAX_REPORT_DAYS} days`);
  const inRange = { $gte: start, $lt: end };

  const [sales, refundedSales, printOrders, cancelled, collected, shifts, printOrdersTaken] = await Promise.all([
    SaleModel.find({ createdAt: inRange }, { total: 1, payments: 1, lines: 1, status: 1, createdAt: 1 }).lean(),
    SaleModel.find({ 'refund.refundedAt': inRange }, { total: 1, payments: 1, refund: 1 }).lean(),
    PrintOrderModel.find({ 'payments.paidAt': inRange }, { payments: 1 }).lean(),
    PrintOrderModel.find({ 'cancellation.cancelledAt': inRange }, { cancellation: 1 }).lean(),
    PrintOrderModel.find({ 'collected.at': inRange }, { total: 1, lines: 1, productName: 1 }).lean(),
    ShiftModel.find({ closedAt: inRange }).sort({ closedAt: 1 }).exec(),
    PrintOrderModel.countDocuments({ createdAt: inRange }),
  ]);

  const book = new Ledger(from, to);
  for (const sale of sales) book.add(sale.createdAt, 'till', sale.payments, 1, true);
  for (const sale of refundedSales) if (sale.refund) book.add(sale.refund.refundedAt, 'till', sale.payments, -1);
  for (const order of printOrders) {
    for (const payment of order.payments) if (payment.paidAt >= start && payment.paidAt < end) book.add(payment.paidAt, 'print', [payment], 1);
  }
  for (const order of cancelled) if (order.cancellation) book.add(order.cancellation.cancelledAt, 'print', order.cancellation.refunds, -1);

  const completed = sales.filter((sale) => sale.status === 'COMPLETED');
  const soldShirts = completed.flatMap((sale) => sale.lines);
  const collectedLines = collected.flatMap((order) => order.lines);
  const sold = [...soldShirts, ...collectedLines];
  const revenue = sold.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);
  const cost = sold.reduce((sum, line) => sum + line.costAtSale * line.quantity, 0);
  const shirtsSold = [...soldShirts, ...collectedLines.filter((line) => line.kind === 'SHIRT')].reduce(
    (sum, line) => sum + line.quantity,
    0,
  );
  const byProduct = new Map<string, number>();
  const count = (productName: string, quantity: number) => byProduct.set(productName, (byProduct.get(productName) ?? 0) + quantity);
  for (const line of soldShirts) count(line.productName, line.quantity);
  for (const order of collected) for (const line of order.lines) if (line.kind === 'SHIRT') count(order.productName, line.quantity);
  const byHour = new Map<number, number>();
  for (const sale of sales) byHour.set(shopHour(sale.createdAt), (byHour.get(shopHour(sale.createdAt)) ?? 0) + 1);

  return {
    from,
    to,
    money: book.totals(),
    days: book.dayRows(),
    byMethod: book.methodRows(),
    margin: { revenue, cost, profit: revenue - cost },
    shirtsSold,
    topSellers: [...byProduct]
      .map(([productName, quantity]) => ({ productName, quantity }))
      .sort((a, b) => b.quantity - a.quantity || a.productName.localeCompare(b.productName))
      .slice(0, TOP_SELLERS),
    byHour: [...byHour].map(([hour, salesCount]) => ({ hour, salesCount })).sort((a, b) => a.hour - b.hour),
    biggestSale: Math.max(0, ...completed.map((sale) => sale.total)),
    printOrdersTaken,
    unpaid: await unpaidBalances(),
    stock: await stockSummary(),
    shifts,
    cashDifference: shifts.reduce((sum, shift) => sum + (cashDifference(shift) ?? 0), 0),
  };
}

/** Money in and out, by day and by payment method. */
class Ledger {
  private readonly days = new Map<string, ReportDay>();
  private readonly methods = new Map<PaymentMethod, number>(PAYMENT_METHODS.map((method) => [method, 0]));
  private readonly money = { salesCount: 0, tillSales: 0, tillRefunds: 0, printPayments: 0, printRefunds: 0, total: 0 };

  constructor(from: string, to: string) {
    for (let date = from; date <= to; date = nextDate(date)) {
      this.days.set(date, { date, salesCount: 0, tillNet: 0, printNet: 0, total: 0 });
    }
  }

  add(at: Date, source: 'till' | 'print', payments: readonly PaymentRecord[], sign: 1 | -1, isSale = false): void {
    const amount = payments.reduce((sum, payment) => sum + payment.amount, 0) * sign;
    for (const payment of payments) this.methods.set(payment.method, (this.methods.get(payment.method) ?? 0) + payment.amount * sign);
    const day = this.days.get(shopDate(at));
    if (day) {
      day[source === 'till' ? 'tillNet' : 'printNet'] += amount;
      day.total += amount;
      if (isSale) day.salesCount += 1;
    }
    if (isSale) this.money.salesCount += 1;
    if (source === 'till') this.money[sign > 0 ? 'tillSales' : 'tillRefunds'] += Math.abs(amount);
    else this.money[sign > 0 ? 'printPayments' : 'printRefunds'] += Math.abs(amount);
    this.money.total += amount;
  }

  totals() {
    return { ...this.money };
  }

  dayRows(): ReportDay[] {
    return [...this.days.values()];
  }

  /** Only the methods that were used. */
  methodRows() {
    return [...this.methods].filter(([, amount]) => amount !== 0).map(([method, amount]) => ({ method, amount }));
  }
}

/** Open print orders that still owe money: all of them counted, the soonest due listed. */
async function unpaidBalances(): Promise<ReportData['unpaid']> {
  const owing: QueryFilter<PrintOrderDoc> = { status: 'OPEN', $expr: { $gt: ['$total', '$paid'] } };
  const [totals] = await PrintOrderModel.aggregate<{ count: number; total: number }>([
    { $match: { status: 'OPEN', $expr: { $gt: ['$total', '$paid'] } } },
    { $group: { _id: null, count: { $sum: 1 }, total: { $sum: { $subtract: ['$total', '$paid'] } } } },
  ]);
  const orders = await PrintOrderModel.find(owing).sort({ dueDate: 1, _id: 1 }).limit(UNPAID_LISTED).exec();
  return { count: totals?.count ?? 0, total: totals?.total ?? 0, orders };
}

/** Shirts of active products now: counts, how many sizes are low or out, and what the shelf is worth. */
async function stockSummary(): Promise<ReportData['stock']> {
  const products = await ProductModel.find({ active: true }, { price: 1, cost: 1, lowStockLevel: 1 }).lean();
  const byId = new Map(products.map((product) => [product._id.toString(), product]));
  const variants = await VariantModel.find({ productId: { $in: [...byId.keys()] } }, { productId: 1, onHand: 1, reserved: 1 }).lean();
  const stock = { onHand: 0, reserved: 0, available: 0, lowCount: 0, outCount: 0, costValue: 0, priceValue: 0 };
  for (const variant of variants) {
    const product = byId.get(variant.productId.toString());
    if (!product) continue;
    const available = variant.onHand - variant.reserved;
    stock.onHand += variant.onHand;
    stock.reserved += variant.reserved;
    stock.available += available;
    if (available <= 0) stock.outCount += 1;
    else if (available <= product.lowStockLevel) stock.lowCount += 1;
    stock.costValue += variant.onHand * product.cost;
    stock.priceValue += variant.onHand * product.price;
  }
  return stock;
}
