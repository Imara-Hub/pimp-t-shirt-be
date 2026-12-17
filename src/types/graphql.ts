import type { GraphQLResolveInfo, GraphQLScalarType, GraphQLScalarTypeConfig } from 'graphql';
import type { UserDoc } from '../modules/users/model.ts';
import type { AuditLogDoc } from '../modules/audit/model.ts';
import type { ProductDoc, PrintPriceDoc } from '../modules/catalogue/model.ts';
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

export type AuditAction =
  /** The design fee or rush fee changed. */
  | 'PRICING_UPDATED'
  /** A DTF print price or cost was set. */
  | 'PRINT_PRICE_SET'
  | 'PRODUCT_CREATED'
  | 'PRODUCT_UPDATED'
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
  | 'USER';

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

export type CreateProductInput = {
  cost: Scalars['Money']['input'];
  lowStockLevel: Scalars['Int']['input'];
  name: Scalars['String']['input'];
  price: Scalars['Money']['input'];
  type: ProductType;
};

export type CreateUserInput = {
  name: Scalars['String']['input'];
  /** Tanzanian mobile number, e.g. 0712345678. */
  phone: Scalars['String']['input'];
  /** 4 or 6 digits. */
  pin: Scalars['String']['input'];
  role: Role;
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
  /** Owner or Manager. */
  createProduct: Product;
  /** Owner only. */
  createUser: User;
  /** Owner only. The user can no longer log in; their current token stops working at once. */
  deactivateUser: User;
  /** Public. 5 wrong PINs lock the account for 15 minutes. */
  login: AuthPayload;
  /** Owner or Manager. Creates or replaces the price for one print size and number of sides. */
  setPrintPrice: PrintPrice;
  /** Public, and works only once: creates the first Owner while the shop has no accounts, and logs them in. */
  signUpOwner: AuthPayload;
  /** Owner or Manager. */
  updatePricingSettings: PricingSettings;
  /** Owner or Manager. Set `active: false` to stop selling a product; it is never deleted. */
  updateProduct: Product;
  /** Owner only. */
  updateUser: User;
};


