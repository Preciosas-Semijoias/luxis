'use client'

import { useState } from 'react'
import { Check, ChevronsUpDown } from 'lucide-react'
import { cn } from 'cn'
import { Button } from '@/components/ui/button'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList
} from '@/components/ui/command'
import {
  Popover,
  PopoverContent,
  PopoverTrigger
} from '@/components/ui/popover'

export type ComboboxOption = { value: string; label: string }
export type ComboboxGroup = { label?: string; options: ComboboxOption[] }

/** Busca sem diferenciar maiúsculas nem acentos ("pérola" acha "perola"). */
const normalize = (text: string) =>
  text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export function comboboxFilter(
  _value: string,
  search: string,
  keywords?: string[]
) {
  const haystack = normalize((keywords ?? []).join(' '))
  return haystack.includes(normalize(search.trim())) ? 1 : 0
}

/**
 * Lista suspensa com busca (no lugar do select nativo): escolhe uma opção
 * entre muitas digitando parte do nome. Teclado: setas, Enter e Esc.
 */
export function Combobox({
  id,
  value,
  onValueChange,
  groups,
  placeholder,
  searchPlaceholder,
  emptyText,
  disabled,
  className
}: {
  id?: string
  value: string
  onValueChange: (value: string) => void
  groups: ComboboxGroup[]
  placeholder: string
  searchPlaceholder: string
  emptyText: string
  disabled?: boolean
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const selected = groups
    .flatMap((group) => group.options)
    .find((option) => option.value === value)

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          className={cn(
            'min-h-11 min-w-0 justify-between px-3 font-normal md:min-h-9',
            !selected && 'text-muted-foreground',
            className
          )}
        >
          <span className="truncate">{selected?.label ?? placeholder}</span>
          <ChevronsUpDown
            className="size-4 shrink-0 opacity-50"
            aria-hidden="true"
          />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-(--radix-popover-trigger-width) min-w-64 p-0"
      >
        <Command filter={comboboxFilter}>
          <CommandInput placeholder={searchPlaceholder} />
          <CommandList className="scrollbar-thin max-h-64">
            <CommandEmpty>{emptyText}</CommandEmpty>
            {groups.map((group, index) => (
              <CommandGroup key={group.label ?? index} heading={group.label}>
                {group.options.map((option) => (
                  <CommandItem
                    key={option.value}
                    value={option.value}
                    keywords={[option.label]}
                    onSelect={() => {
                      onValueChange(option.value)
                      setOpen(false)
                    }}
                  >
                    <span className="truncate">{option.label}</span>
                    <Check
                      className={cn(
                        'ml-auto size-4',
                        option.value === value ? 'opacity-100' : 'opacity-0'
                      )}
                      aria-hidden="true"
                    />
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
