import { tagOf } from '@/lib/serial'
import { Badge } from '@/components/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle
} from '@/components/ui/dialog'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/components/ui/table'
import { useGetUserProducts } from '@/hooks/use-users'
import { ProductStatus } from '@/lib/api-types'
import { groupByModel } from '@/lib/group-by-model'
import { useFormatters } from '@/lib/use-formatters'
import { Loader2 } from 'lucide-react'
import { useTranslations } from 'next-intl'

export function UserProductsDialog({
  userId,
  userName,
  open,
  onOpenChange
}: {
  userId: string
  userName: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const t = useTranslations('UserProducts')
  const tStatus = useTranslations('ProductsTable.statuses')
  const f = useFormatters()
  const { data: products, isLoading, isError } = useGetUserProducts(userId)

  // Uma célula de modelo por grupo (`groupSize` 0 = peça seguinte do grupo).
  const rows = groupByModel(
    (products ?? []).map((product) => ({
      product,
      modelId: product.modelId,
      modelName: product.modelName.value
    }))
  ).flatMap(({ items }) =>
    items.map(({ product }, index) => ({
      product,
      groupSize: index === 0 ? items.length : 0
    }))
  )

  const statusClass: Record<ProductStatus, string> = {
    IN_STOCK: 'bg-[var(--badge-4)] text-[var(--badge-text-4)]',
    SOLD: 'bg-[var(--badge-6)] text-[var(--badge-text-6)]',
    ASSIGNED: 'bg-[var(--badge-2)] text-[var(--badge-text-2)]',
    QUARANTINE: 'bg-[var(--badge-2)] text-[var(--badge-text-2)]',
    AT_SUPPLIER: 'bg-[var(--badge-2)] text-[var(--badge-text-2)]',
    LOST: 'bg-[var(--badge-6)] text-[var(--badge-text-6)]'
  }

  const formatProductStatus = (status: ProductStatus) => (
    <Badge variant="outline" className={statusClass[status] ?? ''}>
      {tStatus.has(status) ? tStatus(status) : status}
    </Badge>
  )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogTitle>{t('title', { name: userName })}</DialogTitle>
        <DialogDescription>{t('description')}</DialogDescription>

        {isLoading && (
          <div className="flex h-48 items-center justify-center">
            <Loader2 className="text-primary h-8 w-8 animate-spin" />
          </div>
        )}

        {isError && (
          <div className="text-destructive flex h-48 items-center justify-center">
            {t('loadError')}
          </div>
        )}

        {!isLoading && !isError && products && products.length === 0 && (
          <div className="text-muted-foreground flex h-48 items-center justify-center">
            {t('empty')}
          </div>
        )}

        {!isLoading && !isError && products && products.length > 0 && (
          <div className="max-h-[500px] overflow-y-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('product')}</TableHead>
                  <TableHead>{t('serial')}</TableHead>
                  <TableHead>{t('status')}</TableHead>
                  <TableHead className="text-right">{t('price')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map(({ product, groupSize }) => (
                  <TableRow key={product.id}>
                    {groupSize > 0 && (
                      <TableCell rowSpan={groupSize} className="align-top">
                        <span className="font-medium">
                          {product.modelName.value}
                        </span>
                        {groupSize > 1 && (
                          <span className="text-muted-foreground tabular ml-2 text-xs">
                            ×{groupSize}
                          </span>
                        )}
                      </TableCell>
                    )}
                    <TableCell>
                      <div className="text-muted-foreground font-mono text-sm">
                        {tagOf(product.serialNumber.value)}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="text-sm">
                        {formatProductStatus(product.status)}
                      </div>
                    </TableCell>
                    <TableCell className="text-right font-medium">
                      {f.currency(Number(product.salePrice.value))}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}

        {!isLoading && !isError && products && products.length > 0 && (
          <div className="text-muted-foreground border-t pt-4 text-sm">
            {t('total', { count: products.length })}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
