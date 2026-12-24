import { Init1749406833692 } from './1749406833692-Init'
import { AddPerformanceIndexes1749500000000 } from './1749500000000-AddPerformanceIndexes'
import { FixMissingColumnsAndTables1774483200000 } from './1774483200000-FixMissingColumnsAndTables'
import { PersistSaleInstallments1789078500000 } from './1789078500000-PersistSaleInstallments'
import { CreateSaleProducts1789078600000 } from './1789078600000-CreateSaleProducts'
import { CreateInventoryAndPortfolioRelations1789078700000 } from './1789078700000-CreateInventoryAndPortfolioRelations'
import { AddRelationalIndexes1789078800000 } from './1789078800000-AddRelationalIndexes'
import { AlignSchemaWithEntities1789078900000 } from './1789078900000-AlignSchemaWithEntities'
import { CreateReturnContestations1789079100000 } from './1789079100000-CreateReturnContestations'
import { AddCatalogPublishing1789080000000 } from './1789080000000-AddCatalogPublishing'
import { CreateTransferAndReturnItems1789079000000 } from './1789079000000-CreateTransferAndReturnItems'
import { CreateSiteSettings1789080100000 } from './1789080100000-CreateSiteSettings'
import { AddCustomerAccountColumns1789080200000 } from './1789080200000-AddCustomerAccountColumns'
import { AddResellerLeadFields1789080300000 } from './1789080300000-AddResellerLeadFields'
import { AddCustomerTermsVersion1789080500000 } from './1789080500000-AddCustomerTermsVersion'
import { AddSalesCustomerForeignKey1789080600000 } from './1789080600000-AddSalesCustomerForeignKey'
import { MergeDuplicateProductModels1789080800000 } from './1789080800000-MergeDuplicateProductModels'
import { AddCancelledToSupplierDispatchStatus1789081000000 } from './1789081000000-AddCancelledToSupplierDispatchStatus'
import { QualityExchangeIndexAndResolvedItems1789081100000 } from './1789081100000-QualityExchangeIndexAndResolvedItems'
import { CreateSpecsAndConference1789081200000 } from './1789081200000-CreateSpecsAndConference'
import { AddOutOfSpecQualityReason1789081300000 } from './1789081300000-AddOutOfSpecQualityReason'
import { RenameLeadsToOrders1789081500000 } from './1789081500000-RenameLeadsToOrders'
import { CreateOrderItems1789081600000 } from './1789081600000-CreateOrderItems'
import { SaleOrderLink1789081700000 } from './1789081700000-SaleOrderLink'
import { AddOrderConfirmationFields1789081800000 } from './1789081800000-AddOrderConfirmationFields'
import { MakeBatchItemConferredAtNullable1789081400000 } from './1789081400000-MakeBatchItemConferredAtNullable'
import { CreateQualityOccurrences1789080900000 } from './1789080900000-CreateQualityOccurrences'
import { DistinctAnonymizedCustomerPhone1789080700000 } from './1789080700000-DistinctAnonymizedCustomerPhone'
import { CreateLeads1789080400000 } from './1789080400000-CreateLeads'
import { CreatePromotions1789081900000 } from './1789081900000-CreatePromotions'
import { CreateCartRules1789082000000 } from './1789082000000-CreateCartRules'
import { AddConfirmedDiscount1789082100000 } from './1789082100000-AddConfirmedDiscount'
import { HardenCartRules1789082200000 } from './1789082200000-HardenCartRules'
import { AddImageFocus1789082300000 } from './1789082300000-AddImageFocus'
import { CreateFavorites1789082400000 } from './1789082400000-CreateFavorites'
import { CreateCampaigns1789082600000 } from './1789082600000-CreateCampaigns'
import { AddCampaignLinks1789082700000 } from './1789082700000-AddCampaignLinks'
import { RenameCampaignPalettes1789082800000 } from './1789082800000-RenameCampaignPalettes'
import { AddCampaignImageHeights1789082900000 } from './1789082900000-AddCampaignImageHeights'
import { AddCodes1789083000000 } from './1789083000000-AddCodes'
import { AddUserTokenVersion1789083100000 } from './1789083100000-AddUserTokenVersion'
import { AddResellerCatalogLink1789083200000 } from './1789083200000-AddResellerCatalogLink'
import { CreateProductModelSlugHistory1789082500000 } from './1789082500000-CreateProductModelSlugHistory'
import { AddAuditLog1789083300000 } from './1789083300000-AddAuditLog'

export const migrations = [
  Init1749406833692,
  AddPerformanceIndexes1749500000000,
  FixMissingColumnsAndTables1774483200000,
  PersistSaleInstallments1789078500000,
  CreateSaleProducts1789078600000,
  CreateInventoryAndPortfolioRelations1789078700000,
  AddRelationalIndexes1789078800000,
  AlignSchemaWithEntities1789078900000,
  CreateTransferAndReturnItems1789079000000,
  CreateReturnContestations1789079100000,
  AddCatalogPublishing1789080000000,
  CreateSiteSettings1789080100000,
  AddCustomerAccountColumns1789080200000,
  AddResellerLeadFields1789080300000,
  CreateLeads1789080400000,
  AddCustomerTermsVersion1789080500000,
  AddSalesCustomerForeignKey1789080600000,
  DistinctAnonymizedCustomerPhone1789080700000,
  MergeDuplicateProductModels1789080800000,
  CreateQualityOccurrences1789080900000,
  AddCancelledToSupplierDispatchStatus1789081000000,
  QualityExchangeIndexAndResolvedItems1789081100000,
  CreateSpecsAndConference1789081200000,
  AddOutOfSpecQualityReason1789081300000,
  MakeBatchItemConferredAtNullable1789081400000,
  RenameLeadsToOrders1789081500000,
  CreateOrderItems1789081600000,
  SaleOrderLink1789081700000,
  AddOrderConfirmationFields1789081800000,
  CreatePromotions1789081900000,
  CreateCartRules1789082000000,
  AddConfirmedDiscount1789082100000,
  HardenCartRules1789082200000,
  AddImageFocus1789082300000,
  CreateFavorites1789082400000,
  CreateProductModelSlugHistory1789082500000,
  CreateCampaigns1789082600000,
  AddCampaignLinks1789082700000,
  RenameCampaignPalettes1789082800000,
  AddCampaignImageHeights1789082900000,
  AddCodes1789083000000,
  AddUserTokenVersion1789083100000,
  AddResellerCatalogLink1789083200000,
  AddAuditLog1789083300000
]
