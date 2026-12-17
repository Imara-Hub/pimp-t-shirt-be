import type { GraphQLResolveInfo, GraphQLScalarType, GraphQLScalarTypeConfig } from 'graphql';
import type { UserDoc } from '../modules/users/model.ts';
import type { AuditLogDoc } from '../modules/audit/model.ts';
import type { ProductDoc, PrintPriceDoc } from '../modules/catalogue/model.ts';
import type { VariantDoc, StockMovementDoc } from '../modules/stock/model.ts';
import type { ShiftDoc } from '../modules/shifts/model.ts';
import type { SaleDoc, SaleLineRecord } from '../modules/sales/model.ts';
import type { CustomerDoc } from '../modules/customers/model.ts';
import type { GraphQLContext } from '../graphql/context.ts';
export type Maybe<T> = T | null;
export type InputMaybe<T> = Maybe<T>;
export type Omit<T, K extends keyof T> = Pick<T, Exclude<keyof T, K>>;
export type RequireFields<T, K extends keyof T> = Omit<T, K> & { [P in K]-?: NonNullable<T[P]> };
/** All built-in and custom scalars, mapped to their actual values */
export type Scalars = {
  ID: { input: string; output: string; }
  String: { input: string; output: string; }
  Boolean: { input: boolean; output: boolean; }
  Int: { input: number; output: number; }
  Float: { input: number; output: number; }
  /** ISO-8601 date-time string, e.g. 2026-12-15T09:30:00.000Z */
  DateTime: { input: Date; output: Date; }
  /** Whole TZS, e.g. 15000. Holds totals far beyond Int's 2.1 billion. */
  Money: { input: number; output: number; }
};

export type AdjustStockInput = {
  /** Why, 3 to 200 characters. Kept in the audit log. */
  note: Scalars['String']['input'];
  /** ADJUST: the change, + or −. SPOILAGE: how many shirts were spoiled (positive). */
  quantity: Scalars['Int']['input'];
  reason: StockAdjustReason;
  variantId: Scalars['ID']['input'];
};

export type AuditAction =
  /** The design fee or rush fee changed. */
  | 'PRICING_UPDATED'
  /** A DTF print price or cost was set. */
  | 'PRINT_PRICE_SET'
  | 'PRODUCT_CREATED'
  | 'PRODUCT_UPDATED'
  /** A sale was refunded in full. The reason says why. */
  | 'SALE_REFUNDED'
  /** Stock was corrected after a count. The reason holds the note. */
  | 'STOCK_ADJUSTED'
  /** Stock arrived. One entry per delivery; each change is a SKU going from its old to its new count. */
  | 'STOCK_RECEIVED'
  /** Damaged stock was written off. The reason holds the note. */
  | 'STOCK_SPOILED'
  | 'USER_CREATED'
  | 'USER_DEACTIVATED'
  /** The account was locked after too many wrong PINs. */
  | 'USER_LOCKED'
  | 'USER_UPDATED';

/** One field's change. Values are shown as text; a PIN change shows only `changed`. */
export type AuditChange = {
  __typename?: 'AuditChange';
  field: Scalars['String']['output'];
  from?: Maybe<Scalars['String']['output']>;
  to?: Maybe<Scalars['String']['output']>;
};

export type AuditEntityType =
  | 'PRICING'
  | 'PRINT_PRICE'
  | 'PRODUCT'
  | 'SALE'
  | 'USER'
  /** One size and colour of a product. */
  | 'VARIANT';

export type AuditLogEntry = {
  __typename?: 'AuditLogEntry';
  action: AuditAction;
  /** Null when the system made the change. */
  actorId?: Maybe<Scalars['ID']['output']>;
  /** The actor's name at the time, or SYSTEM. */
  actorName: Scalars['String']['output'];
  changes: Array<AuditChange>;
  createdAt: Scalars['DateTime']['output'];
  entityId: Scalars['ID']['output'];
  entityType: AuditEntityType;
  id: Scalars['ID']['output'];
  reason?: Maybe<Scalars['String']['output']>;
};

export type AuditLogFilter = {
  action?: InputMaybe<AuditAction>;
  actorId?: InputMaybe<Scalars['ID']['input']>;
  entityId?: InputMaybe<Scalars['ID']['input']>;
  entityType?: InputMaybe<AuditEntityType>;
  /** Inclusive. */
  from?: InputMaybe<Scalars['DateTime']['input']>;
  /** Exclusive. */
  to?: InputMaybe<Scalars['DateTime']['input']>;
};

export type AuditLogPage = {
  __typename?: 'AuditLogPage';
  /** Newest first. */
  items: Array<AuditLogEntry>;
  /** Pass as `after` to get the next page; null on the last page. */
  nextCursor?: Maybe<Scalars['ID']['output']>;
};

export type AuthPayload = {
  __typename?: 'AuthPayload';
  expiresAt: Scalars['DateTime']['output'];
  /** Send as `Authorization: Bearer <token>`. Valid for 12 hours. */
  token: Scalars['String']['output'];
  user: User;
};

export type CloseShiftInput = {
  /** The cash actually in the drawer. */
  countedCash: Scalars['Money']['input'];
  /** Up to 200 characters, e.g. why the cash is short. */
  note?: InputMaybe<Scalars['String']['input']>;
};

export type CreateCustomerInput = {
  name: Scalars['String']['input'];
  /** At most 200 characters. */
  note?: InputMaybe<Scalars['String']['input']>;
  /** Tanzanian mobile number, e.g. 0712345678. */
  phone: Scalars['String']['input'];
};

export type CreateProductInput = {
  cost: Scalars['Money']['input'];
  lowStockLevel: Scalars['Int']['input'];
  name: Scalars['String']['input'];
  price: Scalars['Money']['input'];
  type: ProductType;
};

export type CreateSaleInput = {
  /** A new random id (e.g. a UUID) for each sale the till sends. Sending it again returns the same sale instead of selling twice. */
  clientRequestId: Scalars['String']['input'];
  customerId?: InputMaybe<Scalars['ID']['input']>;
  lines: Array<SaleLineInput>;
  /** Must add up exactly to the total. Split across methods as the customer paid. */
  payments: Array<PaymentInput>;
};

export type CreateUserInput = {
  name: Scalars['String']['input'];
  /** Tanzanian mobile number, e.g. 0712345678. */
  phone: Scalars['String']['input'];
  /** 4 or 6 digits. */
  pin: Scalars['String']['input'];
  role: Role;
};

