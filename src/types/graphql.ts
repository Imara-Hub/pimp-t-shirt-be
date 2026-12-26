import type { GraphQLResolveInfo, GraphQLScalarType, GraphQLScalarTypeConfig } from 'graphql';
import type { UserDoc } from '../modules/users/model.ts';
import type { InviteDoc } from '../modules/invites/model.ts';
import type { CreatedLink } from '../modules/invites/service.ts';
import type { ReportData } from '../modules/reports/service.ts';
import type { SalesTotals } from '../modules/sales/service.ts';
import type { AuditLogDoc } from '../modules/audit/model.ts';
import type { ProductDoc, CategoryDoc } from '../modules/catalogue/model.ts';
import type { VariantDoc, StockMovementDoc } from '../modules/stock/model.ts';
import type { ShiftDoc } from '../modules/shifts/model.ts';
import type { SaleDoc, SaleLineRecord } from '../modules/sales/model.ts';
import type { PrintOrderDoc, MisprintRecord, PrintLineRecord } from '../modules/print-orders/model.ts';
import type { Quote } from '../modules/print-orders/service.ts';
import type { CustomerDoc } from '../modules/customers/model.ts';
import type { OnlineCatalogueData } from '../modules/online/service.ts';
import type { OnlineHoldDoc } from '../modules/online/model.ts';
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

export type AcceptInviteInput = {
  /** JOIN only, optional (needed for an Owner): their own Tanzanian mobile number, e.g. 0712345678. */
  phone?: InputMaybe<Scalars['String']['input']>;
  /** 4 or 6 digits; 6 for Owners and Managers. */
  pin: Scalars['String']['input'];
  token: Scalars['String']['input'];
};

export type AddPrintOrderPaymentInput = {
  /** A new id per payment, the same on every retry of it, so a retried request is not paid twice. */
  clientRequestId: Scalars['String']['input'];
  /** Together at most the balance. */
  payments: Array<PaymentInput>;
};

export type AdjustStockInput = {
  /** The on-hand figure the count was made against. If stock moved since, the correction is refused instead of applying a wrong change. */
  expectedOnHand?: InputMaybe<Scalars['Int']['input']>;
  /** Why, 3 to 200 characters. Kept in the audit log. */
  note: Scalars['String']['input'];
  /** ADJUST: the change, + or −. SPOILAGE: how many shirts were spoiled (positive). */
  quantity: Scalars['Int']['input'];
  reason: StockAdjustReason;
  variantId: Scalars['ID']['input'];
};

export type AuditAction =
  | 'CATEGORY_CREATED'
  /** A category was renamed, or switched off or on. */
  | 'CATEGORY_UPDATED'
  | 'LINK_CANCELLED'
  /** The Owner made a join or PIN-reset link. */
  | 'LINK_CREATED'
  | 'MISPRINT_LOGGED'
  /** The design fee or rush fee changed. */
  | 'PRICING_UPDATED'
  | 'PRINT_ORDER_CANCELLED'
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
  | 'CATEGORY'
  /** A join or PIN-reset link. */
  | 'INVITE'
  | 'PRICING'
  | 'PRINT_ORDER'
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
  /** How many match, over every page. */
  total: Scalars['Int']['output'];
};

/** The login itself is set as an HttpOnly cookie, never handed to the page. */
export type AuthPayload = {
  __typename?: 'AuthPayload';
  /** When the login ends (12 hours after it starts). */
  expiresAt: Scalars['DateTime']['output'];
  /** Only from signUpOwner and recoverOwnerPin: the Owner's new recovery code. Shown once; only a hash is kept. */
  recoveryCode?: Maybe<Scalars['String']['output']>;
  user: User;
};

export type CancelPrintOrderInput = {
  /** Why, 3 to 200 characters. */
  reason: Scalars['String']['input'];
};

/** A group of products the shop chooses, e.g. Plain or Printed. The online shop files its products the same way. */
export type Category = {
  __typename?: 'Category';
  /** Off: no new products go in it; products already in it stay. */
  active: Scalars['Boolean']['output'];
  createdAt: Scalars['DateTime']['output'];
  id: Scalars['ID']['output'];
  /** 1 to 40 characters; no two categories share a name (case and spaces ignored). */
  name: Scalars['String']['output'];
  updatedAt: Scalars['DateTime']['output'];
};

export type ChangeMyPinInput = {
  currentPin: Scalars['String']['input'];
  /** 4 or 6 digits; 6 for Owners and Managers. */
  newPin: Scalars['String']['input'];
};

export type CloseShiftInput = {
  /** The cash actually in the drawer. */
  countedCash: Scalars['Money']['input'];
  /** Up to 200 characters, e.g. why the cash is short. */
  note?: InputMaybe<Scalars['String']['input']>;
};

export type CollectPrintOrderInput = {
  /** The balance, if any is left; leave empty when it is paid. */
  payments?: InputMaybe<Array<PaymentInput>>;
};

export type CreateCategoryInput = {
  name: Scalars['String']['input'];
};

export type CreateCustomerInput = {
  name: Scalars['String']['input'];
  /** At most 200 characters. */
  note?: InputMaybe<Scalars['String']['input']>;
  /** Tanzanian mobile number, e.g. 0712345678. */
  phone: Scalars['String']['input'];
};

export type CreatePrintOrderInput = {
  /** A new random id (e.g. a UUID) per order. Sending it again returns the same order. */
  clientRequestId: Scalars['String']['input'];
  /** A colour this product is stocked in. */
  colour: Scalars['String']['input'];
  customerId: Scalars['ID']['input'];
  depositPercent?: Scalars['Int']['input'];
  /** Link to the design file, http or https. */
  designUrl?: InputMaybe<Scalars['String']['input']>;
  /** Must be in the future. */
  dueDate: Scalars['DateTime']['input'];
  notes?: InputMaybe<Scalars['String']['input']>;
  /** At least the deposit, at most the total. May be empty when no deposit is due. */
  payments: Array<PaymentInput>;
  placements: Array<PrintPlacementInput>;
  productId: Scalars['ID']['input'];
  rush?: Scalars['Boolean']['input'];
  /** Whole DTF sheets (57 × 100 cm) the designs fill, at TZS 15,000 each. */
  sheets: Scalars['Int']['input'];
  sizes: Array<PrintSizeQuantityInput>;
};

export type CreateProductInput = {
  /** An active category. */
  categoryId: Scalars['ID']['input'];
  /** 1 to 30, each once. */
  colours: Array<ProductColourInput>;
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
  /** Staff log in by tapping their name, so no two active accounts share one. */
  name: Scalars['String']['input'];
  /** Tanzanian mobile number, e.g. 0712345678. Needed for Owners only. */
  phone?: InputMaybe<Scalars['String']['input']>;
  /** 4 or 6 digits; 6 for Owners and Managers. */
  pin: Scalars['String']['input'];
  role: Role;
};

/** Someone who buys or orders prints. There is no credit: a customer is only a name and a way to reach them. */
export type Customer = {
  __typename?: 'Customer';
  /** Still to pay on their open print orders. */
  balanceOwed: Scalars['Money']['output'];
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
  /** How many match, over every page. */
  total: Scalars['Int']['output'];
};

