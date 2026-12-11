import { Customer } from '@/modules/customer/domain/entities/customer.entity'
import { UUID } from 'crypto'
import { CustomerPageQueryDto } from '@/modules/customer/application/dtos/customer-page-query.dto'

export type CustomerPageItem = Customer & {
  purchaseCount: number
  totalSpent: string
  lastPurchase: string | null
}

export type CustomerPage = { items: CustomerPageItem[]; total: number }

export interface CustomerRepository {
  /**
   * `scopeIds` restringe aos clientes da carteira; `scopeResellerId` faz os
   * agregados contarem só as vendas dessa revendedora.
   */
  findPage(
    query: CustomerPageQueryDto,
    scopeIds?: UUID[],
    scopeResellerId?: UUID
  ): Promise<CustomerPage>
  create(customer: Customer): Promise<Customer>
  findAll(): Promise<Customer[]>
  findAllByIds(ids: UUID[]): Promise<Customer[]>
  findById(id: UUID): Promise<Customer | null>
  /** Consultas por identidade da conta (só leitura; `cpfHash` é o HMAC do CPF). */
  findByCpfHash(cpfHash: string): Promise<Customer | null>
  findByEmail(email: string): Promise<Customer | null>
  findByCognitoSub(sub: string): Promise<Customer | null>
  /** A cliente tem alguma venda (qualquer status)? Decide apagar x anonimizar. */
  hasSales(id: UUID): Promise<boolean>
  /**
   * Anonimiza a linha (exclusão de conta, ADR-4c): nome `Cliente removida`,
   * telefone neutro, e-mail/CEP/coordenadas/CPF/vínculo Cognito/consentimentos
   * limpos e `status=DELETED`. Preserva o id (vendas e carteiras apontam para ele).
   */
  anonymize(id: UUID): Promise<void>
  /** Só troca a cifra do CPF (re-cifra de formato antigo). */
  updateCpfCipher(id: UUID, cipher: string): Promise<void>
  update(customer: Customer): Promise<Customer>
  delete(id: UUID): Promise<void>
}