/** Someone who buys or orders prints. There is no credit: a customer is only a name and a way to reach them. */
export type Customer = {
  __typename?: 'Customer';
  createdAt: Scalars['DateTime']['output'];
  id: Scalars['ID']['output'];
  name: Scalars['String']['output'];
  note?: Maybe<Scalars['String']['output']>;
  /** Normalised to +255XXXXXXXXX. Unique: one customer per number. */
  phone: Scalars['String']['output'];
  updatedAt: Scalars['DateTime']['output'];
};

export type CustomerPage = {
  __typename?: 'CustomerPage';
  items: Array<Customer>;
  /** Pass as `after` for the next page; null on the last page. */
  nextCursor?: Maybe<Scalars['ID']['output']>;
};

export type DbStatus =
  | 'DOWN'
  | 'UP';

export type Health = {
  __typename?: 'Health';
  db: DbStatus;
  status: Scalars['String']['output'];
  time: Scalars['DateTime']['output'];
  uptimeSeconds: Scalars['Int']['output'];
};

export type LoginInput = {
  /** Tanzanian mobile number, e.g. 0712345678. */
  phone: Scalars['String']['input'];
  pin: Scalars['String']['input'];
};

export type Mutation = {
  __typename?: 'Mutation';
  /** Owner or Manager. Fails with INSUFFICIENT_STOCK if it would take more than is available. */
  adjustStock: Variant;
  /** Ends a shift with the counted cash. Your own; Owner and Manager can close anyone's forgotten shift. */
  closeShift: Shift;
  /** Owner, Manager and Cashier. A phone already on file is refused with the customer it belongs to. */
  createCustomer: Customer;
  /** Owner or Manager. */
  createProduct: Product;
  /** Needs your open shift (NO_OPEN_SHIFT otherwise). Prices come from the catalogue; INSUFFICIENT_STOCK if a shirt ran out. */
  createSale: Sale;
  /** Owner only. */
  createUser: User;
  /** Owner only. The user can no longer log in; their current token stops working at once. */
  deactivateUser: User;
  /** Public. 5 wrong PINs lock the account for 15 minutes. */
  login: AuthPayload;
  /** Starts your shift. Refused if you already have one open. */
  openShift: Shift;
  /** Owner or Manager. Creates the size and colour on its first delivery. Returns the received variants, S to XXXL. */
  receiveStock: Array<Variant>;
  /** Owner and Manager. Whole sale: stock goes back and the money is paid out of your open shift by the same methods. */
  refundSale: Sale;
  /** Owner or Manager. Creates or replaces the price for one print size and number of sides. */
  setPrintPrice: PrintPrice;
  /** Public, and works only once: creates the first Owner while the shop has no accounts, and logs them in. */
  signUpOwner: AuthPayload;
  /** Owner, Manager and Cashier. */
  updateCustomer: Customer;
  /** Owner or Manager. */
  updatePricingSettings: PricingSettings;
  /** Owner or Manager. Set `active: false` to stop selling a product; it is never deleted. */
  updateProduct: Product;
  /** Owner only. */
  updateUser: User;
};


export type MutationAdjustStockArgs = {
  input: AdjustStockInput;
};


export type MutationCloseShiftArgs = {
  id: Scalars['ID']['input'];
  input: CloseShiftInput;
};


export type MutationCreateCustomerArgs = {
  input: CreateCustomerInput;
};


export type MutationCreateProductArgs = {
  input: CreateProductInput;
};


export type MutationCreateSaleArgs = {
  input: CreateSaleInput;
};


export type MutationCreateUserArgs = {
  input: CreateUserInput;
};


export type MutationDeactivateUserArgs = {
  id: Scalars['ID']['input'];
};


export type MutationLoginArgs = {
  input: LoginInput;
};


export type MutationOpenShiftArgs = {
  input: OpenShiftInput;
};


export type MutationReceiveStockArgs = {
  input: ReceiveStockInput;
};


export type MutationRefundSaleArgs = {
  id: Scalars['ID']['input'];
  input: RefundSaleInput;
};


export type MutationSetPrintPriceArgs = {
  input: SetPrintPriceInput;
};


export type MutationSignUpOwnerArgs = {
  input: SignUpOwnerInput;
};


export type MutationUpdateCustomerArgs = {
  id: Scalars['ID']['input'];
  input: UpdateCustomerInput;
};


export type MutationUpdatePricingSettingsArgs = {
  input: UpdatePricingSettingsInput;
};


export type MutationUpdateProductArgs = {
  id: Scalars['ID']['input'];
  input: UpdateProductInput;
};


export type MutationUpdateUserArgs = {
  id: Scalars['ID']['input'];
  input: UpdateUserInput;
};

export type OpenShiftInput = {
  openingFloat: Scalars['Money']['input'];
};

export type Payment = {
  __typename?: 'Payment';
  amount: Scalars['Money']['output'];
  method: PaymentMethod;
  /** Mobile money or bank transaction id. Always null for cash. */
  reference?: Maybe<Scalars['String']['output']>;
};

export type PaymentInput = {
  amount: Scalars['Money']['input'];
  method: PaymentMethod;
  /** Transaction id for mobile money or bank; ignored for cash. Up to 40 characters. */
  reference?: InputMaybe<Scalars['String']['input']>;
};

export type PaymentMethod =
  | 'AIRTEL_MONEY'
  | 'BANK'
  | 'CASH'
  | 'HALOPESA'
  | 'MIXX_BY_YAS'
  | 'MPESA';

export type PaymentTotal = {
  __typename?: 'PaymentTotal';
  /** Can be negative: refunds paid out in a shift are taken off it. */
  amount: Scalars['Money']['output'];
  method: PaymentMethod;
};

/** Fixed fees, in TZS. Both are 0 until set. */
export type PricingSettings = {
  __typename?: 'PricingSettings';
  /** Added once to every print order. */
  designFee: Scalars['Money']['output'];
  /** Added once to a rush print order. */
  rushFee: Scalars['Money']['output'];
};

/** DTF print price per shirt for one print size and number of sides. Amounts are TZS. */
export type PrintPrice = {
  __typename?: 'PrintPrice';
  /** What the print costs the shop (film, powder, ink). Owner and Manager only; null for other roles. */
  cost?: Maybe<Scalars['Money']['output']>;
  id: Scalars['ID']['output'];
  price: Scalars['Money']['output'];
  printSize: PrintSize;
  /** 1 (one side) or 2 (front and back). */
  sides: Scalars['Int']['output'];
  updatedAt: Scalars['DateTime']['output'];
};

export type PrintSize =
  | 'A3'
  | 'A4'
  | 'A5'
  | 'A6';