/** Customers on file now. */
export type CustomerSummary = {
  __typename?: 'CustomerSummary';
  /** Added since the 1st of this month, shop time. */
  newThisMonth: Scalars['Int']['output'];
  /** Customers whose open print orders still owe money, and how much in all. */
  owingCount: Scalars['Int']['output'];
  owingTotal: Scalars['Money']['output'];
  total: Scalars['Int']['output'];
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

/** Till sales made in one hour of the shop's clock. */
export type HourSales = {
  __typename?: 'HourSales';
  /** 0 to 23. */
  hour: Scalars['Int']['output'];
  salesCount: Scalars['Int']['output'];
};

export type ImportProductsInput = {
  /** At most 500. Names already in the POS are skipped. */
  products: Array<CreateProductInput>;
};

/** A one-time link the Owner sends, so staff choose their own PIN. Works for 48 hours. */
export type Invite = {
  __typename?: 'Invite';
  createdAt: Scalars['DateTime']['output'];
  expiresAt: Scalars['DateTime']['output'];
  id: Scalars['ID']['output'];
  kind: InviteKind;
  /** JOIN: the new account's name. PIN_RESET: whose PIN. */
  name: Scalars['String']['output'];
  role: Role;
  /** PIN_RESET only. */
  userId?: Maybe<Scalars['ID']['output']>;
};

export type InviteKind =
  /** A new staff member makes their account. */
  | 'JOIN'
  /** A staff member chooses a new PIN. */
  | 'PIN_RESET';

/** A new link. Shown once: the token goes in the address /join/<token>, and only its hash is kept. */
export type InviteLink = {
  __typename?: 'InviteLink';
  invite: Invite;
  token: Scalars['String']['output'];
};

export type InviteStaffInput = {
  name: Scalars['String']['input'];
  role: Role;
};

export type LogSpoilageInput = {
  /** At most the order's shirts of that size. */
  quantity: Scalars['Int']['input'];
  /** What went wrong, 3 to 200 characters. */
  reason: Scalars['String']['input'];
  size: Size;
};

export type LoginInput = {
  pin: Scalars['String']['input'];
  /** The account tapped on the login page (from loginNames). */
  userId: Scalars['ID']['input'];
};

/** Someone who can log in, as the login page lists them: the name only. */
export type LoginName = {
  __typename?: 'LoginName';
  id: Scalars['ID']['output'];
  name: Scalars['String']['output'];
};

/** Shirts ruined in printing: written off and replaced from the shelf. */
export type Misprint = {
  __typename?: 'Misprint';
  actorName: Scalars['String']['output'];
  at: Scalars['DateTime']['output'];
  quantity: Scalars['Int']['output'];
  reason: Scalars['String']['output'];
  size: Size;
  sku: Scalars['String']['output'];
  /** What the ruined shirts cost the shop. Owner and Manager only; null for others. */
  wasteCost?: Maybe<Scalars['Money']['output']>;
};

export type MovePrintJobInput = {
  note?: InputMaybe<Scalars['String']['input']>;
  /** Forward one stage, or from QUALITY_CHECK back to PRINTING (then a note is required). */
  stage: PrintStage;
};

export type Mutation = {
  __typename?: 'Mutation';
  /** Public. Uses a link: makes the account or sets the PIN, and logs the person in. Works once. */
  acceptInvite: AuthPayload;
  /** Cashier: pays toward the balance through your shift for today. */
  addPrintOrderPayment: PrintOrder;
  /** Owner or Manager. Fails with INSUFFICIENT_STOCK if it would take more than is available. */
  adjustStock: Variant;
  /** Owner only. */
  cancelInvite: Invite;
  /** Owner and Manager, while the job is still WAITING. Frees the shirts and pays everything back out of the drawer of the cashier who took the last payment, if their shift for today is open. */
  cancelPrintOrder: PrintOrder;
  /** The logged-in user's new PIN, given the current one. Ends their other sessions; this one carries on. */
  changeMyPin: AuthPayload;
  /** Owner and Manager: ends a shift with the cash counted in the drawer. */
  closeShift: Shift;
  /** Hands a READY order over. Whatever is left to pay must be paid here or before; the shirts leave the shelf as sold. */
  collectPrintOrder: PrintOrder;
  /** Owner or Manager. */
  createCategory: Category;
  /** Owner, Manager and Cashier. A phone already on file is refused with the customer it belongs to. */
  createCustomer: Customer;
  /** Reserves the shirts (INSUFFICIENT_STOCK if short). Cashier; payments go through your shift for today. */
  createPrintOrder: PrintOrder;
  /** Owner or Manager. */
  createProduct: Product;
  /** Cashier, through your shift for today. Prices come from the catalogue; INSUFFICIENT_STOCK if a shirt ran out. */
  createSale: Sale;
  /** Owner only. Adds someone with a PIN the Owner chooses; inviteStaff instead sends a link so they choose their own. */
  createUser: User;
  /** Owner only. The user can no longer log in; their current token stops working at once. */
  deactivateUser: User;
  /** Owner or Manager. A list of products (e.g. from Excel), all or nothing. A refused row is named in the error's issues, e.g. products.3.categoryId. */
  importProducts: ProductImport;
  /** Owner only. A link for someone new to join with the name and role given. */
  inviteStaff: InviteLink;
  /** While printing or in the quality check. INSUFFICIENT_STOCK when there is no spare shirt to replace them. */
  logSpoilage: PrintJob;
  /** Public. 5 wrong PINs in a row lock the account: 15 minutes, then 1 hour, then 24 hours. */
  login: AuthPayload;
  /** Ends every session of the logged-in user, on every device, and clears the login cookie. Safe to call when logged out. */
  logout: Scalars['Boolean']['output'];
  movePrintJob: PrintJob;
  /** Owner. A new recovery code, given the PIN; the old code stops working. */
  newRecoveryCode: Scalars['String']['output'];
  /** Online shop only. The order is paid or confirmed: the hold stops expiring (an expired one is taken again). */
  onlineConfirm: OnlineHold;
  /** Online shop only. Holds shop stock for an online order, all lines or none. INSUFFICIENT_STOCK when short. */
  onlineHold: OnlineHold;
  /** Online shop only. The order expired or was cancelled: the shirts can be sold again. Null if nothing was held. */
  onlineRelease?: Maybe<OnlineHold>;
  /** Online shop only. Shirts of a sold order came back and are sellable: back on the shelf. */
  onlineReturn: OnlineHold;
  /** Online shop only. The order shipped or was picked up: the shirts leave the shelf. */
  onlineSell: OnlineHold;
  /** Owner only. A link for a staff member to choose a new PIN; an earlier one for them stops working. */
  pinResetLink: InviteLink;
  /** Owner or Manager. Deliveries of up to 200 products, all or nothing. A refused one is named in the error's issues, e.g. deliveries.2.colours.0.quantities. */
  receiveDeliveries: Array<Variant>;
  /** Owner or Manager. A whole delivery of one product (several colours and sizes) in one go: all or nothing. Returns the received variants. */
  receiveDelivery: Array<Variant>;
  /** Owner or Manager. Creates the size and colour on its first delivery. Returns the received variants, S to XXXL. */
  receiveStock: Array<Variant>;
  /** Public. An Owner who forgot their PIN sets a new one with their recovery code, even while locked, and is logged in. The code is used up: a new one comes back. Every other session ends. */
  recoverOwnerPin: AuthPayload;
  /** Owner and Manager. Whole sale: stock goes back and the money is paid by the same methods out of the drawer of the cashier who sold it, if their shift for today is open. */
  refundSale: Sale;
  /** Public, and works only once: creates the first Owner while the shop has no accounts, and logs them in, with a recovery code. */
  signUpOwner: AuthPayload;
  /** Signs one design upload. BAD_USER_INPUT when uploads are not set up. */
  signUpload: SignedUpload;
  /** Your shift for today, started if need be (the app calls it when it opens). Cashier. */
  startShift: Shift;
  /** Owner or Manager. Set `active: false` to stop new products going in it; it is never deleted. */
  updateCategory: Category;
  /** Owner, Manager and Cashier. */
  updateCustomer: Customer;
  /** Owner or Manager. */
  updatePricingSettings: PricingSettings;
  /** Owner or Manager. Set `active: false` to stop selling a product; it is never deleted. */
  updateProduct: Product;
  /** Owner only. */
  updateUser: User;
};


export type MutationAcceptInviteArgs = {
  input: AcceptInviteInput;
};


export type MutationAddPrintOrderPaymentArgs = {
  id: Scalars['ID']['input'];
  input: AddPrintOrderPaymentInput;
};


export type MutationAdjustStockArgs = {
  input: AdjustStockInput;
};


export type MutationCancelInviteArgs = {
  id: Scalars['ID']['input'];
};


export type MutationCancelPrintOrderArgs = {
  id: Scalars['ID']['input'];
  input: CancelPrintOrderInput;
};


export type MutationChangeMyPinArgs = {
  input: ChangeMyPinInput;
};


export type MutationCloseShiftArgs = {
  id: Scalars['ID']['input'];
  input: CloseShiftInput;
};


export type MutationCollectPrintOrderArgs = {
  id: Scalars['ID']['input'];
  input?: InputMaybe<CollectPrintOrderInput>;
};


export type MutationCreateCategoryArgs = {
  input: CreateCategoryInput;
};


export type MutationCreateCustomerArgs = {
  input: CreateCustomerInput;
};


export type MutationCreatePrintOrderArgs = {
  input: CreatePrintOrderInput;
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


export type MutationImportProductsArgs = {
  input: ImportProductsInput;
};


export type MutationInviteStaffArgs = {
  input: InviteStaffInput;
};


export type MutationLogSpoilageArgs = {
  id: Scalars['ID']['input'];
  input: LogSpoilageInput;
};


export type MutationLoginArgs = {
  input: LoginInput;
};


export type MutationMovePrintJobArgs = {
  id: Scalars['ID']['input'];
  input: MovePrintJobInput;
};


export type MutationNewRecoveryCodeArgs = {
  pin: Scalars['String']['input'];
};


export type MutationOnlineConfirmArgs = {
  requestId: Scalars['String']['input'];
};


export type MutationOnlineHoldArgs = {
  input: OnlineHoldInput;
};


export type MutationOnlineReleaseArgs = {
  requestId: Scalars['String']['input'];
};


export type MutationOnlineReturnArgs = {
  input: OnlineReturnInput;
};


export type MutationOnlineSellArgs = {
  requestId: Scalars['String']['input'];
};


export type MutationPinResetLinkArgs = {
  userId: Scalars['ID']['input'];
};


export type MutationReceiveDeliveriesArgs = {
  input: ReceiveDeliveriesInput;
};


export type MutationReceiveDeliveryArgs = {
  input: ReceiveDeliveryInput;
};


export type MutationReceiveStockArgs = {
  input: ReceiveStockInput;
};


export type MutationRecoverOwnerPinArgs = {
  input: RecoverOwnerPinInput;
};


export type MutationRefundSaleArgs = {
  id: Scalars['ID']['input'];
  input: RefundSaleInput;
};


export type MutationSignUpOwnerArgs = {
  input: SignUpOwnerInput;
};


export type MutationUpdateCategoryArgs = {
  id: Scalars['ID']['input'];
  input: UpdateCategoryInput;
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

export type OnlineCatalogue = {
  __typename?: 'OnlineCatalogue';
  /** Every category, also those that did not change: there are few, and the online shop needs each product's. */
  categories: Array<OnlineCategory>;
  products: Array<OnlineProduct>;
  /** When this read started: pass it back (minus a margin) as `since` to get only what changed after. */
  until: Scalars['DateTime']['output'];
  variants: Array<OnlineVariant>;
};

/** A category as the online shop sees it: it files POS products in the online category linked to this one. */
export type OnlineCategory = {
  __typename?: 'OnlineCategory';
  /** Off in the shop: the online shop switches its category off too. */
  active: Scalars['Boolean']['output'];
  id: Scalars['ID']['output'];
  name: Scalars['String']['output'];
  updatedAt: Scalars['DateTime']['output'];
};

export type OnlineHold = {
  __typename?: 'OnlineHold';
  createdAt: Scalars['DateTime']['output'];
  /** When a HELD hold gives its shirts back by itself. */
  expiresAt?: Maybe<Scalars['DateTime']['output']>;
  id: Scalars['ID']['output'];
  lines: Array<OnlineHoldLine>;
  /** e.g. the online order number W-000123. */
  reference: Scalars['String']['output'];
  /** The online shop's id for the order. */
  requestId: Scalars['String']['output'];
  status: OnlineHoldStatus;
  updatedAt: Scalars['DateTime']['output'];
  /** The stock of each held size and colour after this call, so the online shop can show it at once. */
  variants: Array<OnlineVariant>;
};

export type OnlineHoldInput = {
  /** 5 to 120; 30 when left out. */
  holdMinutes?: InputMaybe<Scalars['Int']['input']>;
  /** At most 50 lines; the same SKU twice counts as one line. */
  lines: Array<OnlineLineInput>;
  reference: Scalars['String']['input'];
  /** The online shop's id for the order. Repeating it returns the first hold. */
  requestId: Scalars['String']['input'];
};

export type OnlineHoldLine = {
  __typename?: 'OnlineHoldLine';
  quantity: Scalars['Int']['output'];
  /** Shirts put back on the shelf after a return. */
  returned: Scalars['Int']['output'];
  sku: Scalars['String']['output'];
};

export type OnlineHoldPage = {
  __typename?: 'OnlineHoldPage';
  /** Newest first. */
  items: Array<OnlineHold>;
  total: Scalars['Int']['output'];
};

/**
 * An online order's hold on shop stock. HELD expires unless confirmed; CONFIRMED waits for shipping or pickup; SOLD has
 * left the shelf; RELEASED gave the shirts back.
 */
export type OnlineHoldStatus =
  | 'CONFIRMED'
  | 'HELD'
  | 'RELEASED'
  | 'SOLD';

export type OnlineLineInput = {
  /** 1 to 100. */
  quantity: Scalars['Int']['input'];
  sku: Scalars['String']['input'];
};

/** A product as the online shop sees it. Only the online shop's key reads it, so it carries the cost for its Owner and Manager reports. */
export type OnlineProduct = {
  __typename?: 'OnlineProduct';
  /** False: taken off sale in the shop, so off sale online too. */
  active: Scalars['Boolean']['output'];
  /** One of OnlineCatalogue.categories. */
  categoryId: Scalars['ID']['output'];
  /** e.g. RN1 */
  code: Scalars['String']['output'];
  /** Every colour of the product, also those with no stock yet. */
  colours: Array<ProductColour>;
  /** TZS the shop pays per shirt. The online shop shows it only to its Owner and Manager. */
  cost: Scalars['Money']['output'];
  id: Scalars['ID']['output'];
  name: Scalars['String']['output'];
  /** TZS per shirt, the same for every size and colour. */
  price: Scalars['Money']['output'];
  type: ProductType;
  updatedAt: Scalars['DateTime']['output'];
};

export type OnlineReturnInput = {
  lines: Array<OnlineLineInput>;
  requestId: Scalars['String']['input'];
  /** One id per return: repeating it changes nothing. */
  returnId: Scalars['String']['input'];
};

/** One size and colour, with its stock, as the online shop sees it. */
export type OnlineVariant = {
  __typename?: 'OnlineVariant';
  /** onHand minus reserved: what can still be sold, in the shop or online. */
  available: Scalars['Int']['output'];
  /** As first received, e.g. Navy blue. */
  colour: Scalars['String']['output'];
  /** For matching, e.g. NAVY-BLUE. */
  colourKey: Scalars['String']['output'];
  id: Scalars['ID']['output'];
  onHand: Scalars['Int']['output'];
  productId: Scalars['ID']['output'];
  /** Held for print orders and online orders. */
  reserved: Scalars['Int']['output'];
  size: Size;
  /** e.g. RN1-NAVY-BLUE-M */
  sku: Scalars['String']['output'];
  /** Goes up with every stock change: the online shop keeps the numbers with the highest one. */
  stockVersion: Scalars['Int']['output'];
  updatedAt: Scalars['DateTime']['output'];
};

export type OrderPayment = {
  __typename?: 'OrderPayment';
  amount: Scalars['Money']['output'];
  cashierName: Scalars['String']['output'];
  method: PaymentMethod;
  paidAt: Scalars['DateTime']['output'];
  /** Mobile money or bank transaction id. Always null for cash. */
  reference?: Maybe<Scalars['String']['output']>;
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

/** A print order as the workshop sees it: what to print and for whom, with no prices. The id is the order's. */
export type PrintJob = {
  __typename?: 'PrintJob';
  colour: Scalars['String']['output'];
  customerName: Scalars['String']['output'];
  designUrl?: Maybe<Scalars['String']['output']>;
  dueDate: Scalars['DateTime']['output'];
  /** Every stage it entered, oldest first. */
  history: Array<PrintStageEvent>;
  id: Scalars['ID']['output'];
  misprints: Array<Misprint>;
  notes?: Maybe<Scalars['String']['output']>;
  number: Scalars['String']['output'];
  /** Past the due date and not ready yet. */
  overdue: Scalars['Boolean']['output'];
  placements: Array<PrintPlacement>;
  productName: Scalars['String']['output'];
  rush: Scalars['Boolean']['output'];
  /** DTF sheets to print. 0 for orders taken before printing was priced by the sheet. */
  sheets: Scalars['Int']['output'];
  shirtCount: Scalars['Int']['output'];
  sizes: Array<PrintSizeQuantity>;
  stage: PrintStage;
};

export type PrintJobFilter = {
  overdueOnly?: InputMaybe<Scalars['Boolean']['input']>;
  stage?: InputMaybe<PrintStage>;
};

export type PrintLineKind =
  | 'DESIGN_FEE'
  /** The DTF sheets (57 × 100 cm) the order's designs are printed on; quantity is the number of sheets. */
  | 'DTF_SHEETS'
  | 'RUSH_FEE'
  /** Plain shirts of one size. */
  | 'SHIRT';

/** Shirts from stock printed with the customer's design. Paid with a deposit up front and the balance later. */
export type PrintOrder = {
  __typename?: 'PrintOrder';
  /** total − paid. */
  balance: Scalars['Money']['output'];
  /** Set once cancelled. */
  cancellation?: Maybe<PrintOrderCancellation>;
  /** Set once handed over. */
  collected?: Maybe<PrintOrderCollection>;
  colour: Scalars['String']['output'];
  createdAt: Scalars['DateTime']['output'];
  createdByName: Scalars['String']['output'];
  customer: Customer;
  depositDue: Scalars['Money']['output'];
  /** Share of the total due up front, 0–100. */
  depositPercent: Scalars['Int']['output'];
  designUrl?: Maybe<Scalars['String']['output']>;
  dueDate: Scalars['DateTime']['output'];
  id: Scalars['ID']['output'];
  lines: Array<PrintOrderLine>;
  notes?: Maybe<Scalars['String']['output']>;
  /** P-000001, P-000002… */
  number: Scalars['String']['output'];
  /** Past the due date and not ready yet. */
  overdue: Scalars['Boolean']['output'];
  paid: Scalars['Money']['output'];
  payments: Array<OrderPayment>;
  placements: Array<PrintPlacement>;
  productName: Scalars['String']['output'];
  /** When the job last became ready. */
  readyAt?: Maybe<Scalars['DateTime']['output']>;
  rush: Scalars['Boolean']['output'];
  /** Number of shirts. */
  shirtCount: Scalars['Int']['output'];
  stage: PrintStage;
  status: PrintOrderStatus;
  total: Scalars['Money']['output'];
  /** Ready for more than 14 days and not picked up. */
  uncollected: Scalars['Boolean']['output'];
};

export type PrintOrderCancellation = {
  __typename?: 'PrintOrderCancellation';
  actorName: Scalars['String']['output'];
  cancelledAt: Scalars['DateTime']['output'];
  reason: Scalars['String']['output'];
  /** Paid back, by method. Empty when nothing had been paid. */
  refunds: Array<Payment>;
};

export type PrintOrderCollection = {
  __typename?: 'PrintOrderCollection';
  actorName: Scalars['String']['output'];
  at: Scalars['DateTime']['output'];
};

export type PrintOrderFilter = {
  customerId?: InputMaybe<Scalars['ID']['input']>;
  from?: InputMaybe<Scalars['DateTime']['input']>;
  stage?: InputMaybe<PrintStage>;
  status?: InputMaybe<PrintOrderStatus>;
  to?: InputMaybe<Scalars['DateTime']['input']>;
  /** Only open orders ready for more than 14 days. */
  uncollectedOnly?: InputMaybe<Scalars['Boolean']['input']>;
  /** Only orders with a balance left. */
  unpaidOnly?: InputMaybe<Scalars['Boolean']['input']>;
};

/** A priced line, kept as it was when ordered. */
export type PrintOrderLine = {
  __typename?: 'PrintOrderLine';
  /** What one costs the shop. Owner and Manager only; null for others. */
  costAtSale?: Maybe<Scalars['Money']['output']>;
  kind: PrintLineKind;
  /** unitPrice × quantity. */
  lineTotal: Scalars['Money']['output'];
  quantity: Scalars['Int']['output'];
  /** SHIRT lines only. */
  size?: Maybe<Size>;
  /** SHIRT lines only, once the order is taken. */
  sku?: Maybe<Scalars['String']['output']>;
  /** For a SHIRT line the shirt; for DTF_SHEETS one sheet. */
  unitPrice: Scalars['Money']['output'];
};

export type PrintOrderPage = {
  __typename?: 'PrintOrderPage';
  items: Array<PrintOrder>;
  /** How many match, over every page. */
  total: Scalars['Int']['output'];
};

/** The price an order would have. Nothing is saved. */
export type PrintOrderQuote = {
  __typename?: 'PrintOrderQuote';
  depositDue: Scalars['Money']['output'];
  lines: Array<PrintOrderLine>;
  total: Scalars['Money']['output'];
};

export type PrintOrderQuoteInput = {
  /** Share of the total taken up front: 50 unless agreed otherwise with the customer. */
  depositPercent?: Scalars['Int']['input'];
  /** Each position once. Tells the workshop where the designs go; does not change the price. */
  placements: Array<PrintPlacementInput>;
  productId: Scalars['ID']['input'];
  rush?: Scalars['Boolean']['input'];
  /** Whole DTF sheets (57 × 100 cm) the designs fill, at TZS 15,000 each. */
  sheets: Scalars['Int']['input'];
  /** Each size once. */
  sizes: Array<PrintSizeQuantityInput>;
};

export type PrintOrderStatus =
  | 'CANCELLED'
  | 'COLLECTED'
  | 'OPEN';

/** Open print orders now. */
export type PrintOrderSummary = {
  __typename?: 'PrintOrderSummary';
  /** Past their due time and not ready yet. */
  lateCount: Scalars['Int']['output'];
  openCount: Scalars['Int']['output'];
  /** Open orders that still owe money, and how much in all. */
  owingCount: Scalars['Int']['output'];
  owingTotal: Scalars['Money']['output'];
  /** Printed and checked, waiting for the customer. */
  readyCount: Scalars['Int']['output'];
};

export type PrintPlacement = {
  __typename?: 'PrintPlacement';
  position: PrintPosition;
  printSize: PrintSize;
};

export type PrintPlacementInput = {
  position: PrintPosition;
  printSize: PrintSize;
};

export type PrintPosition =
  | 'BACK'
  | 'FRONT'
  | 'SLEEVE';

export type PrintSize =
  | 'A3'
  | 'A4'
  | 'A5'
  | 'A6';

export type PrintSizeQuantity = {
  __typename?: 'PrintSizeQuantity';
  quantity: Scalars['Int']['output'];
  size: Size;
};

export type PrintSizeQuantityInput = {
  quantity: Scalars['Int']['input'];
  size: Size;
};

/** Where an order is in the workshop, in order. */
export type PrintStage =
  | 'PRINTING'
  | 'QUALITY_CHECK'
  | 'READY'
  | 'WAITING';

export type PrintStageEvent = {
  __typename?: 'PrintStageEvent';
  actorName: Scalars['String']['output'];
  at: Scalars['DateTime']['output'];
  /** Why, when given; always given when a quality check failed. */
  note?: Maybe<Scalars['String']['output']>;
  stage: PrintStage;
};

/** A plain t-shirt the shop sells. Every size and colour sells at the same price. Amounts are TZS. */
export type Product = {
  __typename?: 'Product';
  active: Scalars['Boolean']['output'];
  category: Category;
  /** Generated, e.g. RN1. Starts the SKU of each size and colour. */
  code: Scalars['String']['output'];
  /** In the order they were added. A delivery of a new colour adds it. */
  colours: Array<ProductColour>;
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

/** One colour of a product. */
export type ProductColour = {
  __typename?: 'ProductColour';
  /** e.g. #1F2A44. Null for a colour first typed on a delivery, before a colour was picked. */
  hex?: Maybe<Scalars['String']['output']>;
  /** For matching and the SKU, e.g. NAVY-BLUE. */
  key: Scalars['String']['output'];
  /** As shown, e.g. Navy blue. */
  name: Scalars['String']['output'];
};

/** A colour picked for a product. */
export type ProductColourInput = {
  /** #RRGGBB */
  hex: Scalars['String']['input'];
  /** 1 to 30 characters. */
  name: Scalars['String']['input'];
};

export type ProductDeliveryInput = {
  colours: Array<ReceivedColourInput>;
  productId: Scalars['ID']['input'];
};

export type ProductImport = {
  __typename?: 'ProductImport';
  created: Array<Product>;
  /** Names already in the POS: left as they are. */
  skipped: Array<Scalars['String']['output']>;
};

export type ProductSold = {
  __typename?: 'ProductSold';
  productName: Scalars['String']['output'];
  quantity: Scalars['Int']['output'];
};

export type ProductType =
  | 'OVERSIZED'
  | 'POLO'
  | 'ROUND_NECK'
  | 'V_NECK';

export type Query = {
  __typename?: 'Query';
  /** Owner only. `first` is 1 to 200. */
  auditLog: AuditLogPage;
  /** Categories by name, active only unless includeInactive. */
  categories: Array<Category>;
  /** Owner, Manager and Cashier. */
  customer: Customer;
  /** Owner, Manager and Cashier. */
  customerSummary: CustomerSummary;
  /** Newest first. `search` matches the name, or the phone however it is typed (0712…, 712…, +255712…). Owner, Manager and Cashier. */
  customers: CustomerPage;
  /** Public liveness check. No login required. */
  health: Health;
  /** Public: what a link is for. NOT_FOUND once it is used, cancelled or expired. Wrong links count towards the login limit. */
  invite: Invite;
  /** Owner only. Links not yet used, cancelled or expired, newest first. */
  invites: Array<Invite>;
  /** Public: the active accounts' names, A to Z, for the login page. No phone or role. */
  loginNames: Array<LoginName>;
  /** Sizes and colours of active products at or below their low-stock level, emptiest first. */
  lowStock: Array<Variant>;
  /** The logged-in user. */
  me: User;
  /** Your shift for today, or null before it has started. Cashier. */
  myShift?: Maybe<Shift>;
  /** Online shop only. Products and variants changed at or after `since` (everything without it). */
  onlineCatalogue: OnlineCatalogue;
  /** Owner or Manager. Shirts held for online orders. `first` is 1 to 200. */
  onlineHolds: OnlineHoldPage;
  pricingSettings: PricingSettings;
  printJob: PrintJob;
  /** Open orders for the workshop: rush first, then the earliest due. */
  printJobs: Array<PrintJob>;
  printOrder: PrintOrder;
  /** Owner, Manager and Cashier. */
  printOrderSummary: PrintOrderSummary;
  /** Newest first. */
  printOrders: PrintOrderPage;
  product: Product;
  /** Products by name, active only unless includeInactive. `search` matches the name or code. */
  products: Array<Product>;
  quotePrintOrder: PrintOrderQuote;
  /** Owner and Manager. */
  report: Report;
  /** Owner and Manager: any sale. Cashier: their own. */
  sale: Sale;
  /** Newest first. Owner and Manager see every sale; a Cashier sees their own. */
  sales: SalePage;
  /** The sales that `sales` would list with the same filter, added up over every page. */
  salesSummary: SalesSummary;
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
  /** True when design uploads are set up on the server. */
  uploadsEnabled: Scalars['Boolean']['output'];
  /** All staff accounts, active first, then by name. Owner only. */
  users: Array<User>;
};


export type QueryAuditLogArgs = {
  filter?: InputMaybe<AuditLogFilter>;
  first?: Scalars['Int']['input'];
  offset?: Scalars['Int']['input'];
};


export type QueryCategoriesArgs = {
  includeInactive?: InputMaybe<Scalars['Boolean']['input']>;
};


export type QueryCustomerArgs = {
  id: Scalars['ID']['input'];
};


export type QueryCustomersArgs = {
  first?: Scalars['Int']['input'];
  offset?: Scalars['Int']['input'];
  search?: InputMaybe<Scalars['String']['input']>;
};


export type QueryInviteArgs = {
  token: Scalars['String']['input'];
};


export type QueryOnlineCatalogueArgs = {
  since?: InputMaybe<Scalars['DateTime']['input']>;
};


export type QueryOnlineHoldsArgs = {
  first?: Scalars['Int']['input'];
  offset?: Scalars['Int']['input'];
  status?: InputMaybe<OnlineHoldStatus>;
};


export type QueryPrintJobArgs = {
  id: Scalars['ID']['input'];
};


export type QueryPrintJobsArgs = {
  filter?: InputMaybe<PrintJobFilter>;
};


export type QueryPrintOrderArgs = {
  id: Scalars['ID']['input'];
};


export type QueryPrintOrdersArgs = {
  filter?: InputMaybe<PrintOrderFilter>;
  first?: Scalars['Int']['input'];
  offset?: Scalars['Int']['input'];
};


export type QueryProductArgs = {
  id: Scalars['ID']['input'];
};


export type QueryProductsArgs = {
  categoryId?: InputMaybe<Scalars['ID']['input']>;
  includeInactive?: InputMaybe<Scalars['Boolean']['input']>;
  search?: InputMaybe<Scalars['String']['input']>;
  type?: InputMaybe<ProductType>;
};


export type QueryQuotePrintOrderArgs = {
  input: PrintOrderQuoteInput;
};


export type QueryReportArgs = {
  input: ReportInput;
};


export type QuerySaleArgs = {
  id: Scalars['ID']['input'];
};


export type QuerySalesArgs = {
  filter?: InputMaybe<SaleFilter>;
  first?: Scalars['Int']['input'];
  offset?: Scalars['Int']['input'];
};


export type QuerySalesSummaryArgs = {
  filter?: InputMaybe<SaleFilter>;
};


export type QueryShiftArgs = {
  id: Scalars['ID']['input'];
};


export type QueryShiftsArgs = {
  filter?: InputMaybe<ShiftFilter>;
  first?: Scalars['Int']['input'];
  offset?: Scalars['Int']['input'];
};


export type QueryStockArgs = {
  productId?: InputMaybe<Scalars['ID']['input']>;
  search?: InputMaybe<Scalars['String']['input']>;
};


export type QueryStockMovementsArgs = {
  filter?: InputMaybe<StockMovementFilter>;
  first?: Scalars['Int']['input'];
  offset?: Scalars['Int']['input'];
};

/** A stock list (e.g. from Excel): one delivery per product, each product at most once. */
export type ReceiveDeliveriesInput = {
  deliveries: Array<ProductDeliveryInput>;
  note?: InputMaybe<Scalars['String']['input']>;
};

/** A delivery of one product in several colours and sizes. Each colour at most once. */
export type ReceiveDeliveryInput = {
  colours: Array<ReceivedColourInput>;
  note?: InputMaybe<Scalars['String']['input']>;
  productId: Scalars['ID']['input'];
};

/** A delivery of one colour of one product. Typing the colour differently later still finds it: 'navy blue' = 'Navy Blue'. */
export type ReceiveStockInput = {
  colour: Scalars['String']['input'];
  /** Only for a colour the product does not have yet: it is added to the product with this colour (#RRGGBB). */
  hex?: InputMaybe<Scalars['String']['input']>;
  note?: InputMaybe<Scalars['String']['input']>;
  productId: Scalars['ID']['input'];
  /** Each size at most once. */
  quantities: Array<SizeQuantityInput>;
};

/** One colour of a delivery: its sizes. `hex` only for a colour the product does not have yet. */
export type ReceivedColourInput = {
  colour: Scalars['String']['input'];
  hex?: InputMaybe<Scalars['String']['input']>;
  /** Each size at most once. */
  quantities: Array<SizeQuantityInput>;
};

export type RecoverOwnerPinInput = {
  /** 6 digits. */
  newPin: Scalars['String']['input'];
  /** Tanzanian mobile number, e.g. 0712345678. */
  phone: Scalars['String']['input'];
  /** As written down, e.g. 7K3M-Q9TD-2XHC-WP4R; case, spaces and dashes do not matter. */
  recoveryCode: Scalars['String']['input'];
};

export type RefundSaleInput = {
  /** Why, 3 to 200 characters. */
  reason: Scalars['String']['input'];
};

export type Report = {
  __typename?: 'Report';
  /** The largest till sale not refunded; 0 when there were none. */
  biggestSale: Scalars['Money']['output'];
  /** Till sales made (refunded or not) by hour, only the hours that had any, earliest first. */
  byHour: Array<HourSales>;
  /** Net money by payment method; methods not used are left out. */
  byMethod: Array<PaymentTotal>;
  /** Counted less expected cash over those shifts: negative is short. */
  cashDifference: Scalars['Money']['output'];
  days: Array<ReportDay>;
  from: Scalars['String']['output'];
  margin: ReportMargin;
  money: ReportMoney;
  /** Print orders taken in the range, whatever happened to them since. */
  printOrdersTaken: Scalars['Int']['output'];
  /** Shifts closed in the range, oldest first. */
  shifts: Array<Shift>;
  /** Shirts handed over in the range: till sales not refunded, and the shirts of print orders collected. */
  shirtsSold: Scalars['Int']['output'];
  stock: StockSummary;
  to: Scalars['String']['output'];
  /** The 5 products with the most shirts handed over, most first, counted like shirtsSold. */
  topSellers: Array<ProductSold>;
  unpaid: UnpaidBalances;
};

export type ReportDay = {
  __typename?: 'ReportDay';
  date: Scalars['String']['output'];
  printNet: Scalars['Money']['output'];
  salesCount: Scalars['Int']['output'];
  tillNet: Scalars['Money']['output'];
  total: Scalars['Money']['output'];
};

/** Shop days, YYYY-MM-DD, both included; at most 92 days. */
export type ReportInput = {
  from: Scalars['String']['input'];
  to: Scalars['String']['input'];
};

/** Goods handed over in the range (till sales not refunded, print orders collected) at the price and cost recorded then. */
export type ReportMargin = {
  __typename?: 'ReportMargin';
  cost: Scalars['Money']['output'];
  profit: Scalars['Money']['output'];
  revenue: Scalars['Money']['output'];
};

/** Money that came in and went back out in the range: till sales, print-order payments, and refunds of both. */
export type ReportMoney = {
  __typename?: 'ReportMoney';
  printPayments: Scalars['Money']['output'];
  printRefunds: Scalars['Money']['output'];
  salesCount: Scalars['Int']['output'];
  tillRefunds: Scalars['Money']['output'];
  tillSales: Scalars['Money']['output'];
  /** Everything in, less everything paid back. */
  total: Scalars['Money']['output'];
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
  /** Part of the sale number, or the customer's name or phone however it is typed. */
  search?: InputMaybe<Scalars['String']['input']>;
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
  /** How many match, over every page. */
  total: Scalars['Int']['output'];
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

/** What the sales matching a filter add up to, refunded ones apart. */
export type SalesSummary = {
  __typename?: 'SalesSummary';
  /** Sales that were not refunded. */
  completedCount: Scalars['Int']['output'];
  /** What they took. */
  completedTotal: Scalars['Money']['output'];
  refundedCount: Scalars['Int']['output'];
  /** What the refunded sales had taken, all paid back. */
  refundedTotal: Scalars['Money']['output'];
  /** Shirts in them. */
  shirtsSold: Scalars['Int']['output'];
};

export type SetupStatus = {
  __typename?: 'SetupStatus';
  /** True until the first account exists: show sign-up instead of login. */
  needsSetup: Scalars['Boolean']['output'];
};

/**
 * A Cashier's day at the till: it opens by itself when they open the app, starting from 0, and a Manager closes it by
 * counting the drawer. One still open the next day is closed by itself, uncounted (countedCash and closedByName null).
 */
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
  /** Cash in the drawer at the start: 0, except on shifts from before shifts opened by themselves. */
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
  /** How many match, over every page. */
  total: Scalars['Int']['output'];
};

export type ShiftStatus =
  | 'CLOSED'
  | 'OPEN';

export type SignUpOwnerInput = {
  name: Scalars['String']['input'];
  /** Tanzanian mobile number, e.g. 0712345678. */
  phone: Scalars['String']['input'];
  /** 6 digits: the Owner can see and change everything. */
  pin: Scalars['String']['input'];
};

/** What the browser sends to Cloudinary with the file (as form fields: api_key, timestamp, folder, allowed_formats, signature). */
export type SignedUpload = {
  __typename?: 'SignedUpload';
  allowedFormats: Scalars['String']['output'];
  apiKey: Scalars['String']['output'];
  folder: Scalars['String']['output'];
  /** Larger files are refused before uploading. */
  maxBytes: Scalars['Int']['output'];
  signature: Scalars['String']['output'];
  timestamp: Scalars['Int']['output'];
  uploadUrl: Scalars['String']['output'];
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

/** How many sales someone made and what they took (refunded sales left out). */
export type StaffSales = {
  __typename?: 'StaffSales';
  count: Scalars['Int']['output'];
  total: Scalars['Money']['output'];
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
  /** How many match, over every page. */
  total: Scalars['Int']['output'];
};

/** Why stock changed. */
export type StockReason =
  /** Corrected after a count, up or down. */
  | 'ADJUST'
  /** Held for an online order; still on the shelf. */
  | 'ONLINE_HOLD'
  /** An online order's hold was freed (expired, cancelled, or turned into a sale). */
  | 'ONLINE_RELEASE'
  /** Shirts from a returned online order put back on the shelf. */
  | 'ONLINE_RETURN'
  /** An online order shipped or was picked up. */
  | 'ONLINE_SALE'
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

/** Shirts of active products, now. */
export type StockSummary = {
  __typename?: 'StockSummary';
  available: Scalars['Int']['output'];
  costValue: Scalars['Money']['output'];
  /** Sizes at or below their low-stock level, but not out. */
  lowCount: Scalars['Int']['output'];
  onHand: Scalars['Int']['output'];
  outCount: Scalars['Int']['output'];
  priceValue: Scalars['Money']['output'];
  reserved: Scalars['Int']['output'];
};

/** Open print orders that still owe money, now. */
export type UnpaidBalances = {
  __typename?: 'UnpaidBalances';
  count: Scalars['Int']['output'];
  /** The 50 due soonest. */
  orders: Array<PrintOrder>;
  total: Scalars['Money']['output'];
};

/** Only the fields you send are changed. A category is never deleted: switch it off instead. */
export type UpdateCategoryInput = {
  active?: InputMaybe<Scalars['Boolean']['input']>;
  name?: InputMaybe<Scalars['String']['input']>;
};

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
  /** An active category. */
  categoryId?: InputMaybe<Scalars['ID']['input']>;
  /** The whole list. A colour left out is removed, which is refused once it has stock records. Same name = same colour (SKUs never change). */
  colours?: InputMaybe<Array<ProductColourInput>>;
  cost?: InputMaybe<Scalars['Money']['input']>;
  lowStockLevel?: InputMaybe<Scalars['Int']['input']>;
  name?: InputMaybe<Scalars['String']['input']>;
  price?: InputMaybe<Scalars['Money']['input']>;
};

/** Only the fields you send are changed; send phone as null to remove a staff member's number (an Owner must keep one). Setting a new PIN (or pinResetLink, for one they choose) also unlocks the account and logs the user out of every device. Owners and Managers need a 6-digit PIN; someone made one while on 4 digits is reminded to choose 6. */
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
  /** True once an Owner has a recovery code to get back in with if they forget their PIN. */
  hasRecoveryCode: Scalars['Boolean']['output'];
  id: Scalars['ID']['output'];
  /** True for an Owner or Manager still on a 4-digit PIN: the app reminds them to choose a 6-digit one (changeMyPin). Nothing is blocked. */
  mustChangePin: Scalars['Boolean']['output'];
  name: Scalars['String']['output'];
  /** Normalised to +255XXXXXXXXX. Owners always have one; staff may not. */
  phone?: Maybe<Scalars['String']['output']>;
  role: Role;
  /** Completed till sales since the 1st of this month, shop time. Owner only; null for others. */
  salesThisMonth?: Maybe<StaffSales>;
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
  AcceptInviteInput: AcceptInviteInput;
  AddPrintOrderPaymentInput: AddPrintOrderPaymentInput;
  AdjustStockInput: AdjustStockInput;
  AuditAction: AuditAction;
  AuditChange: ResolverTypeWrapper<AuditChange>;
  AuditEntityType: AuditEntityType;
  AuditLogEntry: ResolverTypeWrapper<AuditLogDoc>;
  AuditLogFilter: AuditLogFilter;
  AuditLogPage: ResolverTypeWrapper<Omit<AuditLogPage, 'items'> & { items: Array<ResolversTypes['AuditLogEntry']> }>;
  AuthPayload: ResolverTypeWrapper<Omit<AuthPayload, 'user'> & { user: ResolversTypes['User'] }>;
  Boolean: ResolverTypeWrapper<Scalars['Boolean']['output']>;
  CancelPrintOrderInput: CancelPrintOrderInput;
  Category: ResolverTypeWrapper<CategoryDoc>;
  ChangeMyPinInput: ChangeMyPinInput;
  CloseShiftInput: CloseShiftInput;
  CollectPrintOrderInput: CollectPrintOrderInput;
  CreateCategoryInput: CreateCategoryInput;
  CreateCustomerInput: CreateCustomerInput;
  CreatePrintOrderInput: CreatePrintOrderInput;
  CreateProductInput: CreateProductInput;
  CreateSaleInput: CreateSaleInput;
  CreateUserInput: CreateUserInput;
  Customer: ResolverTypeWrapper<CustomerDoc>;
  CustomerPage: ResolverTypeWrapper<Omit<CustomerPage, 'items'> & { items: Array<ResolversTypes['Customer']> }>;
  CustomerSummary: ResolverTypeWrapper<CustomerSummary>;
  DateTime: ResolverTypeWrapper<Scalars['DateTime']['output']>;
  DbStatus: DbStatus;
  Health: ResolverTypeWrapper<Health>;
  HourSales: ResolverTypeWrapper<HourSales>;
  ID: ResolverTypeWrapper<Scalars['ID']['output']>;
  ImportProductsInput: ImportProductsInput;
  Int: ResolverTypeWrapper<Scalars['Int']['output']>;
  Invite: ResolverTypeWrapper<InviteDoc>;
  InviteKind: InviteKind;
  InviteLink: ResolverTypeWrapper<CreatedLink>;
  InviteStaffInput: InviteStaffInput;
  LogSpoilageInput: LogSpoilageInput;
  LoginInput: LoginInput;
  LoginName: ResolverTypeWrapper<LoginName>;
  Misprint: ResolverTypeWrapper<MisprintRecord>;
  Money: ResolverTypeWrapper<Scalars['Money']['output']>;
  MovePrintJobInput: MovePrintJobInput;
  Mutation: ResolverTypeWrapper<Record<PropertyKey, never>>;
  OnlineCatalogue: ResolverTypeWrapper<OnlineCatalogueData>;
  OnlineCategory: ResolverTypeWrapper<CategoryDoc>;
  OnlineHold: ResolverTypeWrapper<OnlineHoldDoc>;
  OnlineHoldInput: OnlineHoldInput;
  OnlineHoldLine: ResolverTypeWrapper<OnlineHoldLine>;
  OnlineHoldPage: ResolverTypeWrapper<Omit<OnlineHoldPage, 'items'> & { items: Array<ResolversTypes['OnlineHold']> }>;
  OnlineHoldStatus: OnlineHoldStatus;
  OnlineLineInput: OnlineLineInput;
  OnlineProduct: ResolverTypeWrapper<ProductDoc>;
  OnlineReturnInput: OnlineReturnInput;
  OnlineVariant: ResolverTypeWrapper<VariantDoc>;
  OrderPayment: ResolverTypeWrapper<OrderPayment>;
  Payment: ResolverTypeWrapper<Payment>;
  PaymentInput: PaymentInput;
  PaymentMethod: PaymentMethod;
  PaymentTotal: ResolverTypeWrapper<PaymentTotal>;
  PricingSettings: ResolverTypeWrapper<PricingSettings>;
  PrintJob: ResolverTypeWrapper<PrintOrderDoc>;
  PrintJobFilter: PrintJobFilter;
  PrintLineKind: PrintLineKind;
  PrintOrder: ResolverTypeWrapper<PrintOrderDoc>;
  PrintOrderCancellation: ResolverTypeWrapper<PrintOrderCancellation>;
  PrintOrderCollection: ResolverTypeWrapper<PrintOrderCollection>;
  PrintOrderFilter: PrintOrderFilter;
  PrintOrderLine: ResolverTypeWrapper<PrintLineRecord>;
  PrintOrderPage: ResolverTypeWrapper<Omit<PrintOrderPage, 'items'> & { items: Array<ResolversTypes['PrintOrder']> }>;
  PrintOrderQuote: ResolverTypeWrapper<Quote>;
  PrintOrderQuoteInput: PrintOrderQuoteInput;
  PrintOrderStatus: PrintOrderStatus;
  PrintOrderSummary: ResolverTypeWrapper<PrintOrderSummary>;
  PrintPlacement: ResolverTypeWrapper<PrintPlacement>;
  PrintPlacementInput: PrintPlacementInput;
  PrintPosition: PrintPosition;
  PrintSize: PrintSize;
  PrintSizeQuantity: ResolverTypeWrapper<PrintSizeQuantity>;
  PrintSizeQuantityInput: PrintSizeQuantityInput;
  PrintStage: PrintStage;
  PrintStageEvent: ResolverTypeWrapper<PrintStageEvent>;
  Product: ResolverTypeWrapper<ProductDoc>;
  ProductColour: ResolverTypeWrapper<ProductColour>;
  ProductColourInput: ProductColourInput;
  ProductDeliveryInput: ProductDeliveryInput;
  ProductImport: ResolverTypeWrapper<Omit<ProductImport, 'created'> & { created: Array<ResolversTypes['Product']> }>;
  ProductSold: ResolverTypeWrapper<ProductSold>;
  ProductType: ProductType;
  Query: ResolverTypeWrapper<Record<PropertyKey, never>>;
  ReceiveDeliveriesInput: ReceiveDeliveriesInput;
  ReceiveDeliveryInput: ReceiveDeliveryInput;
  ReceiveStockInput: ReceiveStockInput;
  ReceivedColourInput: ReceivedColourInput;
  RecoverOwnerPinInput: RecoverOwnerPinInput;
  RefundSaleInput: RefundSaleInput;
  Report: ResolverTypeWrapper<ReportData>;
  ReportDay: ResolverTypeWrapper<ReportDay>;
  ReportInput: ReportInput;
  ReportMargin: ResolverTypeWrapper<ReportMargin>;
  ReportMoney: ResolverTypeWrapper<ReportMoney>;
  Role: Role;
  Sale: ResolverTypeWrapper<SaleDoc>;
  SaleFilter: SaleFilter;
  SaleLine: ResolverTypeWrapper<SaleLineRecord>;
  SaleLineInput: SaleLineInput;
  SalePage: ResolverTypeWrapper<Omit<SalePage, 'items'> & { items: Array<ResolversTypes['Sale']> }>;
  SaleRefund: ResolverTypeWrapper<SaleRefund>;
  SaleStatus: SaleStatus;
  SalesSummary: ResolverTypeWrapper<SalesSummary>;
  SetupStatus: ResolverTypeWrapper<SetupStatus>;
  Shift: ResolverTypeWrapper<ShiftDoc>;
  ShiftFilter: ShiftFilter;
  ShiftPage: ResolverTypeWrapper<Omit<ShiftPage, 'items'> & { items: Array<ResolversTypes['Shift']> }>;
  ShiftStatus: ShiftStatus;
  SignUpOwnerInput: SignUpOwnerInput;
  SignedUpload: ResolverTypeWrapper<SignedUpload>;
  Size: Size;
  SizeQuantityInput: SizeQuantityInput;
  StaffSales: ResolverTypeWrapper<SalesTotals>;
  StockAdjustReason: StockAdjustReason;
  StockMovement: ResolverTypeWrapper<StockMovementDoc>;
  StockMovementFilter: StockMovementFilter;
  StockMovementPage: ResolverTypeWrapper<Omit<StockMovementPage, 'items'> & { items: Array<ResolversTypes['StockMovement']> }>;
  StockReason: StockReason;
  StockSummary: ResolverTypeWrapper<StockSummary>;
  String: ResolverTypeWrapper<Scalars['String']['output']>;
  UnpaidBalances: ResolverTypeWrapper<Omit<UnpaidBalances, 'orders'> & { orders: Array<ResolversTypes['PrintOrder']> }>;
  UpdateCategoryInput: UpdateCategoryInput;
  UpdateCustomerInput: UpdateCustomerInput;
  UpdatePricingSettingsInput: UpdatePricingSettingsInput;
  UpdateProductInput: UpdateProductInput;
  UpdateUserInput: UpdateUserInput;
  User: ResolverTypeWrapper<UserDoc>;
  Variant: ResolverTypeWrapper<VariantDoc>;
};

/** Mapping between all available schema types and the resolvers parents */
export type ResolversParentTypes = {
  AcceptInviteInput: AcceptInviteInput;
  AddPrintOrderPaymentInput: AddPrintOrderPaymentInput;
  AdjustStockInput: AdjustStockInput;
  AuditChange: AuditChange;
  AuditLogEntry: AuditLogDoc;
  AuditLogFilter: AuditLogFilter;
  AuditLogPage: Omit<AuditLogPage, 'items'> & { items: Array<ResolversParentTypes['AuditLogEntry']> };
  AuthPayload: Omit<AuthPayload, 'user'> & { user: ResolversParentTypes['User'] };
  Boolean: Scalars['Boolean']['output'];
  CancelPrintOrderInput: CancelPrintOrderInput;
  Category: CategoryDoc;
  ChangeMyPinInput: ChangeMyPinInput;
  CloseShiftInput: CloseShiftInput;
  CollectPrintOrderInput: CollectPrintOrderInput;
  CreateCategoryInput: CreateCategoryInput;
  CreateCustomerInput: CreateCustomerInput;
  CreatePrintOrderInput: CreatePrintOrderInput;
  CreateProductInput: CreateProductInput;
  CreateSaleInput: CreateSaleInput;
  CreateUserInput: CreateUserInput;
  Customer: CustomerDoc;
  CustomerPage: Omit<CustomerPage, 'items'> & { items: Array<ResolversParentTypes['Customer']> };
  CustomerSummary: CustomerSummary;
  DateTime: Scalars['DateTime']['output'];
  Health: Health;
  HourSales: HourSales;
  ID: Scalars['ID']['output'];
  ImportProductsInput: ImportProductsInput;
  Int: Scalars['Int']['output'];
  Invite: InviteDoc;
  InviteLink: CreatedLink;
  InviteStaffInput: InviteStaffInput;
  LogSpoilageInput: LogSpoilageInput;
  LoginInput: LoginInput;
  LoginName: LoginName;
  Misprint: MisprintRecord;
  Money: Scalars['Money']['output'];
  MovePrintJobInput: MovePrintJobInput;
  Mutation: Record<PropertyKey, never>;
  OnlineCatalogue: OnlineCatalogueData;
  OnlineCategory: CategoryDoc;
  OnlineHold: OnlineHoldDoc;
  OnlineHoldInput: OnlineHoldInput;
  OnlineHoldLine: OnlineHoldLine;
  OnlineHoldPage: Omit<OnlineHoldPage, 'items'> & { items: Array<ResolversParentTypes['OnlineHold']> };
  OnlineLineInput: OnlineLineInput;
  OnlineProduct: ProductDoc;
  OnlineReturnInput: OnlineReturnInput;
  OnlineVariant: VariantDoc;
  OrderPayment: OrderPayment;
  Payment: Payment;
  PaymentInput: PaymentInput;
  PaymentTotal: PaymentTotal;
  PricingSettings: PricingSettings;
  PrintJob: PrintOrderDoc;
  PrintJobFilter: PrintJobFilter;
  PrintOrder: PrintOrderDoc;
  PrintOrderCancellation: PrintOrderCancellation;
  PrintOrderCollection: PrintOrderCollection;
  PrintOrderFilter: PrintOrderFilter;
  PrintOrderLine: PrintLineRecord;
  PrintOrderPage: Omit<PrintOrderPage, 'items'> & { items: Array<ResolversParentTypes['PrintOrder']> };
  PrintOrderQuote: Quote;
  PrintOrderQuoteInput: PrintOrderQuoteInput;
  PrintOrderSummary: PrintOrderSummary;
  PrintPlacement: PrintPlacement;
  PrintPlacementInput: PrintPlacementInput;
  PrintSizeQuantity: PrintSizeQuantity;
  PrintSizeQuantityInput: PrintSizeQuantityInput;
  PrintStageEvent: PrintStageEvent;
  Product: ProductDoc;
  ProductColour: ProductColour;
  ProductColourInput: ProductColourInput;
  ProductDeliveryInput: ProductDeliveryInput;
  ProductImport: Omit<ProductImport, 'created'> & { created: Array<ResolversParentTypes['Product']> };
  ProductSold: ProductSold;
  Query: Record<PropertyKey, never>;
  ReceiveDeliveriesInput: ReceiveDeliveriesInput;
  ReceiveDeliveryInput: ReceiveDeliveryInput;
  ReceiveStockInput: ReceiveStockInput;
  ReceivedColourInput: ReceivedColourInput;
  RecoverOwnerPinInput: RecoverOwnerPinInput;
  RefundSaleInput: RefundSaleInput;
  Report: ReportData;
  ReportDay: ReportDay;
  ReportInput: ReportInput;
  ReportMargin: ReportMargin;
  ReportMoney: ReportMoney;
  Sale: SaleDoc;
  SaleFilter: SaleFilter;
  SaleLine: SaleLineRecord;
  SaleLineInput: SaleLineInput;
  SalePage: Omit<SalePage, 'items'> & { items: Array<ResolversParentTypes['Sale']> };
  SaleRefund: SaleRefund;
  SalesSummary: SalesSummary;
  SetupStatus: SetupStatus;
  Shift: ShiftDoc;
  ShiftFilter: ShiftFilter;
  ShiftPage: Omit<ShiftPage, 'items'> & { items: Array<ResolversParentTypes['Shift']> };
  SignUpOwnerInput: SignUpOwnerInput;
  SignedUpload: SignedUpload;
  SizeQuantityInput: SizeQuantityInput;
  StaffSales: SalesTotals;
  StockMovement: StockMovementDoc;
  StockMovementFilter: StockMovementFilter;
  StockMovementPage: Omit<StockMovementPage, 'items'> & { items: Array<ResolversParentTypes['StockMovement']> };
  StockSummary: StockSummary;
  String: Scalars['String']['output'];
  UnpaidBalances: Omit<UnpaidBalances, 'orders'> & { orders: Array<ResolversParentTypes['PrintOrder']> };
  UpdateCategoryInput: UpdateCategoryInput;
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
  total?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
};

export type AuthPayloadResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['AuthPayload'] = ResolversParentTypes['AuthPayload']> = {
  expiresAt?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
  recoveryCode?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  user?: Resolver<ResolversTypes['User'], ParentType, ContextType>;
};

export type CategoryResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['Category'] = ResolversParentTypes['Category']> = {
  active?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  createdAt?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  name?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  updatedAt?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
};

export type CustomerResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['Customer'] = ResolversParentTypes['Customer']> = {
  balanceOwed?: Resolver<ResolversTypes['Money'], ParentType, ContextType>;
  createdAt?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  name?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  note?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  phone?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  updatedAt?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
};

export type CustomerPageResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['CustomerPage'] = ResolversParentTypes['CustomerPage']> = {
  items?: Resolver<Array<ResolversTypes['Customer']>, ParentType, ContextType>;
  total?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
};

export type CustomerSummaryResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['CustomerSummary'] = ResolversParentTypes['CustomerSummary']> = {
  newThisMonth?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  owingCount?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  owingTotal?: Resolver<ResolversTypes['Money'], ParentType, ContextType>;
  total?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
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

export type HourSalesResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['HourSales'] = ResolversParentTypes['HourSales']> = {
  hour?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  salesCount?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
};

export type InviteResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['Invite'] = ResolversParentTypes['Invite']> = {
  createdAt?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
  expiresAt?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  kind?: Resolver<ResolversTypes['InviteKind'], ParentType, ContextType>;
  name?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  role?: Resolver<ResolversTypes['Role'], ParentType, ContextType>;
  userId?: Resolver<Maybe<ResolversTypes['ID']>, ParentType, ContextType>;
};

export type InviteLinkResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['InviteLink'] = ResolversParentTypes['InviteLink']> = {
  invite?: Resolver<ResolversTypes['Invite'], ParentType, ContextType>;
  token?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
};

export type LoginNameResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['LoginName'] = ResolversParentTypes['LoginName']> = {
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  name?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
};

export type MisprintResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['Misprint'] = ResolversParentTypes['Misprint']> = {
  actorName?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  at?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
  quantity?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  reason?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  size?: Resolver<ResolversTypes['Size'], ParentType, ContextType>;
  sku?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  wasteCost?: Resolver<Maybe<ResolversTypes['Money']>, ParentType, ContextType>;
};

export interface MoneyScalarConfig extends GraphQLScalarTypeConfig<ResolversTypes['Money'], any> {
  name: 'Money';
}

export type MutationResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['Mutation'] = ResolversParentTypes['Mutation']> = {
  acceptInvite?: Resolver<ResolversTypes['AuthPayload'], ParentType, ContextType, RequireFields<MutationAcceptInviteArgs, 'input'>>;
  addPrintOrderPayment?: Resolver<ResolversTypes['PrintOrder'], ParentType, ContextType, RequireFields<MutationAddPrintOrderPaymentArgs, 'id' | 'input'>>;
  adjustStock?: Resolver<ResolversTypes['Variant'], ParentType, ContextType, RequireFields<MutationAdjustStockArgs, 'input'>>;
  cancelInvite?: Resolver<ResolversTypes['Invite'], ParentType, ContextType, RequireFields<MutationCancelInviteArgs, 'id'>>;
  cancelPrintOrder?: Resolver<ResolversTypes['PrintOrder'], ParentType, ContextType, RequireFields<MutationCancelPrintOrderArgs, 'id' | 'input'>>;
  changeMyPin?: Resolver<ResolversTypes['AuthPayload'], ParentType, ContextType, RequireFields<MutationChangeMyPinArgs, 'input'>>;
  closeShift?: Resolver<ResolversTypes['Shift'], ParentType, ContextType, RequireFields<MutationCloseShiftArgs, 'id' | 'input'>>;
  collectPrintOrder?: Resolver<ResolversTypes['PrintOrder'], ParentType, ContextType, RequireFields<MutationCollectPrintOrderArgs, 'id'>>;
  createCategory?: Resolver<ResolversTypes['Category'], ParentType, ContextType, RequireFields<MutationCreateCategoryArgs, 'input'>>;
  createCustomer?: Resolver<ResolversTypes['Customer'], ParentType, ContextType, RequireFields<MutationCreateCustomerArgs, 'input'>>;
  createPrintOrder?: Resolver<ResolversTypes['PrintOrder'], ParentType, ContextType, RequireFields<MutationCreatePrintOrderArgs, 'input'>>;
  createProduct?: Resolver<ResolversTypes['Product'], ParentType, ContextType, RequireFields<MutationCreateProductArgs, 'input'>>;
  createSale?: Resolver<ResolversTypes['Sale'], ParentType, ContextType, RequireFields<MutationCreateSaleArgs, 'input'>>;
  createUser?: Resolver<ResolversTypes['User'], ParentType, ContextType, RequireFields<MutationCreateUserArgs, 'input'>>;
  deactivateUser?: Resolver<ResolversTypes['User'], ParentType, ContextType, RequireFields<MutationDeactivateUserArgs, 'id'>>;
  importProducts?: Resolver<ResolversTypes['ProductImport'], ParentType, ContextType, RequireFields<MutationImportProductsArgs, 'input'>>;
  inviteStaff?: Resolver<ResolversTypes['InviteLink'], ParentType, ContextType, RequireFields<MutationInviteStaffArgs, 'input'>>;
  logSpoilage?: Resolver<ResolversTypes['PrintJob'], ParentType, ContextType, RequireFields<MutationLogSpoilageArgs, 'id' | 'input'>>;
  login?: Resolver<ResolversTypes['AuthPayload'], ParentType, ContextType, RequireFields<MutationLoginArgs, 'input'>>;
  logout?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  movePrintJob?: Resolver<ResolversTypes['PrintJob'], ParentType, ContextType, RequireFields<MutationMovePrintJobArgs, 'id' | 'input'>>;
  newRecoveryCode?: Resolver<ResolversTypes['String'], ParentType, ContextType, RequireFields<MutationNewRecoveryCodeArgs, 'pin'>>;
  onlineConfirm?: Resolver<ResolversTypes['OnlineHold'], ParentType, ContextType, RequireFields<MutationOnlineConfirmArgs, 'requestId'>>;
  onlineHold?: Resolver<ResolversTypes['OnlineHold'], ParentType, ContextType, RequireFields<MutationOnlineHoldArgs, 'input'>>;
  onlineRelease?: Resolver<Maybe<ResolversTypes['OnlineHold']>, ParentType, ContextType, RequireFields<MutationOnlineReleaseArgs, 'requestId'>>;
  onlineReturn?: Resolver<ResolversTypes['OnlineHold'], ParentType, ContextType, RequireFields<MutationOnlineReturnArgs, 'input'>>;
  onlineSell?: Resolver<ResolversTypes['OnlineHold'], ParentType, ContextType, RequireFields<MutationOnlineSellArgs, 'requestId'>>;
  pinResetLink?: Resolver<ResolversTypes['InviteLink'], ParentType, ContextType, RequireFields<MutationPinResetLinkArgs, 'userId'>>;
  receiveDeliveries?: Resolver<Array<ResolversTypes['Variant']>, ParentType, ContextType, RequireFields<MutationReceiveDeliveriesArgs, 'input'>>;
  receiveDelivery?: Resolver<Array<ResolversTypes['Variant']>, ParentType, ContextType, RequireFields<MutationReceiveDeliveryArgs, 'input'>>;
  receiveStock?: Resolver<Array<ResolversTypes['Variant']>, ParentType, ContextType, RequireFields<MutationReceiveStockArgs, 'input'>>;
  recoverOwnerPin?: Resolver<ResolversTypes['AuthPayload'], ParentType, ContextType, RequireFields<MutationRecoverOwnerPinArgs, 'input'>>;
  refundSale?: Resolver<ResolversTypes['Sale'], ParentType, ContextType, RequireFields<MutationRefundSaleArgs, 'id' | 'input'>>;
  signUpOwner?: Resolver<ResolversTypes['AuthPayload'], ParentType, ContextType, RequireFields<MutationSignUpOwnerArgs, 'input'>>;
  signUpload?: Resolver<ResolversTypes['SignedUpload'], ParentType, ContextType>;
  startShift?: Resolver<ResolversTypes['Shift'], ParentType, ContextType>;
  updateCategory?: Resolver<ResolversTypes['Category'], ParentType, ContextType, RequireFields<MutationUpdateCategoryArgs, 'id' | 'input'>>;
  updateCustomer?: Resolver<ResolversTypes['Customer'], ParentType, ContextType, RequireFields<MutationUpdateCustomerArgs, 'id' | 'input'>>;
  updatePricingSettings?: Resolver<ResolversTypes['PricingSettings'], ParentType, ContextType, RequireFields<MutationUpdatePricingSettingsArgs, 'input'>>;
  updateProduct?: Resolver<ResolversTypes['Product'], ParentType, ContextType, RequireFields<MutationUpdateProductArgs, 'id' | 'input'>>;
  updateUser?: Resolver<ResolversTypes['User'], ParentType, ContextType, RequireFields<MutationUpdateUserArgs, 'id' | 'input'>>;
};

export type OnlineCatalogueResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['OnlineCatalogue'] = ResolversParentTypes['OnlineCatalogue']> = {
  categories?: Resolver<Array<ResolversTypes['OnlineCategory']>, ParentType, ContextType>;
  products?: Resolver<Array<ResolversTypes['OnlineProduct']>, ParentType, ContextType>;
  until?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
  variants?: Resolver<Array<ResolversTypes['OnlineVariant']>, ParentType, ContextType>;
};

export type OnlineCategoryResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['OnlineCategory'] = ResolversParentTypes['OnlineCategory']> = {
  active?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  name?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  updatedAt?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
};

export type OnlineHoldResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['OnlineHold'] = ResolversParentTypes['OnlineHold']> = {
  createdAt?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
  expiresAt?: Resolver<Maybe<ResolversTypes['DateTime']>, ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  lines?: Resolver<Array<ResolversTypes['OnlineHoldLine']>, ParentType, ContextType>;
  reference?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  requestId?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  status?: Resolver<ResolversTypes['OnlineHoldStatus'], ParentType, ContextType>;
  updatedAt?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
  variants?: Resolver<Array<ResolversTypes['OnlineVariant']>, ParentType, ContextType>;
};

export type OnlineHoldLineResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['OnlineHoldLine'] = ResolversParentTypes['OnlineHoldLine']> = {
  quantity?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  returned?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  sku?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
};

export type OnlineHoldPageResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['OnlineHoldPage'] = ResolversParentTypes['OnlineHoldPage']> = {
  items?: Resolver<Array<ResolversTypes['OnlineHold']>, ParentType, ContextType>;
  total?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
};

export type OnlineProductResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['OnlineProduct'] = ResolversParentTypes['OnlineProduct']> = {
  active?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  categoryId?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  code?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  colours?: Resolver<Array<ResolversTypes['ProductColour']>, ParentType, ContextType>;
  cost?: Resolver<ResolversTypes['Money'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  name?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  price?: Resolver<ResolversTypes['Money'], ParentType, ContextType>;
  type?: Resolver<ResolversTypes['ProductType'], ParentType, ContextType>;
  updatedAt?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
};

export type OnlineVariantResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['OnlineVariant'] = ResolversParentTypes['OnlineVariant']> = {
  available?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  colour?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  colourKey?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  onHand?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  productId?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  reserved?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  size?: Resolver<ResolversTypes['Size'], ParentType, ContextType>;
  sku?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  stockVersion?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  updatedAt?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
};

export type OrderPaymentResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['OrderPayment'] = ResolversParentTypes['OrderPayment']> = {
  amount?: Resolver<ResolversTypes['Money'], ParentType, ContextType>;
  cashierName?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  method?: Resolver<ResolversTypes['PaymentMethod'], ParentType, ContextType>;
  paidAt?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
  reference?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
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

export type PrintJobResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['PrintJob'] = ResolversParentTypes['PrintJob']> = {
  colour?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  customerName?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  designUrl?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  dueDate?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
  history?: Resolver<Array<ResolversTypes['PrintStageEvent']>, ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  misprints?: Resolver<Array<ResolversTypes['Misprint']>, ParentType, ContextType>;
  notes?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  number?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  overdue?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  placements?: Resolver<Array<ResolversTypes['PrintPlacement']>, ParentType, ContextType>;
  productName?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  rush?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  sheets?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  shirtCount?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  sizes?: Resolver<Array<ResolversTypes['PrintSizeQuantity']>, ParentType, ContextType>;
  stage?: Resolver<ResolversTypes['PrintStage'], ParentType, ContextType>;
};

export type PrintOrderResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['PrintOrder'] = ResolversParentTypes['PrintOrder']> = {
  balance?: Resolver<ResolversTypes['Money'], ParentType, ContextType>;
  cancellation?: Resolver<Maybe<ResolversTypes['PrintOrderCancellation']>, ParentType, ContextType>;
  collected?: Resolver<Maybe<ResolversTypes['PrintOrderCollection']>, ParentType, ContextType>;
  colour?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  createdAt?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
  createdByName?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  customer?: Resolver<ResolversTypes['Customer'], ParentType, ContextType>;
  depositDue?: Resolver<ResolversTypes['Money'], ParentType, ContextType>;
  depositPercent?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  designUrl?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  dueDate?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  lines?: Resolver<Array<ResolversTypes['PrintOrderLine']>, ParentType, ContextType>;
  notes?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  number?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  overdue?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  paid?: Resolver<ResolversTypes['Money'], ParentType, ContextType>;
  payments?: Resolver<Array<ResolversTypes['OrderPayment']>, ParentType, ContextType>;
  placements?: Resolver<Array<ResolversTypes['PrintPlacement']>, ParentType, ContextType>;
  productName?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  readyAt?: Resolver<Maybe<ResolversTypes['DateTime']>, ParentType, ContextType>;
  rush?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  shirtCount?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  stage?: Resolver<ResolversTypes['PrintStage'], ParentType, ContextType>;
  status?: Resolver<ResolversTypes['PrintOrderStatus'], ParentType, ContextType>;
  total?: Resolver<ResolversTypes['Money'], ParentType, ContextType>;
  uncollected?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
};

export type PrintOrderCancellationResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['PrintOrderCancellation'] = ResolversParentTypes['PrintOrderCancellation']> = {
  actorName?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  cancelledAt?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
  reason?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  refunds?: Resolver<Array<ResolversTypes['Payment']>, ParentType, ContextType>;
};

export type PrintOrderCollectionResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['PrintOrderCollection'] = ResolversParentTypes['PrintOrderCollection']> = {
  actorName?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  at?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
};

export type PrintOrderLineResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['PrintOrderLine'] = ResolversParentTypes['PrintOrderLine']> = {
  costAtSale?: Resolver<Maybe<ResolversTypes['Money']>, ParentType, ContextType>;
  kind?: Resolver<ResolversTypes['PrintLineKind'], ParentType, ContextType>;
  lineTotal?: Resolver<ResolversTypes['Money'], ParentType, ContextType>;
  quantity?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  size?: Resolver<Maybe<ResolversTypes['Size']>, ParentType, ContextType>;
  sku?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  unitPrice?: Resolver<ResolversTypes['Money'], ParentType, ContextType>;
};

export type PrintOrderPageResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['PrintOrderPage'] = ResolversParentTypes['PrintOrderPage']> = {
  items?: Resolver<Array<ResolversTypes['PrintOrder']>, ParentType, ContextType>;
  total?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
};

export type PrintOrderQuoteResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['PrintOrderQuote'] = ResolversParentTypes['PrintOrderQuote']> = {
  depositDue?: Resolver<ResolversTypes['Money'], ParentType, ContextType>;
  lines?: Resolver<Array<ResolversTypes['PrintOrderLine']>, ParentType, ContextType>;
  total?: Resolver<ResolversTypes['Money'], ParentType, ContextType>;
};

export type PrintOrderSummaryResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['PrintOrderSummary'] = ResolversParentTypes['PrintOrderSummary']> = {
  lateCount?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  openCount?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  owingCount?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  owingTotal?: Resolver<ResolversTypes['Money'], ParentType, ContextType>;
  readyCount?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
};

export type PrintPlacementResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['PrintPlacement'] = ResolversParentTypes['PrintPlacement']> = {
  position?: Resolver<ResolversTypes['PrintPosition'], ParentType, ContextType>;
  printSize?: Resolver<ResolversTypes['PrintSize'], ParentType, ContextType>;
};

export type PrintSizeQuantityResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['PrintSizeQuantity'] = ResolversParentTypes['PrintSizeQuantity']> = {
  quantity?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  size?: Resolver<ResolversTypes['Size'], ParentType, ContextType>;
};

export type PrintStageEventResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['PrintStageEvent'] = ResolversParentTypes['PrintStageEvent']> = {
  actorName?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  at?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
  note?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  stage?: Resolver<ResolversTypes['PrintStage'], ParentType, ContextType>;
};

export type ProductResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['Product'] = ResolversParentTypes['Product']> = {
  active?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  category?: Resolver<ResolversTypes['Category'], ParentType, ContextType>;
  code?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  colours?: Resolver<Array<ResolversTypes['ProductColour']>, ParentType, ContextType>;
  cost?: Resolver<Maybe<ResolversTypes['Money']>, ParentType, ContextType>;
  createdAt?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  lowStockLevel?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  name?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  price?: Resolver<ResolversTypes['Money'], ParentType, ContextType>;
  type?: Resolver<ResolversTypes['ProductType'], ParentType, ContextType>;
  updatedAt?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
};

export type ProductColourResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['ProductColour'] = ResolversParentTypes['ProductColour']> = {
  hex?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  key?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  name?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
};

export type ProductImportResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['ProductImport'] = ResolversParentTypes['ProductImport']> = {
  created?: Resolver<Array<ResolversTypes['Product']>, ParentType, ContextType>;
  skipped?: Resolver<Array<ResolversTypes['String']>, ParentType, ContextType>;
};

export type ProductSoldResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['ProductSold'] = ResolversParentTypes['ProductSold']> = {
  productName?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  quantity?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
};

export type QueryResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['Query'] = ResolversParentTypes['Query']> = {
  auditLog?: Resolver<ResolversTypes['AuditLogPage'], ParentType, ContextType, RequireFields<QueryAuditLogArgs, 'first' | 'offset'>>;
  categories?: Resolver<Array<ResolversTypes['Category']>, ParentType, ContextType, RequireFields<QueryCategoriesArgs, 'includeInactive'>>;
  customer?: Resolver<ResolversTypes['Customer'], ParentType, ContextType, RequireFields<QueryCustomerArgs, 'id'>>;
  customerSummary?: Resolver<ResolversTypes['CustomerSummary'], ParentType, ContextType>;
  customers?: Resolver<ResolversTypes['CustomerPage'], ParentType, ContextType, RequireFields<QueryCustomersArgs, 'first' | 'offset'>>;
  health?: Resolver<ResolversTypes['Health'], ParentType, ContextType>;
  invite?: Resolver<ResolversTypes['Invite'], ParentType, ContextType, RequireFields<QueryInviteArgs, 'token'>>;
  invites?: Resolver<Array<ResolversTypes['Invite']>, ParentType, ContextType>;
  loginNames?: Resolver<Array<ResolversTypes['LoginName']>, ParentType, ContextType>;
  lowStock?: Resolver<Array<ResolversTypes['Variant']>, ParentType, ContextType>;
  me?: Resolver<ResolversTypes['User'], ParentType, ContextType>;
  myShift?: Resolver<Maybe<ResolversTypes['Shift']>, ParentType, ContextType>;
  onlineCatalogue?: Resolver<ResolversTypes['OnlineCatalogue'], ParentType, ContextType, Partial<QueryOnlineCatalogueArgs>>;
  onlineHolds?: Resolver<ResolversTypes['OnlineHoldPage'], ParentType, ContextType, RequireFields<QueryOnlineHoldsArgs, 'first' | 'offset'>>;
  pricingSettings?: Resolver<ResolversTypes['PricingSettings'], ParentType, ContextType>;
  printJob?: Resolver<ResolversTypes['PrintJob'], ParentType, ContextType, RequireFields<QueryPrintJobArgs, 'id'>>;
  printJobs?: Resolver<Array<ResolversTypes['PrintJob']>, ParentType, ContextType, Partial<QueryPrintJobsArgs>>;
  printOrder?: Resolver<ResolversTypes['PrintOrder'], ParentType, ContextType, RequireFields<QueryPrintOrderArgs, 'id'>>;
  printOrderSummary?: Resolver<ResolversTypes['PrintOrderSummary'], ParentType, ContextType>;
  printOrders?: Resolver<ResolversTypes['PrintOrderPage'], ParentType, ContextType, RequireFields<QueryPrintOrdersArgs, 'first' | 'offset'>>;
  product?: Resolver<ResolversTypes['Product'], ParentType, ContextType, RequireFields<QueryProductArgs, 'id'>>;
  products?: Resolver<Array<ResolversTypes['Product']>, ParentType, ContextType, RequireFields<QueryProductsArgs, 'includeInactive'>>;
  quotePrintOrder?: Resolver<ResolversTypes['PrintOrderQuote'], ParentType, ContextType, RequireFields<QueryQuotePrintOrderArgs, 'input'>>;
  report?: Resolver<ResolversTypes['Report'], ParentType, ContextType, RequireFields<QueryReportArgs, 'input'>>;
  sale?: Resolver<ResolversTypes['Sale'], ParentType, ContextType, RequireFields<QuerySaleArgs, 'id'>>;
  sales?: Resolver<ResolversTypes['SalePage'], ParentType, ContextType, RequireFields<QuerySalesArgs, 'first' | 'offset'>>;
  salesSummary?: Resolver<ResolversTypes['SalesSummary'], ParentType, ContextType, Partial<QuerySalesSummaryArgs>>;
  setupStatus?: Resolver<ResolversTypes['SetupStatus'], ParentType, ContextType>;
  shift?: Resolver<ResolversTypes['Shift'], ParentType, ContextType, RequireFields<QueryShiftArgs, 'id'>>;
  shifts?: Resolver<ResolversTypes['ShiftPage'], ParentType, ContextType, RequireFields<QueryShiftsArgs, 'first' | 'offset'>>;
  stock?: Resolver<Array<ResolversTypes['Variant']>, ParentType, ContextType, Partial<QueryStockArgs>>;
  stockMovements?: Resolver<ResolversTypes['StockMovementPage'], ParentType, ContextType, RequireFields<QueryStockMovementsArgs, 'first' | 'offset'>>;
  uploadsEnabled?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  users?: Resolver<Array<ResolversTypes['User']>, ParentType, ContextType>;
};

export type ReportResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['Report'] = ResolversParentTypes['Report']> = {
  biggestSale?: Resolver<ResolversTypes['Money'], ParentType, ContextType>;
  byHour?: Resolver<Array<ResolversTypes['HourSales']>, ParentType, ContextType>;
  byMethod?: Resolver<Array<ResolversTypes['PaymentTotal']>, ParentType, ContextType>;
  cashDifference?: Resolver<ResolversTypes['Money'], ParentType, ContextType>;
  days?: Resolver<Array<ResolversTypes['ReportDay']>, ParentType, ContextType>;
  from?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  margin?: Resolver<ResolversTypes['ReportMargin'], ParentType, ContextType>;
  money?: Resolver<ResolversTypes['ReportMoney'], ParentType, ContextType>;
  printOrdersTaken?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  shifts?: Resolver<Array<ResolversTypes['Shift']>, ParentType, ContextType>;
  shirtsSold?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  stock?: Resolver<ResolversTypes['StockSummary'], ParentType, ContextType>;
  to?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  topSellers?: Resolver<Array<ResolversTypes['ProductSold']>, ParentType, ContextType>;
  unpaid?: Resolver<ResolversTypes['UnpaidBalances'], ParentType, ContextType>;
};

export type ReportDayResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['ReportDay'] = ResolversParentTypes['ReportDay']> = {
  date?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  printNet?: Resolver<ResolversTypes['Money'], ParentType, ContextType>;
  salesCount?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  tillNet?: Resolver<ResolversTypes['Money'], ParentType, ContextType>;
  total?: Resolver<ResolversTypes['Money'], ParentType, ContextType>;
};

export type ReportMarginResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['ReportMargin'] = ResolversParentTypes['ReportMargin']> = {
  cost?: Resolver<ResolversTypes['Money'], ParentType, ContextType>;
  profit?: Resolver<ResolversTypes['Money'], ParentType, ContextType>;
  revenue?: Resolver<ResolversTypes['Money'], ParentType, ContextType>;
};

export type ReportMoneyResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['ReportMoney'] = ResolversParentTypes['ReportMoney']> = {
  printPayments?: Resolver<ResolversTypes['Money'], ParentType, ContextType>;
  printRefunds?: Resolver<ResolversTypes['Money'], ParentType, ContextType>;
  salesCount?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  tillRefunds?: Resolver<ResolversTypes['Money'], ParentType, ContextType>;
  tillSales?: Resolver<ResolversTypes['Money'], ParentType, ContextType>;
  total?: Resolver<ResolversTypes['Money'], ParentType, ContextType>;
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
  total?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
};

export type SaleRefundResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['SaleRefund'] = ResolversParentTypes['SaleRefund']> = {
  actorName?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  reason?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  refundedAt?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
};

export type SalesSummaryResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['SalesSummary'] = ResolversParentTypes['SalesSummary']> = {
  completedCount?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  completedTotal?: Resolver<ResolversTypes['Money'], ParentType, ContextType>;
  refundedCount?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  refundedTotal?: Resolver<ResolversTypes['Money'], ParentType, ContextType>;
  shirtsSold?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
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
  total?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
};

export type SignedUploadResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['SignedUpload'] = ResolversParentTypes['SignedUpload']> = {
  allowedFormats?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  apiKey?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  folder?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  maxBytes?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  signature?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  timestamp?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  uploadUrl?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
};

export type StaffSalesResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['StaffSales'] = ResolversParentTypes['StaffSales']> = {
  count?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  total?: Resolver<ResolversTypes['Money'], ParentType, ContextType>;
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
  total?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
};

export type StockSummaryResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['StockSummary'] = ResolversParentTypes['StockSummary']> = {
  available?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  costValue?: Resolver<ResolversTypes['Money'], ParentType, ContextType>;
  lowCount?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  onHand?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  outCount?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  priceValue?: Resolver<ResolversTypes['Money'], ParentType, ContextType>;
  reserved?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
};

export type UnpaidBalancesResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['UnpaidBalances'] = ResolversParentTypes['UnpaidBalances']> = {
  count?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  orders?: Resolver<Array<ResolversTypes['PrintOrder']>, ParentType, ContextType>;
  total?: Resolver<ResolversTypes['Money'], ParentType, ContextType>;
};

export type UserResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['User'] = ResolversParentTypes['User']> = {
  active?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  createdAt?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
  hasRecoveryCode?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  mustChangePin?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  name?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  phone?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  role?: Resolver<ResolversTypes['Role'], ParentType, ContextType>;
  salesThisMonth?: Resolver<Maybe<ResolversTypes['StaffSales']>, ParentType, ContextType>;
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
  Category?: CategoryResolvers<ContextType>;
  Customer?: CustomerResolvers<ContextType>;
  CustomerPage?: CustomerPageResolvers<ContextType>;
  CustomerSummary?: CustomerSummaryResolvers<ContextType>;
  DateTime?: GraphQLScalarType;
  Health?: HealthResolvers<ContextType>;
  HourSales?: HourSalesResolvers<ContextType>;
  Invite?: InviteResolvers<ContextType>;
  InviteLink?: InviteLinkResolvers<ContextType>;
  LoginName?: LoginNameResolvers<ContextType>;
  Misprint?: MisprintResolvers<ContextType>;
  Money?: GraphQLScalarType;
  Mutation?: MutationResolvers<ContextType>;
  OnlineCatalogue?: OnlineCatalogueResolvers<ContextType>;
  OnlineCategory?: OnlineCategoryResolvers<ContextType>;
  OnlineHold?: OnlineHoldResolvers<ContextType>;
  OnlineHoldLine?: OnlineHoldLineResolvers<ContextType>;
  OnlineHoldPage?: OnlineHoldPageResolvers<ContextType>;
  OnlineProduct?: OnlineProductResolvers<ContextType>;
  OnlineVariant?: OnlineVariantResolvers<ContextType>;
  OrderPayment?: OrderPaymentResolvers<ContextType>;
  Payment?: PaymentResolvers<ContextType>;
  PaymentTotal?: PaymentTotalResolvers<ContextType>;
  PricingSettings?: PricingSettingsResolvers<ContextType>;
  PrintJob?: PrintJobResolvers<ContextType>;
  PrintOrder?: PrintOrderResolvers<ContextType>;
  PrintOrderCancellation?: PrintOrderCancellationResolvers<ContextType>;
  PrintOrderCollection?: PrintOrderCollectionResolvers<ContextType>;
  PrintOrderLine?: PrintOrderLineResolvers<ContextType>;
  PrintOrderPage?: PrintOrderPageResolvers<ContextType>;
  PrintOrderQuote?: PrintOrderQuoteResolvers<ContextType>;
  PrintOrderSummary?: PrintOrderSummaryResolvers<ContextType>;
  PrintPlacement?: PrintPlacementResolvers<ContextType>;
  PrintSizeQuantity?: PrintSizeQuantityResolvers<ContextType>;
  PrintStageEvent?: PrintStageEventResolvers<ContextType>;
  Product?: ProductResolvers<ContextType>;
  ProductColour?: ProductColourResolvers<ContextType>;
  ProductImport?: ProductImportResolvers<ContextType>;
  ProductSold?: ProductSoldResolvers<ContextType>;
  Query?: QueryResolvers<ContextType>;
  Report?: ReportResolvers<ContextType>;
  ReportDay?: ReportDayResolvers<ContextType>;
  ReportMargin?: ReportMarginResolvers<ContextType>;
  ReportMoney?: ReportMoneyResolvers<ContextType>;
  Sale?: SaleResolvers<ContextType>;
  SaleLine?: SaleLineResolvers<ContextType>;
  SalePage?: SalePageResolvers<ContextType>;
  SaleRefund?: SaleRefundResolvers<ContextType>;
  SalesSummary?: SalesSummaryResolvers<ContextType>;
  SetupStatus?: SetupStatusResolvers<ContextType>;
  Shift?: ShiftResolvers<ContextType>;
  ShiftPage?: ShiftPageResolvers<ContextType>;
  SignedUpload?: SignedUploadResolvers<ContextType>;
  StaffSales?: StaffSalesResolvers<ContextType>;
  StockMovement?: StockMovementResolvers<ContextType>;
  StockMovementPage?: StockMovementPageResolvers<ContextType>;
  StockSummary?: StockSummaryResolvers<ContextType>;
  UnpaidBalances?: UnpaidBalancesResolvers<ContextType>;
  User?: UserResolvers<ContextType>;
  Variant?: VariantResolvers<ContextType>;
};

