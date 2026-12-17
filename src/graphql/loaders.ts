import DataLoader from 'dataloader';
import { ProductModel, type ProductDoc } from '../modules/catalogue/model.ts';
import { CustomerModel, type CustomerDoc } from '../modules/customers/model.ts';
import { VariantModel, type VariantDoc } from '../modules/stock/model.ts';

/** Batches lookups made while resolving one request, so a list of 100 rows costs one query, not 100. */
/** Loads documents by id in one query; a missing id gives null. */
function byIdLoader<T extends { id: string }>(find: (ids: readonly string[]) => Promise<T[]>) {
  return new DataLoader<string, T | null>(async (ids) => {
    const docs = await find(ids);
    const byId = new Map(docs.map((doc) => [doc.id, doc]));
    return ids.map((id) => byId.get(id) ?? null);
  });
}

export function createLoaders() {
  return {
    product: byIdLoader<ProductDoc>((ids) => ProductModel.find({ _id: { $in: ids } }).exec()),
    customer: byIdLoader<CustomerDoc>((ids) => CustomerModel.find({ _id: { $in: ids } }).exec()),
    variant: byIdLoader<VariantDoc>((ids) => VariantModel.find({ _id: { $in: ids } }).exec()),
  };
}

export type Loaders = ReturnType<typeof createLoaders>;