/** A plain t-shirt the shop sells. Every size and colour sells at the same price. Amounts are TZS. */
export type Product = {
  __typename?: 'Product';
  active: Scalars['Boolean']['output'];
  /** Generated, e.g. RN1. Starts the SKU of each size and colour. */
  code: Scalars['String']['output'];
  /** What one shirt costs the shop. Owner and Manager only; null for other roles. */
  cost?: Maybe<Scalars['Money']['output']>;
  createdAt: Scalars['DateTime']['output'];
  id: Scalars['ID']['output'];
  /** Stock at or below this shows as low. */
  lowStockLevel: Scalars['Int']['output'];
  name: Scalars['String']['output'];
  /** Selling price per shirt. */
  price: Scalars['Money']['output'];
  type: ProductType;
  updatedAt: Scalars['DateTime']['output'];
};

export type ProductType =
  | 'POLO'
  | 'ROUND_NECK'
  | 'V_NECK';

export type Query = {
  __typename?: 'Query';
  /** Owner only. `first` is 1 to 200. */
  auditLog: AuditLogPage;
  /** Owner, Manager and Cashier. */
  customer: Customer;
  /** Newest first. `search` matches the name, or the phone however it is typed (0712…, 712…, +255712…). Owner, Manager and Cashier. */
  customers: CustomerPage;
  /** Public liveness check. No login required. */
  health: Health;
  /** Sizes and colours of active products at or below their low-stock level, emptiest first. */
  lowStock: Array<Variant>;
  /** The logged-in user. */
  me: User;
  /** Your open shift, or null. Owner, Manager and Cashier. */
  myShift?: Maybe<Shift>;
  pricingSettings: PricingSettings;
  /** Every print price that has been set, by print size then sides. */
  printPrices: Array<PrintPrice>;
  product: Product;
  /** Products by name, active only unless includeInactive. `search` matches the name or code. */
  products: Array<Product>;
  /** Owner and Manager: any sale. Cashier: their own. */
  sale: Sale;
  /** Newest first. Owner and Manager see every sale; a Cashier sees their own. */
  sales: SalePage;
  /** Public. */
  setupStatus: SetupStatus;
  /** Owner and Manager: any shift. Cashier: their own. */
  shift: Shift;
  /** Newest first. Owner and Manager see everyone's; a Cashier sees their own. */
  shifts: ShiftPage;
  /** Stock per size and colour, by product code, colour, then size. `search` matches the SKU or colour. */
  stock: Array<Variant>;
  /** Owner or Manager. `first` is 1 to 200. */
  stockMovements: StockMovementPage;
  /** All staff accounts, active first, then by name. Owner only. */
  users: Array<User>;
};


export type QueryAuditLogArgs = {
  after?: InputMaybe<Scalars['ID']['input']>;
  filter?: InputMaybe<AuditLogFilter>;
  first?: InputMaybe<Scalars['Int']['input']>;
};


export type QueryCustomerArgs = {
  id: Scalars['ID']['input'];
};


export type QueryCustomersArgs = {
  after?: InputMaybe<Scalars['ID']['input']>;
  first?: Scalars['Int']['input'];
  search?: InputMaybe<Scalars['String']['input']>;
};


export type QueryProductArgs = {
  id: Scalars['ID']['input'];
};


export type QueryProductsArgs = {
  includeInactive?: InputMaybe<Scalars['Boolean']['input']>;
  search?: InputMaybe<Scalars['String']['input']>;
  type?: InputMaybe<ProductType>;
};


export type QuerySaleArgs = {
  id: Scalars['ID']['input'];
};


export type QuerySalesArgs = {
  after?: InputMaybe<Scalars['ID']['input']>;
  filter?: InputMaybe<SaleFilter>;
  first?: Scalars['Int']['input'];
};


export type QueryShiftArgs = {
  id: Scalars['ID']['input'];
};


export type QueryShiftsArgs = {
  after?: InputMaybe<Scalars['ID']['input']>;
  filter?: InputMaybe<ShiftFilter>;
  first?: Scalars['Int']['input'];
};


export type QueryStockArgs = {
  productId?: InputMaybe<Scalars['ID']['input']>;
  search?: InputMaybe<Scalars['String']['input']>;
};


export type QueryStockMovementsArgs = {
  after?: InputMaybe<Scalars['ID']['input']>;
  filter?: InputMaybe<StockMovementFilter>;
  first?: InputMaybe<Scalars['Int']['input']>;
};

/** A delivery of one colour of one product. Typing the colour differently later still finds it: 'navy blue' = 'Navy Blue'. */
export type ReceiveStockInput = {
  colour: Scalars['String']['input'];
  note?: InputMaybe<Scalars['String']['input']>;
  productId: Scalars['ID']['input'];
  /** Each size at most once. */
  quantities: Array<SizeQuantityInput>;
};

export type RefundSaleInput = {
  /** Why, 3 to 200 characters. */
  reason: Scalars['String']['input'];
};

export type Role =
  | 'CASHIER'
  | 'MANAGER'
  | 'OWNER'
  | 'PRINT_OPERATOR';

/** Shirts sold off the shelf at the till. */
export type Sale = {
  __typename?: 'Sale';
  cashierName: Scalars['String']['output'];
  createdAt: Scalars['DateTime']['output'];
  customer?: Maybe<Customer>;
  id: Scalars['ID']['output'];
  lines: Array<SaleLine>;
  /** S-000001, S-000002… */
  number: Scalars['String']['output'];
  payments: Array<Payment>;
  /** Set once the sale is refunded. */
  refund?: Maybe<SaleRefund>;
  status: SaleStatus;
  total: Scalars['Money']['output'];
};

export type SaleFilter = {
  /** Owner and Manager only; a Cashier always sees their own. */
  cashierId?: InputMaybe<Scalars['ID']['input']>;
  /** From this moment (inclusive). */
  from?: InputMaybe<Scalars['DateTime']['input']>;
  shiftId?: InputMaybe<Scalars['ID']['input']>;
  status?: InputMaybe<SaleStatus>;
  /** Up to this moment (exclusive). */
  to?: InputMaybe<Scalars['DateTime']['input']>;
};

/** A line as it was sold. Names and prices are kept as they were then, even if the catalogue changes later. */
export type SaleLine = {
  __typename?: 'SaleLine';
  colour: Scalars['String']['output'];
  /** What one shirt cost the shop then. Owner and Manager only; null for others. */
  costAtSale?: Maybe<Scalars['Money']['output']>;
  /** unitPrice × quantity. */
  lineTotal: Scalars['Money']['output'];
  productName: Scalars['String']['output'];
  quantity: Scalars['Int']['output'];
  size: Size;
  sku: Scalars['String']['output'];
  unitPrice: Scalars['Money']['output'];
};

export type SaleLineInput = {
  quantity: Scalars['Int']['input'];
  variantId: Scalars['ID']['input'];
};

