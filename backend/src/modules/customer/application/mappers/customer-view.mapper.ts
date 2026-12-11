import { Customer } from '@/modules/customer/domain/entities/customer.entity'
import { Role } from '@/modules/user/domain/enums/user-role.enum'

/**
 * Visão da cliente por perfil (regra de carteira, ADR-5):
 * - ADMIN: tudo que é público na entidade (inclui `email` e `cpfMask`);
 * - ASSISTANT: todas as clientes, com `cpfMask`, mas sem `email`;
 * - RESELLER (e qualquer outro perfil): só nome, telefone e situação
 *   (nunca CPF, nem mascarado, nem e-mail).
 * Os campos internos (hash/cifra do CPF, CEP, coordenadas, sub do Cognito) já são
 * não enumeráveis e nunca saem. Devolve uma cópia: a cliente guardada não muda.
 * Preserva campos extras do item (ex.: agregados da página).
 */
export function toCustomerView<T extends Customer>(customer: T, role: Role): T {
  if (role === Role.ADMIN) return customer
  const view = Object.assign(
    Object.create(Object.getPrototypeOf(customer)),
    customer
  ) as T
  delete view.email
  if (role !== Role.ASSISTANT) delete view.cpfMask
  return view
}

export function toCustomerViews<T extends Customer>(
  customers: T[],
  role: Role
): T[] {
  return customers.map((customer) => toCustomerView(customer, role))
}
