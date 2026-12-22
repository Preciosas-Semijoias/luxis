import { tagOf } from '@/modules/product/domain/value-objects/serial-number.vo'
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException
} from '@nestjs/common'
import { UUID } from 'crypto'
import { Product } from '@/modules/product/domain/entities/product.entity'
import { ProductStatus } from '@/modules/product/domain/enums/product-status.enum'
import { ProductRepository } from '@/modules/product/domain/repositories/product.repository'
import { CustomerRepository } from '@/modules/customer/domain/repositories/customer.repository'
import { CustomerPortfolioRepository } from '@/modules/customer-portfolio/domain/repositories/customer-portfolio.repository'
import { InventoryStock } from '@/shared/infra/persistence/typeorm/inventory/inventory-stock.helper'

/** Validações compartilhadas pelas estratégias de criação/edição de venda. */
export class SaleValidations {
  /** Todos os ids existem e não há repetidos. */
  static async loadProducts(
    productRepository: ProductRepository,
    productIds: UUID[]
  ): Promise<Product[]> {
    InventoryStock.assertNoDuplicates(productIds)
    const products = await productRepository.findManyByIds(productIds)
    const found = new Set(products.map((product) => product.id))
    if (productIds.some((id) => !found.has(id))) {
      throw new BadRequestException(
        'Uma das peças informadas não foi encontrada.'
      )
    }
    return products
  }

  /** Venda feita por admin: apenas peças do estoque central (IN_STOCK). */
  static async assertCentralStock(
    productRepository: ProductRepository,
    productIds: UUID[]
  ): Promise<void> {
    const products = await SaleValidations.loadProducts(
      productRepository,
      productIds
    )
    const unavailable = products.find(
      (product) => product.status !== ProductStatus.IN_STOCK
    )
    if (unavailable) {
      throw new ConflictException(
        `A peça ${tagOf(unavailable.serialNumber.getValue())} não está no estoque central e não pode ser vendida pelo administrador.`
      )
    }
  }

  static async assertCustomerExists(
    customerRepository: CustomerRepository,
    customerId: UUID
  ): Promise<void> {
    const customer = await customerRepository.findById(customerId)
    if (!customer) {
      throw new NotFoundException('Cliente não encontrado.')
    }
  }

  /** Venda de revendedora: o cliente precisa estar na carteira dela. */
  static async assertCustomerInPortfolio(
    portfolioRepository: CustomerPortfolioRepository,
    customerRepository: CustomerRepository,
    resellerId: UUID,
    customerId: UUID
  ): Promise<void> {
    await SaleValidations.assertCustomerExists(customerRepository, customerId)
    const portfolio = await portfolioRepository.findByResellerId(resellerId)
    if (!portfolio || !portfolio.hasCustomer(customerId)) {
      throw new ForbiddenException(
        'Este cliente não está na carteira desta revendedora.'
      )
    }
  }
}