export type SalePage = {
  __typename?: 'SalePage';
  items: Array<Sale>;
  nextCursor?: Maybe<Scalars['ID']['output']>;
};

export type SaleRefund = {
  __typename?: 'SaleRefund';
  actorName: Scalars['String']['output'];
  reason: Scalars['String']['output'];
  refundedAt: Scalars['DateTime']['output'];
};

export type SaleStatus =
  | 'COMPLETED'
  | 'REFUNDED';

export type SetPrintPriceInput = {
  cost: Scalars['Money']['input'];
  price: Scalars['Money']['input'];
  printSize: PrintSize;
  sides: Scalars['Int']['input'];
};

export type SetupStatus = {
  __typename?: 'SetupStatus';
  /** True until the first account exists: show sign-up instead of login. */
  needsSetup: Scalars['Boolean']['output'];
};

/** One person's time at the till, from the cash they started with to the cash they counted at the end. */
export type Shift = {
  __typename?: 'Shift';
  /** countedCash − expectedCash: above 0 the drawer has extra, below 0 it is short. Null while open. */
  cashDifference?: Maybe<Scalars['Money']['output']>;
  closedAt?: Maybe<Scalars['DateTime']['output']>;
  closedByName?: Maybe<Scalars['String']['output']>;
  countedCash?: Maybe<Scalars['Money']['output']>;
  /** Opening float plus cash taken, less cash refunded. Fixed when the shift closes. */
  expectedCash: Scalars['Money']['output'];
  id: Scalars['ID']['output'];
  note?: Maybe<Scalars['String']['output']>;
  openedAt: Scalars['DateTime']['output'];
  /** Cash in the drawer at the start. */
  openingFloat: Scalars['Money']['output'];
  refundsCount: Scalars['Int']['output'];
  salesCount: Scalars['Int']['output'];
  status: ShiftStatus;
  /** Money taken less refunds paid out, for every method in the usual order. */
  takings: Array<PaymentTotal>;
  userName: Scalars['String']['output'];
};

export type ShiftFilter = {
  status?: InputMaybe<ShiftStatus>;
  /** Owner and Manager only; others always see their own. */
  userId?: InputMaybe<Scalars['ID']['input']>;
};

export type ShiftPage = {
  __typename?: 'ShiftPage';
  items: Array<Shift>;
  nextCursor?: Maybe<Scalars['ID']['output']>;
};

export type ShiftStatus =
  | 'CLOSED'
  | 'OPEN';

export type SignUpOwnerInput = {
  name: Scalars['String']['input'];
  /** Tanzanian mobile number, e.g. 0712345678. */
  phone: Scalars['String']['input'];
  /** 4 or 6 digits. */
  pin: Scalars['String']['input'];
};

export type Size =
  | 'L'
  | 'M'
  | 'S'
  | 'XL'
  | 'XXL'
  | 'XXXL';

export type SizeQuantityInput = {
  /** 1 to 10000. */
  quantity: Scalars['Int']['input'];
  size: Size;
};

/** The reasons a person can choose when correcting stock by hand. */
export type StockAdjustReason =
  | 'ADJUST'
  | 'SPOILAGE';

/** One change to one variant's stock. */
export type StockMovement = {
  __typename?: 'StockMovement';
  /** Who made the change, by name at the time. */
  actorName: Scalars['String']['output'];
  createdAt: Scalars['DateTime']['output'];
  id: Scalars['ID']['output'];
  note?: Maybe<Scalars['String']['output']>;
  onHandAfter: Scalars['Int']['output'];
  /** Signed change: to onHand, or to reserved for RESERVE and RELEASE. */
  quantity: Scalars['Int']['output'];
  reason: StockReason;
  reservedAfter: Scalars['Int']['output'];
  sku: Scalars['String']['output'];
  variant: Variant;
};

export type StockMovementFilter = {
  productId?: InputMaybe<Scalars['ID']['input']>;
  reason?: InputMaybe<StockReason>;
  variantId?: InputMaybe<Scalars['ID']['input']>;
};

export type StockMovementPage = {
  __typename?: 'StockMovementPage';
  /** Newest first. */
  items: Array<StockMovement>;
  /** Pass as `after` to get the next page; null on the last page. */
  nextCursor?: Maybe<Scalars['ID']['output']>;
};

/** Why stock changed. */
export type StockReason =
  /** Corrected after a count, up or down. */
  | 'ADJUST'
  /** A delivery arrived. */
  | 'RECEIVE'
  /** A hold was freed. */
  | 'RELEASE'
  /** Held for a print order; still on the shelf. */
  | 'RESERVE'
  /** A customer brought shirts back. */
  | 'RETURN'
  /** Sold at the till. */
  | 'SALE'
  /** Damaged shirts written off. */
  | 'SPOILAGE';

/** Only the fields you send are changed. An empty note clears it. */
export type UpdateCustomerInput = {
  name?: InputMaybe<Scalars['String']['input']>;
  note?: InputMaybe<Scalars['String']['input']>;
  phone?: InputMaybe<Scalars['String']['input']>;
};

/** Only the fees you send are changed. */
export type UpdatePricingSettingsInput = {
  designFee?: InputMaybe<Scalars['Money']['input']>;
  rushFee?: InputMaybe<Scalars['Money']['input']>;
};

/** Only the fields you send are changed. The type cannot change, because the code is built from it. */
export type UpdateProductInput = {
  active?: InputMaybe<Scalars['Boolean']['input']>;
  cost?: InputMaybe<Scalars['Money']['input']>;
  lowStockLevel?: InputMaybe<Scalars['Int']['input']>;
  name?: InputMaybe<Scalars['String']['input']>;
  price?: InputMaybe<Scalars['Money']['input']>;
};

/** Only the fields you send are changed. Setting a new PIN also unlocks the account and logs the user out of every device. */
export type UpdateUserInput = {
  active?: InputMaybe<Scalars['Boolean']['input']>;
  name?: InputMaybe<Scalars['String']['input']>;
  phone?: InputMaybe<Scalars['String']['input']>;
  pin?: InputMaybe<Scalars['String']['input']>;
  role?: InputMaybe<Role>;
};

/** A staff account. The PIN is never exposed. */
export type User = {
  __typename?: 'User';
  active: Scalars['Boolean']['output'];
  createdAt: Scalars['DateTime']['output'];
  id: Scalars['ID']['output'];
  name: Scalars['String']['output'];
  /** Normalised to +255XXXXXXXXX. */
  phone: Scalars['String']['output'];
  role: Role;
  updatedAt: Scalars['DateTime']['output'];
};

