import DataLoader from 'dataloader';
import { CategoryModel, ProductModel, type CategoryDoc, type ProductDoc } from '../modules/catalogue/model.ts';
import { CustomerModel, type CustomerDoc } from '../modules/customers/model.ts';
import { balancesOwed } from '../modules/print-orders/service.ts';
import { salesByCashier, type SalesTotals } from '../modules/sales/service.ts';
import { startOfShopMonth } from '../lib/time/shop-time.ts';
import { VariantModel, type VariantDoc } from '../modules/stock/model.ts';

/** Loads documents by id in one query; a missing id gives null. */
function byIdLoader<T extends { id: string }>(find: (ids: readonly string[]) => Promise<T[]>) {
  return new DataLoader<string, T | null>(async (ids) => {
    const docs = await find(ids);
    const byId = new Map(docs.map((doc) => [doc.id, doc]));
    return ids.map((id) => byId.get(id) ?? null);
  });
}

/** Batches lookups made while resolving one request, so a list of 100 rows costs one query, not 100. */
export function createLoaders() {
  return {
    category: byIdLoader<CategoryDoc>((ids) => CategoryModel.find({ _id: { $in: ids } }).exec()),
    product: byIdLoader<ProductDoc>((ids) => ProductModel.find({ _id: { $in: ids } }).exec()),
    customer: byIdLoader<CustomerDoc>((ids) => CustomerModel.find({ _id: { $in: ids } }).exec()),
    variant: byIdLoader<VariantDoc>((ids) => VariantModel.find({ _id: { $in: ids } }).exec()),
    /** What each customer owes on open print orders; 0 when nothing. */
    balanceOwed: new DataLoader<string, number>(async (ids) => {
      const owed = await balancesOwed(ids);
      return ids.map((id) => owed.get(id) ?? 0);
    }),
    /** Each staff member's sales since the 1st of this month; zero when none. */
    salesThisMonth: new DataLoader<string, SalesTotals>(async (ids) => {
      const sales = await salesByCashier(ids, startOfShopMonth());
      return ids.map((id) => sales.get(id) ?? { count: 0, total: 0 });
    }),
  };
}

export type Loaders = ReturnType<typeof createLoaders>;
