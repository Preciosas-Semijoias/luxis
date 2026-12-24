'use client'

import { keepPreviousData } from '@tanstack/react-query'
import { getGetAuditLogQueryKey, useGetAuditLog } from '@/api/audit/audit'
import type { AuditLogPageDto, GetAuditLogParams } from '@/api/model'
import { unwrapResponse } from '@/lib/unwrap-response'

/** Uma página do histórico de ações (só administração). */
export function useAuditLog(params: GetAuditLogParams, enabled = true) {
  const result = useGetAuditLog(params, {
    query: {
      enabled,
      queryKey: getGetAuditLogQueryKey(params),
      placeholderData: keepPreviousData,
      // O histórico muda a cada ação: sempre busca de novo ao abrir.
      staleTime: 0
    }
  })
  return { ...result, data: unwrapResponse<AuditLogPageDto>(result.data) }
}