/** One size and colour of a product, and how many the shop has. */
export type Variant = {
  __typename?: 'Variant';
  /** onHand minus reserved: what can still be sold. */
  available: Scalars['Int']['output'];
  /** As first received, e.g. Navy blue. */
  colour: Scalars['String']['output'];
  id: Scalars['ID']['output'];
  /** True when available is at or below the product's low-stock level. */
  low: Scalars['Boolean']['output'];
  /** Shirts physically in the shop. */
  onHand: Scalars['Int']['output'];
  product: Product;
  /** Of those, held for print orders. */
  reserved: Scalars['Int']['output'];
  size: Size;
  /** Product code, colour and size, e.g. RN1-NAVY-BLUE-M. */
  sku: Scalars['String']['output'];
};



export type ResolverTypeWrapper<T> = Promise<T> | T;


export type ResolverWithResolve<TResult, TParent, TContext, TArgs> = {
  resolve: ResolverFn<TResult, TParent, TContext, TArgs>;
};
export type Resolver<TResult, TParent = Record<PropertyKey, never>, TContext = Record<PropertyKey, never>, TArgs = Record<PropertyKey, never>> = ResolverFn<TResult, TParent, TContext, TArgs> | ResolverWithResolve<TResult, TParent, TContext, TArgs>;

export type ResolverFn<TResult, TParent, TContext, TArgs> = (
  parent: TParent,
  args: TArgs,
  context: TContext,
  info: GraphQLResolveInfo
) => Promise<TResult> | TResult;

export type SubscriptionSubscribeFn<TResult, TParent, TContext, TArgs> = (
  parent: TParent,
  args: TArgs,
  context: TContext,
  info: GraphQLResolveInfo
) => AsyncIterable<TResult> | Promise<AsyncIterable<TResult>>;

export type SubscriptionResolveFn<TResult, TParent, TContext, TArgs> = (
  parent: TParent,
  args: TArgs,
  context: TContext,
  info: GraphQLResolveInfo
) => TResult | Promise<TResult>;

export interface SubscriptionSubscriberObject<TResult, TKey extends string, TParent, TContext, TArgs> {
  subscribe: SubscriptionSubscribeFn<{ [key in TKey]: TResult }, TParent, TContext, TArgs>;
  resolve?: SubscriptionResolveFn<TResult, { [key in TKey]: TResult }, TContext, TArgs>;
}

export interface SubscriptionResolverObject<TResult, TParent, TContext, TArgs> {
  subscribe: SubscriptionSubscribeFn<any, TParent, TContext, TArgs>;
  resolve: SubscriptionResolveFn<TResult, any, TContext, TArgs>;
}

export type SubscriptionObject<TResult, TKey extends string, TParent, TContext, TArgs> =
  | SubscriptionSubscriberObject<TResult, TKey, TParent, TContext, TArgs>
  | SubscriptionResolverObject<TResult, TParent, TContext, TArgs>;

export type SubscriptionResolver<TResult, TKey extends string, TParent = Record<PropertyKey, never>, TContext = Record<PropertyKey, never>, TArgs = Record<PropertyKey, never>> =
  | ((...args: any[]) => SubscriptionObject<TResult, TKey, TParent, TContext, TArgs>)
  | SubscriptionObject<TResult, TKey, TParent, TContext, TArgs>;

export type TypeResolveFn<TTypes, TParent = Record<PropertyKey, never>, TContext = Record<PropertyKey, never>> = (
  parent: TParent,
  context: TContext,
  info: GraphQLResolveInfo
) => Maybe<TTypes> | Promise<Maybe<TTypes>>;

export type IsTypeOfResolverFn<T = Record<PropertyKey, never>, TContext = Record<PropertyKey, never>> = (obj: T, context: TContext, info: GraphQLResolveInfo) => boolean | Promise<boolean>;

export type NextResolverFn<T> = () => Promise<T>;

export type DirectiveResolverFn<TResult = Record<PropertyKey, never>, TParent = Record<PropertyKey, never>, TContext = Record<PropertyKey, never>, TArgs = Record<PropertyKey, never>> = (
  next: NextResolverFn<TResult>,
  parent: TParent,
  args: TArgs,
  context: TContext,
  info: GraphQLResolveInfo
) => TResult | Promise<TResult>;





/** Mapping between all available schema types and the resolvers types */
export type ResolversTypes = {
  AdjustStockInput: AdjustStockInput;
  AuditAction: AuditAction;
  AuditChange: ResolverTypeWrapper<AuditChange>;
  AuditEntityType: AuditEntityType;
  AuditLogEntry: ResolverTypeWrapper<AuditLogDoc>;
  AuditLogFilter: AuditLogFilter;
  AuditLogPage: ResolverTypeWrapper<Omit<AuditLogPage, 'items'> & { items: Array<ResolversTypes['AuditLogEntry']> }>;
  AuthPayload: ResolverTypeWrapper<Omit<AuthPayload, 'user'> & { user: ResolversTypes['User'] }>;
  Boolean: ResolverTypeWrapper<Scalars['Boolean']['output']>;
  CloseShiftInput: CloseShiftInput;
  CreateCustomerInput: CreateCustomerInput;
  CreateProductInput: CreateProductInput;
  CreateSaleInput: CreateSaleInput;
  CreateUserInput: CreateUserInput;
  Customer: ResolverTypeWrapper<CustomerDoc>;
  CustomerPage: ResolverTypeWrapper<Omit<CustomerPage, 'items'> & { items: Array<ResolversTypes['Customer']> }>;
  DateTime: ResolverTypeWrapper<Scalars['DateTime']['output']>;
  DbStatus: DbStatus;
  Health: ResolverTypeWrapper<Health>;
  ID: ResolverTypeWrapper<Scalars['ID']['output']>;
  Int: ResolverTypeWrapper<Scalars['Int']['output']>;
  LoginInput: LoginInput;
  Money: ResolverTypeWrapper<Scalars['Money']['output']>;
  Mutation: ResolverTypeWrapper<Record<PropertyKey, never>>;
  OpenShiftInput: OpenShiftInput;
  Payment: ResolverTypeWrapper<Payment>;
  PaymentInput: PaymentInput;
  PaymentMethod: PaymentMethod;
  PaymentTotal: ResolverTypeWrapper<PaymentTotal>;
  PricingSettings: ResolverTypeWrapper<PricingSettings>;
  PrintPrice: ResolverTypeWrapper<PrintPriceDoc>;
  PrintSize: PrintSize;
  Product: ResolverTypeWrapper<ProductDoc>;
  ProductType: ProductType;
  Query: ResolverTypeWrapper<Record<PropertyKey, never>>;
  ReceiveStockInput: ReceiveStockInput;
  RefundSaleInput: RefundSaleInput;
  Role: Role;
  Sale: ResolverTypeWrapper<SaleDoc>;
  SaleFilter: SaleFilter;
  SaleLine: ResolverTypeWrapper<SaleLineRecord>;
  SaleLineInput: SaleLineInput;
  SalePage: ResolverTypeWrapper<Omit<SalePage, 'items'> & { items: Array<ResolversTypes['Sale']> }>;
  SaleRefund: ResolverTypeWrapper<SaleRefund>;
  SaleStatus: SaleStatus;
  SetPrintPriceInput: SetPrintPriceInput;
  SetupStatus: ResolverTypeWrapper<SetupStatus>;
  Shift: ResolverTypeWrapper<ShiftDoc>;
  ShiftFilter: ShiftFilter;
  ShiftPage: ResolverTypeWrapper<Omit<ShiftPage, 'items'> & { items: Array<ResolversTypes['Shift']> }>;
  ShiftStatus: ShiftStatus;
  SignUpOwnerInput: SignUpOwnerInput;
  Size: Size;
  SizeQuantityInput: SizeQuantityInput;
  StockAdjustReason: StockAdjustReason;
  StockMovement: ResolverTypeWrapper<StockMovementDoc>;
  StockMovementFilter: StockMovementFilter;
  StockMovementPage: ResolverTypeWrapper<Omit<StockMovementPage, 'items'> & { items: Array<ResolversTypes['StockMovement']> }>;
  StockReason: StockReason;
  String: ResolverTypeWrapper<Scalars['String']['output']>;
  UpdateCustomerInput: UpdateCustomerInput;
  UpdatePricingSettingsInput: UpdatePricingSettingsInput;
  UpdateProductInput: UpdateProductInput;
  UpdateUserInput: UpdateUserInput;
  User: ResolverTypeWrapper<UserDoc>;
  Variant: ResolverTypeWrapper<VariantDoc>;
};

