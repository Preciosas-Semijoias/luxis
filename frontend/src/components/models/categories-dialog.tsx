'use client'

import { useMemo, useState } from 'react'
import { ArrowDownWideNarrow, Check, Pencil, Plus, Tags, X } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import type { Category, ProductModel } from '@/lib/api-types'
import { FavoritesCount } from '@/components/favorites/favorites-count'
import {
  favoritesOf,
  hasFavoritesData,
  mostFavoritedModel,
  type WithFavorites
} from '@/lib/favorites-indicator'
import { useUpdateCategory } from '@/api/categories/categories'
import { useCreateCategory } from '@/hooks/use-categories'
import { useCategoryCodeSuggestion } from '@/hooks/use-code-suggestion'
import {
  CATEGORY_CODE,
  CodeField,
  type CodeOwner,
  codeProblem
} from '@/components/models/code-field'
import { ApiError } from '@/lib/api-client'
import { isCategoryName, toCategoryName } from '@/lib/name-rules'
import { queryKeys } from '@/lib/query-keys'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'

type CategoriesDialogProps = {
  isOpen: boolean
  onClose: () => void
  categories: (Category & WithFavorites)[]
  models: (ProductModel & WithFavorites)[]
  canCreate: boolean
  canUpdate: boolean
}

/** Lista as categorias com a contagem de modelos; permite criar e renomear. */
export function CategoriesDialog({
  isOpen,
  onClose,
  categories,
  models,
  canCreate,
  canUpdate
}: CategoriesDialogProps) {
  const t = useTranslations('CategoriesDialog')
  const tFav = useTranslations('Favorites')
  const [sortByFavorites, setSortByFavorites] = useState(false)
  const queryClient = useQueryClient()
  const [newName, setNewName] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingName, setEditingName] = useState('')
  // `null` = automática, a sugerida pelo nome.
  const [newCode, setNewCode] = useState<string | null>(null)
  const [editingCode, setEditingCode] = useState<string | null>(null)
  const newSuggestion = useCategoryCodeSuggestion(newName)
  const editingSuggestion = useCategoryCodeSuggestion(editingName)
  const [invalidField, setInvalidField] = useState<'new' | 'edit' | null>(null)

  const { mutateAsync: createCategory, isPending: isCreating } =
    useCreateCategory(queryClient)
  const { mutateAsync: updateCategory, isPending: isUpdating } =
    useUpdateCategory()

  // A API só manda o indicador ao admin: sem ele, nem a ordenação nem o número aparecem.
  const showFavorites = hasFavoritesData(categories)

  const rows = useMemo(
    () =>
      categories
        .map((category) => ({
          category,
          modelCount: models.filter((m) => m.categoryId === category.id).length,
          top: mostFavoritedModel(models, category.id)
        }))
        .sort(
          (a, b) =>
            (sortByFavorites
              ? favoritesOf(b.category).total - favoritesOf(a.category).total
              : 0) || a.category.name.value.localeCompare(b.category.name.value)
        ),
    [categories, models, sortByFavorites]
  )

  /** Nome pronto para o servidor, ou `null` (mostrando a regra) se não couber. */
  const checkedName = (typed: string, field: 'new' | 'edit') => {
    const name = toCategoryName(typed)
    const valid = isCategoryName(name)
    setInvalidField(valid ? null : field)
    return valid ? name : null
  }

  const ownersExcept = (id?: string): CodeOwner[] =>
    categories
      .filter((c) => c.id !== id)
      .map((c) => ({ id: c.id, name: c.name.value, code: c.code }))

  const showError = (title: string, error: unknown) =>
    toast.error(title, {
      description: error instanceof ApiError ? error.message : undefined
    })

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault()
    const name = checkedName(newName, 'new')
    const code = newCode || newSuggestion
    if (!name || codeProblem(code, CATEGORY_CODE, ownersExcept())) return
    try {
      await createCategory({ name, ...(code ? { code } : {}) })
      setNewName('')
      setNewCode(null)
    } catch (error) {
      showError(t('createError'), error)
    }
  }

  const handleRename = async (category: Category) => {
    const { id } = category
    const name = checkedName(editingName, 'edit')
    const code = editingCode || undefined
    if (!name || codeProblem(code, CATEGORY_CODE, ownersExcept(id))) return
    try {
      await updateCategory({
        id,
        data: { name, ...(code && code !== category.code ? { code } : {}) }
      })
      await queryClient.invalidateQueries({
        queryKey: queryKeys.categories.all()
      })
      toast.success(t('updateSuccess'))
      setEditingId(null)
    } catch (error) {
      showError(t('updateError'), error)
    }
  }

  const nameRule = (field: 'new' | 'edit') =>
    invalidField === field ? (
      <p role="alert" className="text-text-destructive text-xs">
        {t('nameInvalid')}
      </p>
    ) : (
      <p className="text-muted-foreground text-xs">{t('nameHint')}</p>
    )

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[80dvh] flex-col sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogDescription>{t('description')}</DialogDescription>
        </DialogHeader>

        {canCreate && (
          <form onSubmit={handleCreate} className="flex flex-col gap-1.5">
            <div className="flex gap-2">
              <Input
                value={newName}
                onChange={(event) => {
                  setNewName(event.target.value)
                  setInvalidField(null)
                }}
                aria-invalid={invalidField === 'new'}
                placeholder={t('newPlaceholder')}
                aria-label={t('newPlaceholder')}
                disabled={isCreating}
              />
              <Button type="submit" loading={isCreating}>
                <Plus />
                {t('create')}
              </Button>
            </div>
            {nameRule('new')}
            {newName.trim() && (
              <CodeField
                value={newCode}
                onChange={setNewCode}
                suggestion={newSuggestion}
                size={CATEGORY_CODE}
                owners={ownersExcept()}
                example={(code) => `${code}-TORCI-001`}
                disabled={isCreating}
              />
            )}
          </form>
        )}

        {showFavorites && rows.length > 1 && (
          <Button
            type="button"
            size="sm"
            variant={sortByFavorites ? 'default' : 'outline'}
            aria-pressed={sortByFavorites}
            className="self-start"
            onClick={() => setSortByFavorites((current) => !current)}
          >
            <ArrowDownWideNarrow />
            {tFav('sortByFavorites')}
          </Button>
        )}

        <div className="scrollbar-thin -mx-1 min-h-0 flex-1 overflow-y-auto px-1">
          {rows.length === 0 ? (
            <div className="text-muted-foreground flex flex-col items-center gap-2 py-10 text-sm">
              <Tags className="size-5" />
              {t('empty')}
            </div>
          ) : (
            <ul className="divide-y">
              {rows.map(({ category, modelCount, top }) => (
                <li
                  key={category.id}
                  className="flex min-h-12 items-center gap-3 py-2"
                >
                  {editingId === category.id ? (
                    <form
                      className="flex flex-1 flex-col gap-1"
                      onSubmit={(event) => {
                        event.preventDefault()
                        handleRename(category)
                      }}
                    >
                      <div className="flex items-center gap-1">
                        <Input
                          value={editingName}
                          onChange={(event) => {
                            setEditingName(event.target.value)
                            setInvalidField(null)
                          }}
                          aria-invalid={invalidField === 'edit'}
                          aria-label={t('rename')}
                          autoFocus
                          disabled={isUpdating}
                          className="h-8"
                        />
                        <Button
                          type="submit"
                          size="icon-sm"
                          variant="ghost"
                          aria-label={t('save')}
                          disabled={isUpdating}
                        >
                          <Check />
                        </Button>
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="ghost"
                          aria-label={t('cancel')}
                          onClick={() => setEditingId(null)}
                        >
                          <X />
                        </Button>
                      </div>
                      {nameRule('edit')}
                      <CodeField
                        value={editingCode}
                        onChange={setEditingCode}
                        suggestion={editingSuggestion}
                        size={CATEGORY_CODE}
                        owners={ownersExcept(category.id)}
                        example={(code) => `${code}-TORCI-001`}
                        existing
                        disabled={isUpdating}
                      />
                    </form>
                  ) : (
                    <>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium">
                          {category.name.value}
                        </div>
                        <div className="text-muted-foreground text-xs">
                          {category.code && (
                            <>
                              <span className="font-mono">{category.code}</span>
                              {' · '}
                            </>
                          )}
                          {t('modelCount', { count: modelCount })}
                          {showFavorites && top && (
                            <>
                              {' · '}
                              {tFav('topModel', {
                                name: top.name.value,
                                count: favoritesOf(top).total
                              })}
                            </>
                          )}
                        </div>
                      </div>
                      {showFavorites && (
                        <FavoritesCount source={category} className="text-xs" />
                      )}
                      <span
                        className={cn(
                          'rounded-full px-2 py-0.5 text-xs font-medium',
                          category.status === 'ACTIVE'
                            ? 'bg-badge-5 text-badge-text-5'
                            : 'bg-badge-6 text-badge-text-6'
                        )}
                      >
                        {t(`statuses.${category.status}`)}
                      </span>
                      {canUpdate && (
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          aria-label={t('rename')}
                          onClick={() => {
                            setEditingId(category.id)
                            setInvalidField(null)
                            setEditingName(category.name.value)
                            setEditingCode(category.code ?? null)
                          }}
                        >
                          <Pencil />
                        </Button>
                      )}
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