export type MutationCreateProductArgs = {
  input: CreateProductInput;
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


export type MutationSetPrintPriceArgs = {
  input: SetPrintPriceInput;
};


export type MutationSignUpOwnerArgs = {
  input: SignUpOwnerInput;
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
  /** Public liveness check. No login required. */
  health: Health;
  /** The logged-in user. */
  me: User;
  pricingSettings: PricingSettings;
  /** Every print price that has been set, by print size then sides. */
  printPrices: Array<PrintPrice>;
  product: Product;
  /** Products by name, active only unless includeInactive. `search` matches the name or code. */
  products: Array<Product>;
  /** Public. */
  setupStatus: SetupStatus;
  /** All staff accounts, active first, then by name. Owner only. */
  users: Array<User>;
};


export type QueryAuditLogArgs = {
  after?: InputMaybe<Scalars['ID']['input']>;
  filter?: InputMaybe<AuditLogFilter>;
  first?: InputMaybe<Scalars['Int']['input']>;
};


export type QueryProductArgs = {
  id: Scalars['ID']['input'];
};


export type QueryProductsArgs = {
  includeInactive?: InputMaybe<Scalars['Boolean']['input']>;
  search?: InputMaybe<Scalars['String']['input']>;
  type?: InputMaybe<ProductType>;
};

export type Role =
  | 'CASHIER'
  | 'MANAGER'
  | 'OWNER'
  | 'PRINT_OPERATOR';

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

export type SignUpOwnerInput = {
  name: Scalars['String']['input'];
  /** Tanzanian mobile number, e.g. 0712345678. */
  phone: Scalars['String']['input'];
  /** 4 or 6 digits. */
  pin: Scalars['String']['input'];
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
  AuditAction: AuditAction;
  AuditChange: ResolverTypeWrapper<AuditChange>;
  AuditEntityType: AuditEntityType;
  AuditLogEntry: ResolverTypeWrapper<AuditLogDoc>;
  AuditLogFilter: AuditLogFilter;
  AuditLogPage: ResolverTypeWrapper<Omit<AuditLogPage, 'items'> & { items: Array<ResolversTypes['AuditLogEntry']> }>;
  AuthPayload: ResolverTypeWrapper<Omit<AuthPayload, 'user'> & { user: ResolversTypes['User'] }>;
  Boolean: ResolverTypeWrapper<Scalars['Boolean']['output']>;
  CreateProductInput: CreateProductInput;
  CreateUserInput: CreateUserInput;
  DateTime: ResolverTypeWrapper<Scalars['DateTime']['output']>;
  DbStatus: DbStatus;
  Health: ResolverTypeWrapper<Health>;
  ID: ResolverTypeWrapper<Scalars['ID']['output']>;
  Int: ResolverTypeWrapper<Scalars['Int']['output']>;
  LoginInput: LoginInput;
  Money: ResolverTypeWrapper<Scalars['Money']['output']>;
  Mutation: ResolverTypeWrapper<Record<PropertyKey, never>>;
  PricingSettings: ResolverTypeWrapper<PricingSettings>;
  PrintPrice: ResolverTypeWrapper<PrintPriceDoc>;
  PrintSize: PrintSize;
  Product: ResolverTypeWrapper<ProductDoc>;
  ProductType: ProductType;
  Query: ResolverTypeWrapper<Record<PropertyKey, never>>;
  Role: Role;
  SetPrintPriceInput: SetPrintPriceInput;
  SetupStatus: ResolverTypeWrapper<SetupStatus>;
  SignUpOwnerInput: SignUpOwnerInput;
  String: ResolverTypeWrapper<Scalars['String']['output']>;
  UpdatePricingSettingsInput: UpdatePricingSettingsInput;
  UpdateProductInput: UpdateProductInput;
  UpdateUserInput: UpdateUserInput;
  User: ResolverTypeWrapper<UserDoc>;
};

/** Mapping between all available schema types and the resolvers parents */
export type ResolversParentTypes = {
  AuditChange: AuditChange;
  AuditLogEntry: AuditLogDoc;
  AuditLogFilter: AuditLogFilter;
  AuditLogPage: Omit<AuditLogPage, 'items'> & { items: Array<ResolversParentTypes['AuditLogEntry']> };
  AuthPayload: Omit<AuthPayload, 'user'> & { user: ResolversParentTypes['User'] };
  Boolean: Scalars['Boolean']['output'];
  CreateProductInput: CreateProductInput;
  CreateUserInput: CreateUserInput;
  DateTime: Scalars['DateTime']['output'];
  Health: Health;
  ID: Scalars['ID']['output'];
  Int: Scalars['Int']['output'];
  LoginInput: LoginInput;
  Money: Scalars['Money']['output'];
  Mutation: Record<PropertyKey, never>;
  PricingSettings: PricingSettings;
  PrintPrice: PrintPriceDoc;
  Product: ProductDoc;
  Query: Record<PropertyKey, never>;
  SetPrintPriceInput: SetPrintPriceInput;
  SetupStatus: SetupStatus;
  SignUpOwnerInput: SignUpOwnerInput;
  String: Scalars['String']['output'];
  UpdatePricingSettingsInput: UpdatePricingSettingsInput;
  UpdateProductInput: UpdateProductInput;
  UpdateUserInput: UpdateUserInput;
  User: UserDoc;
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
  createProduct?: Resolver<ResolversTypes['Product'], ParentType, ContextType, RequireFields<MutationCreateProductArgs, 'input'>>;
  createUser?: Resolver<ResolversTypes['User'], ParentType, ContextType, RequireFields<MutationCreateUserArgs, 'input'>>;
  deactivateUser?: Resolver<ResolversTypes['User'], ParentType, ContextType, RequireFields<MutationDeactivateUserArgs, 'id'>>;
  login?: Resolver<ResolversTypes['AuthPayload'], ParentType, ContextType, RequireFields<MutationLoginArgs, 'input'>>;
  setPrintPrice?: Resolver<ResolversTypes['PrintPrice'], ParentType, ContextType, RequireFields<MutationSetPrintPriceArgs, 'input'>>;
  signUpOwner?: Resolver<ResolversTypes['AuthPayload'], ParentType, ContextType, RequireFields<MutationSignUpOwnerArgs, 'input'>>;
  updatePricingSettings?: Resolver<ResolversTypes['PricingSettings'], ParentType, ContextType, RequireFields<MutationUpdatePricingSettingsArgs, 'input'>>;
  updateProduct?: Resolver<ResolversTypes['Product'], ParentType, ContextType, RequireFields<MutationUpdateProductArgs, 'id' | 'input'>>;
  updateUser?: Resolver<ResolversTypes['User'], ParentType, ContextType, RequireFields<MutationUpdateUserArgs, 'id' | 'input'>>;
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
  health?: Resolver<ResolversTypes['Health'], ParentType, ContextType>;
  me?: Resolver<ResolversTypes['User'], ParentType, ContextType>;
  pricingSettings?: Resolver<ResolversTypes['PricingSettings'], ParentType, ContextType>;
  printPrices?: Resolver<Array<ResolversTypes['PrintPrice']>, ParentType, ContextType>;
  product?: Resolver<ResolversTypes['Product'], ParentType, ContextType, RequireFields<QueryProductArgs, 'id'>>;
  products?: Resolver<Array<ResolversTypes['Product']>, ParentType, ContextType, RequireFields<QueryProductsArgs, 'includeInactive'>>;
  setupStatus?: Resolver<ResolversTypes['SetupStatus'], ParentType, ContextType>;
  users?: Resolver<Array<ResolversTypes['User']>, ParentType, ContextType>;
};

export type SetupStatusResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['SetupStatus'] = ResolversParentTypes['SetupStatus']> = {
  needsSetup?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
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

export type Resolvers<ContextType = GraphQLContext> = {
  AuditChange?: AuditChangeResolvers<ContextType>;
  AuditLogEntry?: AuditLogEntryResolvers<ContextType>;
  AuditLogPage?: AuditLogPageResolvers<ContextType>;
  AuthPayload?: AuthPayloadResolvers<ContextType>;
  DateTime?: GraphQLScalarType;
  Health?: HealthResolvers<ContextType>;
  Money?: GraphQLScalarType;
  Mutation?: MutationResolvers<ContextType>;
  PricingSettings?: PricingSettingsResolvers<ContextType>;
  PrintPrice?: PrintPriceResolvers<ContextType>;
  Product?: ProductResolvers<ContextType>;
  Query?: QueryResolvers<ContextType>;
  SetupStatus?: SetupStatusResolvers<ContextType>;
  User?: UserResolvers<ContextType>;
};