/** Mapping between all available schema types and the resolvers parents */
export type ResolversParentTypes = {
  AdjustStockInput: AdjustStockInput;
  AuditChange: AuditChange;
  AuditLogEntry: AuditLogDoc;
  AuditLogFilter: AuditLogFilter;
  AuditLogPage: Omit<AuditLogPage, 'items'> & { items: Array<ResolversParentTypes['AuditLogEntry']> };
  AuthPayload: Omit<AuthPayload, 'user'> & { user: ResolversParentTypes['User'] };
  Boolean: Scalars['Boolean']['output'];
  CloseShiftInput: CloseShiftInput;
  CreateCustomerInput: CreateCustomerInput;
  CreateProductInput: CreateProductInput;
  CreateSaleInput: CreateSaleInput;
  CreateUserInput: CreateUserInput;
  Customer: CustomerDoc;
  CustomerPage: Omit<CustomerPage, 'items'> & { items: Array<ResolversParentTypes['Customer']> };
  DateTime: Scalars['DateTime']['output'];
  Health: Health;
  ID: Scalars['ID']['output'];
  Int: Scalars['Int']['output'];
  LoginInput: LoginInput;
  Money: Scalars['Money']['output'];
  Mutation: Record<PropertyKey, never>;
  OpenShiftInput: OpenShiftInput;
  Payment: Payment;
  PaymentInput: PaymentInput;
  PaymentTotal: PaymentTotal;
  PricingSettings: PricingSettings;
  PrintPrice: PrintPriceDoc;
  Product: ProductDoc;
  Query: Record<PropertyKey, never>;
  ReceiveStockInput: ReceiveStockInput;
  RefundSaleInput: RefundSaleInput;
  Sale: SaleDoc;
  SaleFilter: SaleFilter;
  SaleLine: SaleLineRecord;
  SaleLineInput: SaleLineInput;
  SalePage: Omit<SalePage, 'items'> & { items: Array<ResolversParentTypes['Sale']> };
  SaleRefund: SaleRefund;
  SetPrintPriceInput: SetPrintPriceInput;
  SetupStatus: SetupStatus;
  Shift: ShiftDoc;
  ShiftFilter: ShiftFilter;
  ShiftPage: Omit<ShiftPage, 'items'> & { items: Array<ResolversParentTypes['Shift']> };
  SignUpOwnerInput: SignUpOwnerInput;
  SizeQuantityInput: SizeQuantityInput;
  StockMovement: StockMovementDoc;
  StockMovementFilter: StockMovementFilter;
  StockMovementPage: Omit<StockMovementPage, 'items'> & { items: Array<ResolversParentTypes['StockMovement']> };
  String: Scalars['String']['output'];
  UpdateCustomerInput: UpdateCustomerInput;
  UpdatePricingSettingsInput: UpdatePricingSettingsInput;
  UpdateProductInput: UpdateProductInput;
  UpdateUserInput: UpdateUserInput;
  User: UserDoc;
  Variant: VariantDoc;
};

export type AuditChangeResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['AuditChange'] = ResolversParentTypes['AuditChange']> = {
  field?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  from?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  to?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
};

