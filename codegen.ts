import type { CodegenConfig } from '@graphql-codegen/cli';

const config: CodegenConfig = {
  overwrite: true,
  schema: ['src/graphql/schema.graphql', 'src/modules/**/schema.graphql'],
  generates: {
    'src/types/graphql.ts': {
      plugins: ['typescript', 'typescript-resolvers'],
      config: {
        useTypeImports: true,
        enumsAsTypes: true,
        contextType: '../graphql/context.ts#GraphQLContext',
        scalars: { DateTime: 'Date', Money: 'number' },
        mappers: {
          User: '../modules/users/model.ts#UserDoc',
          Invite: '../modules/invites/model.ts#InviteDoc',
          InviteLink: '../modules/invites/service.ts#CreatedLink',
          Report: '../modules/reports/service.ts#ReportData',
          StaffSales: '../modules/sales/service.ts#SalesTotals',
          AuditLogEntry: '../modules/audit/model.ts#AuditLogDoc',
          Product: '../modules/catalogue/model.ts#ProductDoc',
          Category: '../modules/catalogue/model.ts#CategoryDoc',
          OnlineCategory: '../modules/catalogue/model.ts#CategoryDoc',
          Variant: '../modules/stock/model.ts#VariantDoc',
          Shift: '../modules/shifts/model.ts#ShiftDoc',
          Sale: '../modules/sales/model.ts#SaleDoc',
          SaleLine: '../modules/sales/model.ts#SaleLineRecord',
          PrintOrder: '../modules/print-orders/model.ts#PrintOrderDoc',
          PrintJob: '../modules/print-orders/model.ts#PrintOrderDoc',
          Misprint: '../modules/print-orders/model.ts#MisprintRecord',
          PrintOrderLine: '../modules/print-orders/model.ts#PrintLineRecord',
          PrintOrderQuote: '../modules/print-orders/service.ts#Quote',
          Customer: '../modules/customers/model.ts#CustomerDoc',
          StockMovement: '../modules/stock/model.ts#StockMovementDoc',
          OnlineProduct: '../modules/catalogue/model.ts#ProductDoc',
          OnlineVariant: '../modules/stock/model.ts#VariantDoc',
          OnlineCatalogue: '../modules/online/service.ts#OnlineCatalogueData',
          OnlineHold: '../modules/online/model.ts#OnlineHoldDoc',
        },
      },
    },
  },
};

export default config;
