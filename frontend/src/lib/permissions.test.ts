import { describe, expect, it } from 'vitest'
import { can, isAdminAreaRole, isEditableStatus } from './permissions'

describe('permissions', () => {
  it('revendedora só cria e lê devolução e transferência', () => {
    for (const subject of ['return', 'transfer'] as const) {
      expect(can('RESELLER', 'read', subject)).toBe(true)
      expect(can('RESELLER', 'create', subject)).toBe(true)
      expect(can('RESELLER', 'update', subject)).toBe(false)
      expect(can('RESELLER', 'delete', subject)).toBe(false)
    }
  })

  it('suporte lê tudo do admin, mas não altera cadastros nem usuários', () => {
    expect(can('ASSISTANT', 'read', 'batch')).toBe(true)
    expect(can('ASSISTANT', 'create', 'batch')).toBe(false)
    expect(can('ASSISTANT', 'update', 'user')).toBe(false)
    expect(can('ASSISTANT', 'create', 'model')).toBe(true)
    expect(can('ASSISTANT', 'update', 'product')).toBe(true)
    expect(can('ASSISTANT', 'read', 'adminKpi')).toBe(false)
    expect(can('ASSISTANT', 'read', 'passwordReset')).toBe(false)
  })

  it('administradora pode tudo e papel desconhecido nada', () => {
    expect(can('ADMIN', 'delete', 'shipment')).toBe(true)
    expect(can(undefined, 'read', 'sale')).toBe(false)
    expect(can('UNASSIGNED', 'read', 'sale')).toBe(false)
  })

  it('helpers de área e status', () => {
    expect(isAdminAreaRole('ASSISTANT')).toBe(true)
    expect(isAdminAreaRole('RESELLER')).toBe(false)
    expect(isEditableStatus('PENDING')).toBe(true)
    expect(isEditableStatus('APPROVED')).toBe(false)
  })
})

describe('permissions: qualidade', () => {
  it('só administradora e suporte acessam a tela de Qualidade', () => {
    for (const action of ['read', 'create', 'update'] as const) {
      expect(can('ADMIN', action, 'quality')).toBe(true)
      expect(can('ASSISTANT', action, 'quality')).toBe(true)
    }
    for (const role of ['RESELLER', 'UNASSIGNED', undefined, null]) {
      expect(can(role, 'read', 'quality')).toBe(false)
      expect(can(role, 'create', 'quality')).toBe(false)
    }
  })

  it('custo com o fornecedor: administradora e suporte veem, revendedora nunca', () => {
    expect(can('ADMIN', 'read', 'qualityCost')).toBe(true)
    expect(can('ASSISTANT', 'read', 'qualityCost')).toBe(true)
    for (const role of ['RESELLER', 'UNASSIGNED', undefined, null]) {
      expect(can(role, 'read', 'qualityCost')).toBe(false)
    }
    // ninguém edita custo por aqui
    for (const action of ['create', 'update', 'delete'] as const) {
      expect(can('ADMIN', action, 'qualityCost')).toBe(false)
    }
  })
})

describe('permissions: especificações', () => {
  it('só administradora e suporte veem e editam combinado e conferência', () => {
    for (const action of ['read', 'create', 'update', 'delete'] as const) {
      expect(can('ADMIN', action, 'specs')).toBe(true)
      expect(can('ASSISTANT', action, 'specs')).toBe(true)
      expect(can('RESELLER', action, 'specs')).toBe(false)
      expect(can('UNASSIGNED', action, 'specs')).toBe(false)
      expect(can(undefined, action, 'specs')).toBe(false)
    }
  })
})