export type AuditLogEntryResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['AuditLogEntry'] = ResolversParentTypes['AuditLogEntry']> = {
  action?: Resolver<ResolversTypes['AuditAction'], ParentType, ContextType>;
  actorId?: Resolver<Maybe<ResolversTypes['ID']>, ParentType, ContextType>;
  actorName?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  changes?: Resolver<Array<ResolversTypes['AuditChange']>, ParentType, ContextType>;
  createdAt?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
  entityId?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  entityType?: Resolver<ResolversTypes['AuditEntityType'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  reason?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
};

export type AuditLogPageResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['AuditLogPage'] = ResolversParentTypes['AuditLogPage']> = {
  items?: Resolver<Array<ResolversTypes['AuditLogEntry']>, ParentType, ContextType>;
  nextCursor?: Resolver<Maybe<ResolversTypes['ID']>, ParentType, ContextType>;
};

export type AuthPayloadResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['AuthPayload'] = ResolversParentTypes['AuthPayload']> = {
  expiresAt?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
  token?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  user?: Resolver<ResolversTypes['User'], ParentType, ContextType>;
};

export type CustomerResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['Customer'] = ResolversParentTypes['Customer']> = {
  createdAt?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  name?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  note?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  phone?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  updatedAt?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
};

export type CustomerPageResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['CustomerPage'] = ResolversParentTypes['CustomerPage']> = {
  items?: Resolver<Array<ResolversTypes['Customer']>, ParentType, ContextType>;
  nextCursor?: Resolver<Maybe<ResolversTypes['ID']>, ParentType, ContextType>;
};

export interface DateTimeScalarConfig extends GraphQLScalarTypeConfig<ResolversTypes['DateTime'], any> {
  name: 'DateTime';
}

export type HealthResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['Health'] = ResolversParentTypes['Health']> = {
  db?: Resolver<ResolversTypes['DbStatus'], ParentType, ContextType>;
  status?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  time?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
  uptimeSeconds?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
};

export interface MoneyScalarConfig extends GraphQLScalarTypeConfig<ResolversTypes['Money'], any> {
  name: 'Money';
}

export type MutationResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['Mutation'] = ResolversParentTypes['Mutation']> = {
  adjustStock?: Resolver<ResolversTypes['Variant'], ParentType, ContextType, RequireFields<MutationAdjustStockArgs, 'input'>>;
  closeShift?: Resolver<ResolversTypes['Shift'], ParentType, ContextType, RequireFields<MutationCloseShiftArgs, 'id' | 'input'>>;
  createCustomer?: Resolver<ResolversTypes['Customer'], ParentType, ContextType, RequireFields<MutationCreateCustomerArgs, 'input'>>;
  createProduct?: Resolver<ResolversTypes['Product'], ParentType, ContextType, RequireFields<MutationCreateProductArgs, 'input'>>;
  createSale?: Resolver<ResolversTypes['Sale'], ParentType, ContextType, RequireFields<MutationCreateSaleArgs, 'input'>>;
  createUser?: Resolver<ResolversTypes['User'], ParentType, ContextType, RequireFields<MutationCreateUserArgs, 'input'>>;
  deactivateUser?: Resolver<ResolversTypes['User'], ParentType, ContextType, RequireFields<MutationDeactivateUserArgs, 'id'>>;
  login?: Resolver<ResolversTypes['AuthPayload'], ParentType, ContextType, RequireFields<MutationLoginArgs, 'input'>>;
  openShift?: Resolver<ResolversTypes['Shift'], ParentType, ContextType, RequireFields<MutationOpenShiftArgs, 'input'>>;
  receiveStock?: Resolver<Array<ResolversTypes['Variant']>, ParentType, ContextType, RequireFields<MutationReceiveStockArgs, 'input'>>;
  refundSale?: Resolver<ResolversTypes['Sale'], ParentType, ContextType, RequireFields<MutationRefundSaleArgs, 'id' | 'input'>>;
  setPrintPrice?: Resolver<ResolversTypes['PrintPrice'], ParentType, ContextType, RequireFields<MutationSetPrintPriceArgs, 'input'>>;
  signUpOwner?: Resolver<ResolversTypes['AuthPayload'], ParentType, ContextType, RequireFields<MutationSignUpOwnerArgs, 'input'>>;
  updateCustomer?: Resolver<ResolversTypes['Customer'], ParentType, ContextType, RequireFields<MutationUpdateCustomerArgs, 'id' | 'input'>>;
  updatePricingSettings?: Resolver<ResolversTypes['PricingSettings'], ParentType, ContextType, RequireFields<MutationUpdatePricingSettingsArgs, 'input'>>;
  updateProduct?: Resolver<ResolversTypes['Product'], ParentType, ContextType, RequireFields<MutationUpdateProductArgs, 'id' | 'input'>>;
  updateUser?: Resolver<ResolversTypes['User'], ParentType, ContextType, RequireFields<MutationUpdateUserArgs, 'id' | 'input'>>;
};

export type PaymentResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['Payment'] = ResolversParentTypes['Payment']> = {
  amount?: Resolver<ResolversTypes['Money'], ParentType, ContextType>;
  method?: Resolver<ResolversTypes['PaymentMethod'], ParentType, ContextType>;
  reference?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
};

export type PaymentTotalResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['PaymentTotal'] = ResolversParentTypes['PaymentTotal']> = {
  amount?: Resolver<ResolversTypes['Money'], ParentType, ContextType>;
  method?: Resolver<ResolversTypes['PaymentMethod'], ParentType, ContextType>;
};

export type PricingSettingsResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['PricingSettings'] = ResolversParentTypes['PricingSettings']> = {
  designFee?: Resolver<ResolversTypes['Money'], ParentType, ContextType>;
  rushFee?: Resolver<ResolversTypes['Money'], ParentType, ContextType>;
};

export type PrintPriceResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['PrintPrice'] = ResolversParentTypes['PrintPrice']> = {
  cost?: Resolver<Maybe<ResolversTypes['Money']>, ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  price?: Resolver<ResolversTypes['Money'], ParentType, ContextType>;
  printSize?: Resolver<ResolversTypes['PrintSize'], ParentType, ContextType>;
  sides?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  updatedAt?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
};

export type ProductResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['Product'] = ResolversParentTypes['Product']> = {
  active?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  code?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  cost?: Resolver<Maybe<ResolversTypes['Money']>, ParentType, ContextType>;
  createdAt?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  lowStockLevel?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  name?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  price?: Resolver<ResolversTypes['Money'], ParentType, ContextType>;
  type?: Resolver<ResolversTypes['ProductType'], ParentType, ContextType>;
  updatedAt?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
};

export type QueryResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['Query'] = ResolversParentTypes['Query']> = {
  auditLog?: Resolver<ResolversTypes['AuditLogPage'], ParentType, ContextType, RequireFields<QueryAuditLogArgs, 'first'>>;
  customer?: Resolver<ResolversTypes['Customer'], ParentType, ContextType, RequireFields<QueryCustomerArgs, 'id'>>;
  customers?: Resolver<ResolversTypes['CustomerPage'], ParentType, ContextType, RequireFields<QueryCustomersArgs, 'first'>>;
  health?: Resolver<ResolversTypes['Health'], ParentType, ContextType>;
  lowStock?: Resolver<Array<ResolversTypes['Variant']>, ParentType, ContextType>;
  me?: Resolver<ResolversTypes['User'], ParentType, ContextType>;
  myShift?: Resolver<Maybe<ResolversTypes['Shift']>, ParentType, ContextType>;
  pricingSettings?: Resolver<ResolversTypes['PricingSettings'], ParentType, ContextType>;
  printPrices?: Resolver<Array<ResolversTypes['PrintPrice']>, ParentType, ContextType>;
  product?: Resolver<ResolversTypes['Product'], ParentType, ContextType, RequireFields<QueryProductArgs, 'id'>>;
  products?: Resolver<Array<ResolversTypes['Product']>, ParentType, ContextType, RequireFields<QueryProductsArgs, 'includeInactive'>>;
  sale?: Resolver<ResolversTypes['Sale'], ParentType, ContextType, RequireFields<QuerySaleArgs, 'id'>>;
  sales?: Resolver<ResolversTypes['SalePage'], ParentType, ContextType, RequireFields<QuerySalesArgs, 'first'>>;
  setupStatus?: Resolver<ResolversTypes['SetupStatus'], ParentType, ContextType>;
  shift?: Resolver<ResolversTypes['Shift'], ParentType, ContextType, RequireFields<QueryShiftArgs, 'id'>>;
  shifts?: Resolver<ResolversTypes['ShiftPage'], ParentType, ContextType, RequireFields<QueryShiftsArgs, 'first'>>;
  stock?: Resolver<Array<ResolversTypes['Variant']>, ParentType, ContextType, Partial<QueryStockArgs>>;
  stockMovements?: Resolver<ResolversTypes['StockMovementPage'], ParentType, ContextType, RequireFields<QueryStockMovementsArgs, 'first'>>;
  users?: Resolver<Array<ResolversTypes['User']>, ParentType, ContextType>;
};

export type SaleResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['Sale'] = ResolversParentTypes['Sale']> = {
  cashierName?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  createdAt?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
  customer?: Resolver<Maybe<ResolversTypes['Customer']>, ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  lines?: Resolver<Array<ResolversTypes['SaleLine']>, ParentType, ContextType>;
  number?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  payments?: Resolver<Array<ResolversTypes['Payment']>, ParentType, ContextType>;
  refund?: Resolver<Maybe<ResolversTypes['SaleRefund']>, ParentType, ContextType>;
  status?: Resolver<ResolversTypes['SaleStatus'], ParentType, ContextType>;
  total?: Resolver<ResolversTypes['Money'], ParentType, ContextType>;
};

export type SaleLineResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['SaleLine'] = ResolversParentTypes['SaleLine']> = {
  colour?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  costAtSale?: Resolver<Maybe<ResolversTypes['Money']>, ParentType, ContextType>;
  lineTotal?: Resolver<ResolversTypes['Money'], ParentType, ContextType>;
  productName?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  quantity?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  size?: Resolver<ResolversTypes['Size'], ParentType, ContextType>;
  sku?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  unitPrice?: Resolver<ResolversTypes['Money'], ParentType, ContextType>;
};

export type SalePageResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['SalePage'] = ResolversParentTypes['SalePage']> = {
  items?: Resolver<Array<ResolversTypes['Sale']>, ParentType, ContextType>;
  nextCursor?: Resolver<Maybe<ResolversTypes['ID']>, ParentType, ContextType>;
};

export type SaleRefundResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['SaleRefund'] = ResolversParentTypes['SaleRefund']> = {
  actorName?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  reason?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  refundedAt?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
};

export type SetupStatusResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['SetupStatus'] = ResolversParentTypes['SetupStatus']> = {
  needsSetup?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
};

export type ShiftResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['Shift'] = ResolversParentTypes['Shift']> = {
  cashDifference?: Resolver<Maybe<ResolversTypes['Money']>, ParentType, ContextType>;
  closedAt?: Resolver<Maybe<ResolversTypes['DateTime']>, ParentType, ContextType>;
  closedByName?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  countedCash?: Resolver<Maybe<ResolversTypes['Money']>, ParentType, ContextType>;
  expectedCash?: Resolver<ResolversTypes['Money'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  note?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  openedAt?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
  openingFloat?: Resolver<ResolversTypes['Money'], ParentType, ContextType>;
  refundsCount?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  salesCount?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  status?: Resolver<ResolversTypes['ShiftStatus'], ParentType, ContextType>;
  takings?: Resolver<Array<ResolversTypes['PaymentTotal']>, ParentType, ContextType>;
  userName?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
};

export type ShiftPageResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['ShiftPage'] = ResolversParentTypes['ShiftPage']> = {
  items?: Resolver<Array<ResolversTypes['Shift']>, ParentType, ContextType>;
  nextCursor?: Resolver<Maybe<ResolversTypes['ID']>, ParentType, ContextType>;
};

export type StockMovementResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['StockMovement'] = ResolversParentTypes['StockMovement']> = {
  actorName?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  createdAt?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  note?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  onHandAfter?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  quantity?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  reason?: Resolver<ResolversTypes['StockReason'], ParentType, ContextType>;
  reservedAfter?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  sku?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  variant?: Resolver<ResolversTypes['Variant'], ParentType, ContextType>;
};

export type StockMovementPageResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['StockMovementPage'] = ResolversParentTypes['StockMovementPage']> = {
  items?: Resolver<Array<ResolversTypes['StockMovement']>, ParentType, ContextType>;
  nextCursor?: Resolver<Maybe<ResolversTypes['ID']>, ParentType, ContextType>;
};

export type UserResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['User'] = ResolversParentTypes['User']> = {
  active?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  createdAt?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  name?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  phone?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  role?: Resolver<ResolversTypes['Role'], ParentType, ContextType>;
  updatedAt?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
};

export type VariantResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['Variant'] = ResolversParentTypes['Variant']> = {
  available?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  colour?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  low?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  onHand?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  product?: Resolver<ResolversTypes['Product'], ParentType, ContextType>;
  reserved?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  size?: Resolver<ResolversTypes['Size'], ParentType, ContextType>;
  sku?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
};

export type Resolvers<ContextType = GraphQLContext> = {
  AuditChange?: AuditChangeResolvers<ContextType>;
  AuditLogEntry?: AuditLogEntryResolvers<ContextType>;
  AuditLogPage?: AuditLogPageResolvers<ContextType>;
  AuthPayload?: AuthPayloadResolvers<ContextType>;
  Customer?: CustomerResolvers<ContextType>;
  CustomerPage?: CustomerPageResolvers<ContextType>;
  DateTime?: GraphQLScalarType;
  Health?: HealthResolvers<ContextType>;
  Money?: GraphQLScalarType;
  Mutation?: MutationResolvers<ContextType>;
  Payment?: PaymentResolvers<ContextType>;
  PaymentTotal?: PaymentTotalResolvers<ContextType>;
  PricingSettings?: PricingSettingsResolvers<ContextType>;
  PrintPrice?: PrintPriceResolvers<ContextType>;
  Product?: ProductResolvers<ContextType>;
  Query?: QueryResolvers<ContextType>;
  Sale?: SaleResolvers<ContextType>;
  SaleLine?: SaleLineResolvers<ContextType>;
  SalePage?: SalePageResolvers<ContextType>;
  SaleRefund?: SaleRefundResolvers<ContextType>;
  SetupStatus?: SetupStatusResolvers<ContextType>;
  Shift?: ShiftResolvers<ContextType>;
  ShiftPage?: ShiftPageResolvers<ContextType>;
  StockMovement?: StockMovementResolvers<ContextType>;
  StockMovementPage?: StockMovementPageResolvers<ContextType>;
  User?: UserResolvers<ContextType>;
  Variant?: VariantResolvers<ContextType>;
};

