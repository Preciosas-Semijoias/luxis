'use client'

import { createElement, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { toast } from 'sonner'
import type { GetOneShipmentResponse } from '@/hooks/use-shipments'
import { downloadBlob } from '@/lib/download-blob'

/** Gera e baixa o PDF do romaneio; `downloadingId` é o que está sendo gerado. */
export function useShipmentPdf() {
  const t = useTranslations('ShipmentPdf')
  const tTable = useTranslations('ShipmentsTable')
  const locale = useLocale()
  const [downloadingId, setDownloadingId] = useState<string | null>(null)

  const download = async (shipment: GetOneShipmentResponse) => {
    setDownloadingId(shipment.id)
    try {
      // Biblioteca pesada: só carrega quando alguém pede o PDF.
      const [{ pdf }, { ShipmentPDF, shipmentCode }] = await Promise.all([
        import('@react-pdf/renderer'),
        import('@/components/shipments/shipment-pdf')
      ])
      const element = createElement(ShipmentPDF, {
        shipment,
        locale,
        labels: {
          title: t('title'),
          number: t('number'),
          reseller: tTable('reseller'),
          status: tTable('status'),
          statusValue: tTable(`statuses.${shipment.status}`),
          statusDescription: tTable(`stampDescriptions.${shipment.status}`),
          pieceCount: tTable('itemCount', { count: shipment.products.length }),
          products: tTable('products'),
          piece: t('piece'),
          tag: t('tag'),
          price: t('price'),
          each: t('each'),
          total: tTable('total'),
          note: t('note'),
          generatedAt: t('generatedAt'),
          at: t('at')
        }
      })
      const blob = await pdf(element as never).toBlob()
      const day = shipment.createdAt.slice(0, 10)
      downloadBlob(
        blob,
        `${t('filePrefix')}-${day}-${shipmentCode(shipment.id)}.pdf`
      )
      toast.success(t('success'))
    } catch (error) {
      console.error('Erro ao gerar o PDF do romaneio:', error)
      toast.error(t('error'))
    } finally {
      setDownloadingId(null)
    }
  }

  return { download, downloadingId }
}
