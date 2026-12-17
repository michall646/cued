import * as React from 'react'
import { cn } from '@/lib/utils'

export const TABS_LIST_CLASS =
  'rounded-lg border border-border bg-muted/65 p-1 gap-1'

export const TABS_LIST_SM_CLASS =
  'rounded-lg border border-border bg-muted/65 p-0.5 gap-0.5'

export const TABS_TRIGGER_BASE_CLASS =
  'inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50'

export const TABS_TRIGGER_ACTIVE_CLASS =
  'bg-primary text-primary-foreground shadow-xs'

export const TABS_TRIGGER_INACTIVE_CLASS =
  'text-muted-foreground hover:text-foreground hover:bg-accent/60'

type TabsSize = 'default' | 'sm'

interface TabsContextValue {
  value: string | undefined
  onValueChange: (next: string) => void
}

const TabsContext = React.createContext<TabsContextValue | null>(null)
const TabsListSizeContext = React.createContext<TabsSize>('default')

function useTabsContext(componentName: string): TabsContextValue {
  const ctx = React.useContext(TabsContext)
  if (!ctx) {
    throw new Error(`${componentName} must be used within a <Tabs> component.`)
  }
  return ctx
}

export interface TabsProps<T extends string = string> {
  value?: T
  defaultValue?: T
  onValueChange?: (value: T) => void
  children: React.ReactNode
}

/**
 * Pure context provider for accessible tabs; renders no extra wrapper DOM element
 * so existing flex/grid header layouts are preserved.
 */
export function Tabs<T extends string = string>({
  value,
  defaultValue,
  onValueChange,
  children,
}: TabsProps<T>) {
  const [uncontrolledValue, setUncontrolledValue] = React.useState<
    T | undefined
  >(defaultValue)
  const isControlled = value !== undefined
  const activeValue = isControlled ? value : uncontrolledValue

  const handleValueChange = React.useCallback(
    (next: string) => {
      const typedNext = next as T
      if (!isControlled) {
        setUncontrolledValue(typedNext)
      }
      onValueChange?.(typedNext)
    },
    [isControlled, onValueChange],
  )

  const contextValue = React.useMemo<TabsContextValue>(
    () => ({
      value: activeValue,
      onValueChange: handleValueChange,
    }),
    [activeValue, handleValueChange],
  )

  return (
    <TabsContext.Provider value={contextValue}>{children}</TabsContext.Provider>
  )
}

export interface TabsListProps extends React.HTMLAttributes<HTMLDivElement> {
  size?: TabsSize
}

/**
 * High-contrast tablist container with roving ArrowLeft/ArrowRight/Home/End navigation.
 */
export function TabsList({
  size = 'default',
  className,
  onKeyDown,
  children,
  ...props
}: TabsListProps) {
  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(e)
    if (e.defaultPrevented) return

    if (
      e.key !== 'ArrowRight' &&
      e.key !== 'ArrowLeft' &&
      e.key !== 'Home' &&
      e.key !== 'End'
    ) {
      return
    }

    const tabs = Array.from(
      e.currentTarget.querySelectorAll<HTMLElement>(
        '[role="tab"]:not([disabled]):not([aria-disabled="true"])',
      ),
    )
    if (tabs.length === 0) return

    const currentIndex = tabs.findIndex((el) => el === document.activeElement)
    let nextIndex = currentIndex

    if (e.key === 'Home') {
      nextIndex = 0
    } else if (e.key === 'End') {
      nextIndex = tabs.length - 1
    } else if (e.key === 'ArrowRight') {
      nextIndex = currentIndex === -1 ? 0 : (currentIndex + 1) % tabs.length
    } else if (e.key === 'ArrowLeft') {
      nextIndex =
        currentIndex <= 0 ? tabs.length - 1 : (currentIndex - 1) % tabs.length
    }

    const nextTab = tabs[nextIndex]
    if (!nextTab) return
    e.preventDefault()
    nextTab.focus()
    nextTab.click()
  }

  return (
    <TabsListSizeContext.Provider value={size}>
      <div
        role="tablist"
        onKeyDown={handleKeyDown}
        className={cn(
          size === 'sm' ? TABS_LIST_SM_CLASS : TABS_LIST_CLASS,
          className,
        )}
        {...props}
      >
        {children}
      </div>
    </TabsListSizeContext.Provider>
  )
}

export interface TabsTriggerProps<T extends string = string>
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'value'> {
  value: T
  size?: TabsSize
}

/**
 * Individual tab trigger using primary pill contrast when active.
 */
export function TabsTrigger<T extends string = string>({
  value,
  size,
  className,
  disabled,
  onClick,
  type = 'button',
  ...props
}: TabsTriggerProps<T>) {
  const ctx = useTabsContext('TabsTrigger')
  const listSize = React.useContext(TabsListSizeContext)
  const effectiveSize = size ?? listSize
  const active = ctx.value === value

  return (
    <button
      type={type}
      role="tab"
      aria-selected={active}
      data-state={active ? 'active' : 'inactive'}
      tabIndex={active ? 0 : -1}
      disabled={disabled}
      onClick={(e) => {
        onClick?.(e)
        if (!e.defaultPrevented && !disabled) {
          ctx.onValueChange(value)
        }
      }}
      className={cn(
        TABS_TRIGGER_BASE_CLASS,
        effectiveSize === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-2.5 py-1.5 text-xs',
        active ? TABS_TRIGGER_ACTIVE_CLASS : TABS_TRIGGER_INACTIVE_CLASS,
        className,
      )}
      {...props}
    />
  )
}

export interface TabsContentProps<T extends string = string>
  extends React.HTMLAttributes<HTMLDivElement> {
  value: T
}

/**
 * Tab panel rendered when its matching tab value is active.
 */
export function TabsContent<T extends string = string>({
  value,
  className,
  children,
  ...props
}: TabsContentProps<T>) {
  const ctx = useTabsContext('TabsContent')
  if (ctx.value !== value) return null

  return (
    <div role="tabpanel" data-state="active" className={className} {...props}>
      {children}
    </div>
  )
}
