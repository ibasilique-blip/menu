import { useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  BookOpen,
  ChefHat,
  Refrigerator,
  RefreshCw,
  Search,
  Settings,
  ShoppingBasket,
  UtensilsCrossed,
  X,
} from 'lucide-react'
import { CATEGORIES, type BuyOverride, type IngredientCategory, type Unit } from './data/types'
import { findIngredient, findIngredientByName, getIngredient, ingredients } from './data/ingredients'
import { isLeftoverWeek } from './data/leftoverWeek'
import { mainRecipes } from './data/recipes'
import { getRecipe, isSoupRecipe, recipes, saladRecipes } from './data/salads'
import IngredientSheet from './IngredientSheet'
import { preparationFor, recipeSelection, substitutionsFor, type SwapField } from './data/substitutions'
import type {
  DaySlot,
  Leftover,
  PersonView,
  RatingPerson,
  RatingValue,
  Recipe,
  Swap,
  WeekPlan,
} from './data/types'
import { releaseDayCooked, restoreDeduction, toggleDayCooked } from './lib/cooked'
import { applySwapOption, assignDaySalad, assignRecipe, dishesUsingLeftovers, generateWeek, listSwapOptions, lunchRecipeIdOf, repairIronPairing, type SwapOption } from './lib/generator'
import {
  adjacentSaladIds,
  bestSaladForMain,
  recommendSalads,
  saladClashesWithMain,
  type SaladRecommendation,
} from './lib/saladPairing'
import { budgetLabel, cookwareLabel, formatRub, proteinLabel, ratingLabel } from './lib/labels'
import {
  calciumConflictsWithIron,
  formatAmount,
  formatIron,
  formatMacros,
  isHighIronRecipe,
  linesHaveVitaminC,
  mealFactor,
  mealHasVitaminC,
  plannedRecipe,
  recipeCost,
  recipeIron,
  recipeMacros,
  resolveLines,
  scaleMacros,
  dayIron,
  dayMacros,
  formatPlainAmount,
} from './lib/nutrition'
import {
  buildShoppingList,
  groupShopping,
  isShoppingItemChecked,
  remainingShoppingLines,
  purchasesToReview,
  shoppingItemKey,
  shoppingPlainText,
  shoppingTotal,
  toggleCheckedShopping,
  type ShoppingLine,
} from './lib/shopping'
import { downloadRaw, type PersistedState } from './lib/storage'
import LegacyNotice from './LegacyNotice'
import Household, { type Account } from './Household'
import { MenuSettings, ConflictDialog } from './MenuSettings'
import type { SyncStatus } from './lib/cloudSync'
import { useCloudSync } from './lib/useCloudSync'

type SavePace = 'fast' | 'debounced'

type Tab = 'menu' | 'shop' | 'fridge' | 'base'
type OpenRecipe = { recipeId: string; dayId?: string; kind?: 'main' | 'salad' }

const QUICK_LEFTOVERS = ['bulgur', 'white-beans', 'beet', 'daikon', 'carrot-grated', 'spinach-fresh', 'bell-pepper', 'cucumber', 'tomato']

export default function App() {
  return <Household>{account => <Menu account={account} />}</Household>
}

function Menu({ account }: { account: Account }) {
  const { state, status: syncStatus, queue, message, conflicts, pending } = useCloudSync(account.storageKey, account.token, account.topic)
  // The two phones may show different portions while editing the same menu.
  // Keep the original exported personView intact for older JSON copies.
  const viewKey = account.storageKey + ':view'
  const [view, selectView] = useState<PersonView>(() => {
    const stored = localStorage.getItem(viewKey)
    return stored === 'batch' || stored === 'girlfriend' || stored === 'dmitriy' ? stored
      : account.slot === 1 ? 'dmitriy' : 'girlfriend'
  })
  function changeView(next: PersonView) {
    selectView(next)
    try { localStorage.setItem(viewKey, next) } catch { setToast('Порция изменена до закрытия вкладки') }
  }
  const [tab, setTab] = useState<Tab>('menu')
  const [open, setOpen] = useState<OpenRecipe | null>(null)
  const [cook, setCook] = useState<string | null>(null)
  const [openAccess, setOpenAccess] = useState(false)
  const [showTransfer, setShowTransfer] = useState(true)
  const transfer = queue.transferCopy
  const [settings, setSettings] = useState(() => !!localStorage.getItem(account.storageKey + ':restore'))
  const [swapTarget, setSwapTarget] = useState<{ ingredientId: string } | null>(null)
  const [dishSwap, setDishSwap] = useState<{ dayId: string; offset: number } | null>(null)
  const [toast, setToast] = useState('')

  useEffect(() => {
    if (!toast) return
    const id = window.setTimeout(() => setToast(''), 1800)
    return () => window.clearTimeout(id)
  }, [toast])

  const week = state.week
  const shopping = useMemo(() => (week ? buildShoppingList(week, state.leftovers) : []), [week, state.leftovers])
  const groceryTotal = shoppingTotal(shopping)

  function patch(partial: Partial<PersistedState>, pace: SavePace = 'fast') {
    return queue.edit(prev => ({ ...prev, ...partial }), { slow: pace === 'debounced' })
  }

  function busyMap(plan: WeekPlan | null): Record<string, boolean> {
    const map: Record<string, boolean> = {}
    for (const day of plan?.days ?? []) map[day.id] = day.busy
    return map
  }

  function assemble(nextLeftovers = state.leftovers) {
    if ((state.checkedShopping.length || Object.keys(state.buyOverrides).length) &&
      !window.confirm('Собрать новую неделю? Старые отметки покупок и фасовки будут сброшены для обоих участников.')) return false
    const nextCount = state.assembleCount + 1
    const plan = generateWeek({
      leftovers: nextLeftovers,
      ratings: state.ratings,
      budgetLimited: state.budgetLimited,
      budgetCap: state.budgetCap,
      busyDays: busyMap(state.week),
      previous: state.week,
      ironFocus: state.ironFocus,
      seed: 2200 + nextCount * 17,
    })
    if (!patch({ week: plan, checkedShopping: [], buyOverrides: {}, assembleCount: nextCount })) return false
    setToast('Неделя пересобрана: ужины без супов, салаты подобраны')
    return true
  }

  const activeRecipe = open ? getRecipe(open.recipeId) : null
  const activeDay = open?.dayId && week ? week.days.find((day) => day.id === open.dayId) : undefined
  const selection = activeRecipe ? recipeSelection(activeRecipe, activeDay) : null
  const cookingKey = JSON.stringify([
    open, selection?.field, selection?.preparation?.steps, selection?.factor,
    selection && Object.entries(selection.swaps).sort(([a], [b]) => a.localeCompare(b))
      .map(([id, edit]) => [id, edit.toId, edit.amount]),
    activeDay?.lunchRecipeId === activeRecipe?.id,
  ])

  function pickDaySalad(dayId: string, saladId: string) {
    if (!week) return
    const day = week.days.find((item) => item.id === dayId)
    if (!day || day.saladId === saladId) return
    const leftovers = day.saladCooked ? restoreDeduction(state.leftovers, day.saladDeduction) : state.leftovers
    const baseWeek = day.saladCooked
      ? { ...week, days: week.days.map((item) => (item.id === dayId ? { ...item, saladCooked: false, saladDeduction: {} } : item)) }
      : week
    return patch({ week: assignDaySalad(baseWeek, dayId, saladId), leftovers })
  }

  function saveSwaps(field: SwapField, swaps: Record<string, Swap>) {
    if (!week || !activeDay) return
    const next = { ...week, days: week.days.map(day => {
      if (day.id !== activeDay.id) return day
      if (field === 'lunchSwaps' && !Object.keys(swaps).length) {
        const copy = { ...day }
        delete copy.lunchSwaps
        return copy
      }
      return { ...day, [field]: swaps }
    }) }
    const changes = purchasesToReview(shopping, buildShoppingList(next, state.leftovers), state.checkedShopping, state.buyOverrides)
    if (!changes.length) return patch({ week: next })
    const list = changes.map(line => line.name + ' · нужно купить ' + formatAmount(line.ingredientId, line.toBuy)).join('\n')
    if (!window.confirm(list + '\n\nКоличество выросло. Снять отметки и сбросить фасовку только у этих продуктов? Отмена оставит рецепт без изменений.')) return false
    const ids = new Set(changes.map(line => line.ingredientId))
    const buyOverrides = { ...state.buyOverrides }
    for (const id of ids) delete buyOverrides[id]
    return patch({ week: next, buyOverrides, checkedShopping: state.checkedShopping.filter(id => !ids.has(id)) })
  }

  if (!queue.hasSnapshot()) return (
    <main className="mx-auto grid max-w-md gap-4 px-5 py-12">
      <h1 className="serif text-3xl">Меню на неделю</h1>
      <p role="status">{message || 'Загружаем общее меню…'}</p>
      {syncStatus !== 'syncing' && <>
        <p>{syncStatus === 'error'
          ? 'Общее меню не загружено. Данные не изменены. Проверьте сохранение перед повторной загрузкой.'
          : 'Для первой загрузки нужна сеть. Сохранённые данные остаются на месте.'}</p>
        <button className="min-h-12 rounded-full bg-[var(--green)] text-white" onClick={() => void queue.refresh()}>Повторить</button>
      </>}
      {conflicts.length > 0 && <ConflictDialog conflicts={conflicts} message={message} onResolve={queue.resolve} />}
    </main>
  )

  return (
    <div className="app-shell">
      <header className="sticky top-0 z-20 border-b border-[var(--line)] bg-[color:var(--stone)]/95 px-4 py-3 backdrop-blur-sm">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="serif text-[1.35rem] leading-none text-[var(--green-deep)]">Меню на неделю</p>
            <p className="mt-1 text-sm text-[var(--ink-soft)]">Ужин сегодня и обед завтра, на двоих</p>
          </div>
          <div className="flex items-center gap-2">
            <SyncBadge status={syncStatus} onRefresh={() => void queue.refresh()} />
            <button
              type="button"
              className="grid h-11 w-11 place-items-center rounded-full border border-[var(--line)] bg-[var(--paper)]"
              aria-label="Настройки"
              onClick={() => { setOpenAccess(false); setSettings(true) }}
            >
              <Settings size={20} />
            </button>
          </div>
        </div>
        {message && !conflicts.length && (
          <div className="mx-auto mt-2 flex max-w-5xl items-center justify-between gap-2 text-sm" role="status">
            <span>{message} {pending && 'Есть неотправленные изменения.'}</span>
            <button type="button" className="min-h-11 text-[var(--green)]" onClick={() => void queue.refresh()}>Повторить</button>
          </div>
        )}
      </header>

      <main className="mx-auto max-w-5xl px-4 py-4">
        {!account.recovery && tab === 'menu' && (
          <button type="button" onClick={() => { setOpenAccess(true); setSettings(true) }}
            className="mb-3 min-h-12 w-full rounded-2xl bg-[var(--green-soft)] px-4 py-3 text-left text-sm text-[var(--green-deep)]">
            <strong>Сохраните резервный ключ</strong> · Он вернёт доступ, если вы выйдете на обоих телефонах.
          </button>
        )}
        {showTransfer && !!transfer?.warnings.length && <aside role="status" className="mb-4 rounded-2xl bg-[var(--green-soft)] px-4 py-3 text-sm">
          <strong>Часть старых замен и заметок не подходит к текущим блюдам.</strong>
          <p>Исходное меню сохранено в настройках этого устройства.</p>
          <details><summary className="cursor-pointer py-2">Что изменилось</summary>
            {transfer.warnings.map((warning, i) => <p key={i}>{warning}</p>)}
          </details>
          <button type="button" className="min-h-11 font-semibold text-[var(--green)]" onClick={() => downloadRaw(transfer.raw, 'menu-original.json')}>Скачать оригинал</button>
          <button type="button" className="ml-4 min-h-11" onClick={() => setShowTransfer(false)}>Скрыть</button>
        </aside>}
        <LegacyNotice state={state} queue={queue} ready={syncStatus === 'synced'} />
        {tab === 'menu' && (
          <MenuScreen
            state={{ ...state, personView: view }}
            groceryTotal={groceryTotal}
            onView={changeView}
            onBudget={(budgetLimited) => patch({ budgetLimited })}
            onCap={(budgetCap) => patch({ budgetCap }, 'debounced')}
            onIronFocus={(ironFocus) => {
              if (!week) {
                patch({ ironFocus })
                return
              }
              patch({
                ironFocus,
                week: repairIronPairing(week, {
                  ratings: state.ratings,
                  leftovers: state.leftovers,
                  ironFocus,
                  budgetLimited: state.budgetLimited,
                }),
              })
            }}
            onAssemble={() => assemble()}
            onBusy={(dayId, busy) => {
              if (!week) return
              patch({
                week: {
                  ...week,
                  days: week.days.map((day) => (day.id === dayId ? { ...day, busy } : day)),
                },
              })
            }}
            onSwapDay={(dayId) => setDishSwap({ dayId, offset: 0 })}
            onPickSalad={pickDaySalad}
            onToggleCooked={(dayId, kind) => {
              if (!week) return
              const next = toggleDayCooked(week, state.leftovers, dayId, kind)
              patch({ week: next.week, leftovers: next.leftovers })
            }}
            onOpenShop={() => setTab('shop')}
            shopping={shopping}
            onOpen={(recipe) => setOpen(recipe)}
          />
        )}
        {tab === 'shop' && (
          <ShoppingScreen
            week={week}
            lines={shopping}
            checked={state.checkedShopping}
            buyOverrides={state.buyOverrides}
            onBuyOverride={(id, override) => {
              const next = { ...state.buyOverrides }
              const key = shoppingItemKey(id)
              if (!override) delete next[key]
              else next[key] = override
              patch({ buyOverrides: next }, override ? 'debounced' : 'fast')
            }}
            onToggle={(id) => {
              queue.edit((prev) => ({ ...prev, checkedShopping: toggleCheckedShopping(prev.checkedShopping, id) }))
            }}
            onCopy={async () => {
              const remaining = remainingShoppingLines(shopping, state.checkedShopping)
              if (remaining.length === 0) {
                setToast(shopping.some((line) => line.toBuy > 0) ? 'Все продукты уже вычеркнуты' : 'Список покупок пуст')
                return
              }
              try {
                await navigator.clipboard.writeText(shoppingPlainText(shopping, {
                  checked: state.checkedShopping,
                  buyOverrides: state.buyOverrides,
                }))
                setToast('Список скопирован')
              } catch {
                setToast('Не получилось скопировать список')
              }
            }}
          />
        )}
        {tab === 'fridge' && (
          <FridgeScreen
            leftovers={state.leftovers}
            onChange={(leftovers, pace) => patch({ leftovers }, pace)}
            onRebuild={() => {
              if (assemble(state.leftovers)) setTab('menu')
            }}
            onOpen={(recipeId) => setOpen({ recipeId })}
          />
        )}
        {tab === 'base' && (
          <BaseScreen
            ratings={state.ratings}
            week={week}
            onOpen={(recipeId) => setOpen({ recipeId })}
            onAssign={(dayId, recipeId) => {
              if (!week) {
                setToast('Сначала соберите неделю')
                return
              }
              const day = week.days.find((item) => item.id === dayId)
              const released = day ? releaseDayCooked(day, state.leftovers) : null
              const baseWeek = released
                ? { ...week, days: week.days.map((item) => (item.id === dayId ? released.day : item)) }
                : week
              if (!patch({
                leftovers: released ? released.leftovers : state.leftovers,
                week: assignRecipe(baseWeek, dayId, recipeId, state.ratings, released ? released.leftovers : state.leftovers, state.ironFocus),
              })) return
              setToast(isSoupRecipe(recipeId) ? 'Суп поставлен на обед' : 'Блюдо поставлено в меню')
            }}
          />
        )}
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--line)] bg-[var(--paper)] pb-[env(safe-area-inset-bottom)] md:hidden">
        <div className="grid grid-cols-4">
          <NavButton active={tab === 'menu'} label="Меню" icon={<UtensilsCrossed size={20} />} onClick={() => setTab('menu')} />
          <NavButton active={tab === 'shop'} label="Покупки" icon={<ShoppingBasket size={20} />} onClick={() => setTab('shop')} />
          <NavButton active={tab === 'fridge'} label="Остатки" icon={<Refrigerator size={20} />} onClick={() => setTab('fridge')} />
          <NavButton active={tab === 'base'} label="База" icon={<BookOpen size={20} />} onClick={() => setTab('base')} />
        </div>
      </nav>

      <aside className="fixed bottom-0 left-0 top-0 hidden w-[220px] border-r border-[var(--line)] bg-[var(--paper)] px-3 py-6 md:block">
        <p className="serif px-2 text-xl text-[var(--green-deep)]">Меню на неделю</p>
        <div className="mt-6 grid gap-1">
          <SideButton active={tab === 'menu'} label="Меню" onClick={() => setTab('menu')} />
          <SideButton active={tab === 'shop'} label="Покупки" onClick={() => setTab('shop')} />
          <SideButton active={tab === 'fridge'} label="Остатки" onClick={() => setTab('fridge')} />
          <SideButton active={tab === 'base'} label="База" onClick={() => setTab('base')} />
        </div>
      </aside>

      {activeRecipe && open && selection && (
        <RecipeSheet
          recipe={activeRecipe}
          day={activeDay}
          kind={open.kind}
          view={view}
          selection={selection}
          onRestore={() => {
            if (!activeDay) return
            const field = selection.restoreField
            if (!field) return
            const notes: Record<string, Swap> = {}
            for (const [id, swap] of Object.entries(activeDay[field] ?? {})) {
              if (!swap.toId) notes[id] = swap
              else if (swap.customNote) notes[id] = { customNote: swap.customNote }
            }
            if (!saveSwaps(field, notes)) return
            setToast('Исходный состав восстановлен')
          }}
          ratings={state.ratings[activeRecipe.id] ?? {}}
          allRatings={state.ratings}
          ironFocus={state.ironFocus}
          week={week}
          onClose={() => {
            setOpen(null)
            setSwapTarget(null)
          }}
          onOpenSalad={(recipeId) => setOpen({ recipeId, dayId: open.dayId, kind: 'salad' })}
          onPickSalad={(saladId) => {
            if (!week || !open.dayId) return
            if (!pickDaySalad(open.dayId, saladId)) return
            setToast('Салат поставлен в меню')
          }}
          onView={changeView}
          onCook={() => setCook(cookingKey)}
          onRate={(person, value) => {
            const current = state.ratings[activeRecipe.id] ?? {}
            patch({ ratings: { ...state.ratings, [activeRecipe.id]: { ...current, [person]: value } } })
          }}
          onSwapIngredient={(ingredientId) => setSwapTarget({ ingredientId })}
        />
      )}

      {swapTarget && activeRecipe && selection?.field && selection.preparation && (
        <IngredientSheet
          key={JSON.stringify([cookingKey, swapTarget.ingredientId, selection.cooked, selection.swaps[swapTarget.ingredientId]])}
          recipe={activeRecipe}
          ingredientId={swapTarget.ingredientId}
          selection={selection}
          onClose={() => setSwapTarget(null)}
          onApply={(swap) => {
            if (!selection.field) return
            const swaps = { ...selection.swaps }
            if (swap) swaps[swapTarget.ingredientId] = swap
            else delete swaps[swapTarget.ingredientId]
            if (!preparationFor(activeRecipe, swaps) || !saveSwaps(selection.field, swaps)) return
            setSwapTarget(null)
            setToast('Рецепт обновлён')
          }}
        />
      )}

      {dishSwap && week && (
        <DishSwapSheet
          options={listSwapOptions(week, dishSwap.dayId, {
            leftovers: state.leftovers,
            ratings: state.ratings,
            budgetLimited: state.budgetLimited,
            budgetCap: state.budgetCap,
            busyDays: busyMap(week),
            ironFocus: state.ironFocus,
          }, dishSwap.offset, 4)}
          onClose={() => setDishSwap(null)}
          onMore={() => setDishSwap({ dayId: dishSwap.dayId, offset: dishSwap.offset + 4 })}
          onPick={(option) => {
            const day = week.days.find((item) => item.id === dishSwap.dayId)
            const released = day ? releaseDayCooked(day, state.leftovers) : null
            const baseWeek = released
              ? { ...week, days: week.days.map((item) => (item.id === dishSwap.dayId ? released.day : item)) }
              : week
            if (!patch({
              leftovers: released ? released.leftovers : state.leftovers,
              week: applySwapOption(baseWeek, dishSwap.dayId, option.recipe.id, option.salad.id),
            })) return
            setDishSwap(null)
            setToast(`Ужин заменён на «${option.recipe.title}»`)
          }}
        />
      )}

      {cook && (
        cook === cookingKey && activeRecipe && selection?.preparation ? (
          <CookMode
            recipe={{ ...activeRecipe, ...selection.preparation }}
            swaps={selection.swaps}
            factor={selection.factor}
            onClose={() => setCook(null)}
          />
        ) : (
          <div role="alert" className="fixed inset-0 z-50 bg-[var(--stone)] p-6">
            Рецепт изменился. Проверьте состав перед продолжением готовки.
            <button type="button" className="mt-3 block min-h-11 text-[var(--green)]" onClick={() => setCook(null)}>
              Проверить рецепт
            </button>
          </div>
        )
      )}

      {settings && (
        <MenuSettings
          openAccess={openAccess}
          account={account}
          state={state}
          queue={queue}
          onClose={() => setSettings(false)}
          onApplied={() => {
            setSettings(false)
            setToast('Изменения сохранены на устройстве')
          }}
        />
      )}
      {conflicts.length > 0 && <ConflictDialog conflicts={conflicts} message={message} onResolve={queue.resolve} />}

      {toast && (
        <div className="pointer-events-none fixed bottom-24 left-1/2 z-50 max-w-[90vw] -translate-x-1/2 rounded-full bg-[var(--green-deep)] px-4 py-2 text-sm text-white shadow-lg md:bottom-8">
          {toast}
        </div>
      )}
    </div>
  )
}

function SyncBadge({ status, onRefresh }: { status: SyncStatus; onRefresh: () => void }) {
  const [label, compact] = {
    syncing: ['Синхронизация…', 'Синхр.'],
    pending: ['Ждёт отправки', 'В очереди'],
    offline: ['Нет связи', 'Офлайн'],
    conflict: ['Нужен выбор', 'Сверить'],
    error: ['Ошибка сохранения', 'Ошибка'],
    synced: ['Синхронизировано', 'Готово'],
  }[status]
  return (
    <button
      type="button"
      onClick={onRefresh}
      className="flex min-h-11 items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--paper)] px-2.5 text-left text-xs text-[var(--ink-soft)]"
      aria-label={`${label}. Обновить синхронизацию`}
      title="Обновить синхронизацию"
    >
      <RefreshCw size={14} className={status === 'syncing' ? 'animate-spin' : ''} />
      <span className="whitespace-nowrap sm:hidden">{compact}</span>
      <span className="hidden whitespace-nowrap sm:inline">{label}</span>
    </button>
  )
}

function NavButton({ active, label, icon, onClick }: { active: boolean; label: string; icon: ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs ${active ? 'text-[var(--green)]' : 'text-[var(--ink-soft)]'}`}>
      {icon}
      {label}
    </button>
  )
}

function SideButton({ active, label, onClick }: { active: boolean; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={`min-h-11 rounded-xl px-3 text-left ${active ? 'bg-[var(--green)] text-white' : 'text-[var(--ink)]'}`}>
      {label}
    </button>
  )
}

function MenuScreen({
  state,
  groceryTotal,
  onView,
  onBudget,
  onCap,
  onIronFocus,
  onAssemble,
  onBusy,
  onSwapDay,
  onPickSalad,
  onToggleCooked,
  onOpenShop,
  shopping,
  onOpen,
}: {
  state: PersistedState
  groceryTotal: number
  onView: (view: PersonView) => void
  onBudget: (limited: boolean) => void
  onCap: (cap: number) => void
  onIronFocus: (enabled: boolean) => void
  onAssemble: () => void
  onBusy: (dayId: string, busy: boolean) => void
  onSwapDay: (dayId: string) => void
  onPickSalad: (dayId: string, saladId: string) => void
  onToggleCooked: (dayId: string, kind: 'main' | 'salad') => void
  onOpenShop: () => void
  shopping: ShoppingLine[]
  onOpen: (recipe: OpenRecipe) => void
}) {
  const week = state.week
  const daily = week
    ? week.days.reduce(
        (sum, day) => {
          const macros = dayMacros(day.recipeId, day.lunchRecipeId, day.saladId, day.mainSwaps, day.saladSwaps, state.personView, day.lunchSwaps)
          return {
            kcal: sum.kcal + macros.kcal,
            p: sum.p + macros.p,
            f: sum.f + macros.f,
            c: sum.c + macros.c,
            iron: sum.iron + dayIron(day.recipeId, day.lunchRecipeId, day.saladId, day.mainSwaps, day.saladSwaps, state.personView, day.lunchSwaps),
          }
        },
        { kcal: 0, p: 0, f: 0, c: 0, iron: 0 },
      )
    : null
  const avg = daily && week ? scaleMacros(daily, 1 / week.days.length) : null
  const avgIron = daily && week ? daily.iron / week.days.length : null

  return (
    <section className="grid gap-4">
      <div className="rounded-3xl bg-[var(--green-deep)] px-4 py-4 text-[#f7f3ec]">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-sm text-[#d5e4db]">Среднее за день, обед и ужин</p>
            <p className="serif mt-1 text-3xl">{avg ? `${Math.round(avg.kcal)} ккал` : '—'}</p>
            <p className="mt-1 text-sm text-[#d5e4db]">{avg ? `Б ${Math.round(avg.p)} · Ж ${Math.round(avg.f)} · У ${Math.round(avg.c)}` : 'Соберите неделю, чтобы увидеть КБЖУ'}</p>
            <p className="mt-1 text-sm text-[#d5e4db]">{avgIron != null ? `Железо: ~${formatIron(avgIron)}/день` : 'Железо появится после сборки недели'}</p>
          </div>
          <div className="text-right">
            <p className="text-sm text-[#d5e4db]">Покупки на неделю</p>
            <p className="serif text-2xl">{week ? formatRub(groceryTotal) : '—'}</p>
            <p className="text-sm text-[#d5e4db]">цель {formatRub(state.budgetCap)}</p>
            {week && state.budgetLimited && groceryTotal > state.budgetCap && (
              <p className="mt-1 text-sm text-[#f3d2c6]">Выше потолка на {formatRub(groceryTotal - state.budgetCap)}</p>
            )}
          </div>
        </div>
        <div className="mt-4 grid grid-cols-3 gap-2">
          <ViewChip active={state.personView === 'dmitriy'} label="Дмитрий 30%" onClick={() => onView('dmitriy')} />
          <ViewChip active={state.personView === 'girlfriend'} label="Девушка 20%" onClick={() => onView('girlfriend')} />
          <ViewChip active={state.personView === 'batch'} label="Партия 100%" onClick={() => onView('batch')} />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={onAssemble} className="min-h-11 rounded-full bg-[var(--terracotta)] px-4 font-semibold text-white" title="Пересобрать 7 ужинов и обедов с учётом остатков, бюджета, оценок и запрета супов на ужин">
          Собрать меню
        </button>
        <button
          type="button"
          onClick={() => onBudget(!state.budgetLimited)}
          className={`min-h-11 rounded-full border px-4 ${state.budgetLimited ? 'border-[var(--green)] bg-[var(--green-soft)]' : 'border-[var(--line)] bg-[var(--paper)]'}`}
        >
          {state.budgetLimited ? 'До 5 000 ₽' : 'Без лимита'}
        </button>
        <button
          type="button"
          onClick={() => onIronFocus(!state.ironFocus)}
          aria-pressed={state.ironFocus}
          className={`min-h-11 rounded-full border px-4 ${state.ironFocus ? 'border-[var(--green)] bg-[var(--green-soft)]' : 'border-[var(--line)] bg-[var(--paper)]'}`}
        >
          Акцент на железо
        </button>
      </div>
      <p className="text-sm text-[var(--ink-soft)]">«Собрать меню» заново составляет неделю: ужин и обед на каждый день, без супов на ужин, с салатами под блюдо и без лишних повторов. Повторное нажатие даёт следующий вариант.</p>
      {state.budgetLimited && (
        <label className="block text-sm text-[var(--ink-soft)]">
          Потолок бюджета: {formatRub(state.budgetCap)}
          <input
            type="range"
            min={3500}
            max={8000}
            step={100}
            value={state.budgetCap}
            onChange={(event) => onCap(Number(event.target.value))}
            className="mt-2 w-full accent-[var(--green)]"
          />
        </label>
      )}

      {!week && (
        <div className="rounded-3xl border border-dashed border-[var(--line)] bg-[var(--paper)] px-4 py-8 text-center">
          <ChefHat className="mx-auto text-[var(--green)]" />
          <p className="serif mt-3 text-2xl">Неделя ещё не собрана</p>
          <p className="mx-auto mt-2 max-w-md text-[var(--ink-soft)]">Один вечер — ужин и завтрашний обед. Дмитрий получает 30% партии за приём, Девушка — 20%.</p>
        </div>
      )}

      {week && isLeftoverWeek(week) && (
        <ShoppingPreview lines={shopping} total={groceryTotal} onOpenShop={onOpenShop} />
      )}

      <div className="grid gap-3">
        {week?.days.map((day) => (
          <DayCard
            key={day.id}
            day={day}
            days={week?.days ?? []}
            view={state.personView}
            leftovers={state.leftovers}
            ratings={state.ratings}
            ironFocus={state.ironFocus}
            onBusy={onBusy}
            onSwapDay={onSwapDay}
            onPickSalad={onPickSalad}
            onToggleCooked={onToggleCooked}
            onOpen={onOpen}
          />
        ))}
      </div>
    </section>
  )
}

function ViewChip({ active, label, onClick }: { active: boolean; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={`min-h-11 rounded-full px-2 text-sm ${active ? 'bg-[#f7f3ec] text-[var(--green-deep)]' : 'bg-white/10 text-[#f7f3ec]'}`}>
      {label}
    </button>
  )
}

function DayCard({
  day,
  days,
  view,
  leftovers,
  ratings,
  ironFocus,
  onBusy,
  onSwapDay,
  onPickSalad,
  onToggleCooked,
  onOpen,
}: {
  day: DaySlot
  days: DaySlot[]
  view: PersonView
  leftovers: Leftover[]
  ratings: PersistedState['ratings']
  ironFocus: boolean
  onBusy: (dayId: string, busy: boolean) => void
  onSwapDay: (dayId: string) => void
  onPickSalad: (dayId: string, saladId: string) => void
  onToggleCooked: (dayId: string, kind: 'main' | 'salad') => void
  onOpen: (recipe: OpenRecipe) => void
}) {
  const recipe = getRecipe(day.recipeId)
  const lunchId = lunchRecipeIdOf(day)
  const lunch = getRecipe(lunchId)
  const salad = getRecipe(day.saladId)
  const mainGuide = preparationFor(recipe, day.mainSwaps)
  const lunchGuide = lunchId === day.recipeId ? mainGuide : preparationFor(lunch, day.lunchSwaps ?? {})
  const mainDish = plannedRecipe(recipe, day.mainSwaps)
  const side = plannedRecipe(salad, day.saladSwaps)
  const sides = saladRecipes.map(item => item.id === side.id ? side : item)
  const saladGuide = preparationFor(salad, day.saladSwaps)
  const saladTitle = saladGuide?.title ?? salad.title
  const macros = dayMacros(day.recipeId, day.lunchRecipeId, day.saladId, day.mainSwaps, day.saladSwaps, view, day.lunchSwaps)
  const cost = recipeCost(recipe, day.mainSwaps) * (lunchId === day.recipeId ? 1 : 0.5)
    + (lunchId !== day.recipeId ? recipeCost(lunch, day.lunchSwaps) * 0.5 : 0) + recipeCost(salad, day.saladSwaps)
  const iron = dayIron(day.recipeId, day.lunchRecipeId, day.saladId, day.mainSwaps, day.saladSwaps, view, day.lunchSwaps)
  const vitaminC = mealHasVitaminC(recipe, salad, day.mainSwaps, day.saladSwaps)
  const calciumClash = calciumConflictsWithIron(recipe, salad, day.mainSwaps, day.saladSwaps)
  const leftoverHit = leftovers.some((item) =>
    [...resolveLines(recipe, day.mainSwaps), ...resolveLines(salad, day.saladSwaps)].some((line) => line.ingredientId === item.ingredientId),
  )
  const pairing = { ironFocus, ratings, adjacentSaladIds: adjacentSaladIds(days, day.id) }
  const ranked = recommendSalads(mainDish, sides, pairing, 3)
  const recommendations = ranked.some((item) => item.salad.id === day.saladId)
    ? ranked
    : [recommendSalads(mainDish, [side], pairing, 1)[0], ...ranked.slice(0, 2)].filter(Boolean)
  const clash = saladClashesWithMain(mainDish, side, pairing)
  const best = bestSaladForMain(mainDish, pairing)

  return (
    <article className="rounded-3xl border border-[var(--line)] bg-[var(--paper)] p-4 shadow-[0_10px_24px_-18px_rgba(36,28,22,0.45)]">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-[var(--terracotta)]">{day.cookLabel} → {day.lunchLabel}</p>
          <button type="button" className="mt-1 text-left" onClick={() => onOpen({ recipeId: recipe.id, dayId: day.id, kind: 'main' })}>
            <h2 className="serif text-[1.35rem] leading-tight">{mainDish.title}</h2>
          </button>
          {lunchId !== day.recipeId && (
            <button type="button" className="mt-1 block text-left text-sm text-[var(--ink-soft)]" onClick={() => onOpen({ recipeId: lunch.id, dayId: day.id, kind: 'main' })}>
              Обед: {lunchGuide?.title ?? lunch.title}
            </button>
          )}
          <button type="button" className="mt-1 text-left text-sm text-[var(--ink-soft)]" onClick={() => onOpen({ recipeId: salad.id, dayId: day.id, kind: 'salad' })}>
            {saladTitle.startsWith('Салат') ? saladTitle : `Салат: ${saladTitle}`}
          </button>
        </div>
        <button
          type="button"
          onClick={() => onBusy(day.id, !day.busy)}
          className={`min-h-11 shrink-0 rounded-full px-3 text-xs ${day.busy ? 'bg-[var(--terracotta-soft)] text-[var(--terracotta)]' : 'bg-[var(--stone)] text-[var(--ink-soft)]'}`}
        >
          {day.busy ? 'Быстрый день' : '≤25 мин'}
        </button>
      </div>
      <div className="mt-3 flex flex-wrap gap-2 text-xs">
        {(!mainGuide || !saladGuide || !lunchGuide) && <Badge tone="warn">Проверьте замены в рецепте. В покупках исходный состав. Для списания откройте рецепт и верните исходный состав.</Badge>}
        <Badge>{mainDish.cookTimeMin} мин</Badge>
        {recipe.cookware.map((item) => <Badge key={item}>{cookwareLabel[item]}</Badge>)}
        <Badge>{formatRub(cost)}</Badge>
        {leftoverHit && <Badge tone="green">Остатки</Badge>}
        {day.mainCooked && <Badge tone="green">Блюдо приготовлено</Badge>}
        {day.saladCooked && <Badge tone="green">Салат приготовлен</Badge>}
        {vitaminC && <Badge tone="green">+ Витамин С</Badge>}
        {calciumClash && <Badge tone="warn">Сыр рядом с железом</Badge>}
        {day.busy && mainDish.cookTimeMin > 25 && <Badge tone="warn">Дольше 25 мин</Badge>}
      </div>
      <p className="mt-3 text-sm">{formatMacros(macros)}</p>
      <p className="mt-1 text-sm">Железо: {formatIron(iron)}</p>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-[var(--stone)]" aria-hidden>
        <div className="flex h-full">
          <div className="bg-[var(--green)]" style={{ width: '60%' }} />
          <div className="bg-[var(--terracotta)]" style={{ width: '40%' }} />
        </div>
      </div>
      <p className="mt-1 text-xs text-[var(--ink-soft)]">Партия на два приёма: Дмитрий 60%, Девушка 40%</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => onToggleCooked(day.id, 'main')}
          disabled={(!mainGuide || !lunchGuide) && !day.mainCooked}
          aria-pressed={Boolean(day.mainCooked)}
          className={`min-h-11 rounded-full border px-3 text-sm disabled:opacity-50 ${day.mainCooked ? 'border-[var(--green)] bg-[var(--green-soft)]' : 'border-[var(--line)] bg-[var(--paper)]'}`}
        >
          {day.mainCooked ? 'Блюдо приготовлено' : 'Приготовлено: блюдо'}
        </button>
        <button
          type="button"
          onClick={() => onToggleCooked(day.id, 'salad')}
          disabled={!saladGuide && !day.saladCooked}
          aria-pressed={Boolean(day.saladCooked)}
          className={`min-h-11 rounded-full border px-3 text-sm disabled:opacity-50 ${day.saladCooked ? 'border-[var(--green)] bg-[var(--green-soft)]' : 'border-[var(--line)] bg-[var(--paper)]'}`}
        >
          {day.saladCooked ? 'Салат приготовлен' : 'Приготовлено: салат'}
        </button>
      </div>
      <label className="mt-4 block text-sm">
        Салат
        <select
          value={day.saladId}
          onChange={(event) => onPickSalad(day.id, event.target.value)}
          className="mt-1 min-h-11 w-full rounded-xl border border-[var(--line)] bg-white px-3"
        >
          {sides.map((item) => (
            <option key={item.id} value={item.id}>{item.title}</option>
          ))}
        </select>
      </label>
      <SaladPairingList
        title="Подобранные салаты (3 варианта)"
        recommendations={recommendations}
        selectedId={day.saladId}
        ironFocus={ironFocus}
        ironRich={isHighIronRecipe(recipe, day.mainSwaps)}
        compact
        onPick={(saladId) => onPickSalad(day.id, saladId)}
      />
      {(clash || (best && best.salad.id !== day.saladId && !recommendations.some((item) => item.salad.id === day.saladId))) && best && (
        <button
          type="button"
          onClick={() => onPickSalad(day.id, best.salad.id)}
          className="mt-2 min-h-11 w-full rounded-full bg-[var(--green)] px-4 text-sm font-semibold text-white"
        >
          Поставить лучший салат
        </button>
      )}
      <button type="button" onClick={() => onSwapDay(day.id)} className="mt-3 min-h-11 rounded-full border border-[var(--line)] px-4 text-sm">
        Заменить блюдо
      </button>
      <p className="mt-1 text-xs text-[var(--ink-soft)]">Откроется 3–4 подходящих ужина без супов. Можно полистать другие варианты.</p>
    </article>
  )
}

function SaladPairingList({
  title,
  recommendations,
  selectedId,
  ironFocus,
  ironRich,
  onPick,
  onOpenSalad,
  applyOnTap = true,
  compact = false,
}: {
  title: string
  recommendations: SaladRecommendation[]
  selectedId?: string
  ironFocus: boolean
  ironRich: boolean
  onPick?: (saladId: string) => void
  onOpenSalad?: (saladId: string) => void
  applyOnTap?: boolean
  compact?: boolean
}) {
  if (recommendations.length === 0) return null
  return (
    <div className="mt-3">
      <p className="text-sm font-semibold">{title}</p>
      <div className="mt-2 grid gap-2">
        {recommendations.map((item) => {
          const selected = item.salad.id === selectedId
          const reason = item.reasons[0]
          return (
            <div
              key={item.salad.id}
              className={`rounded-2xl border px-3 py-2 ${selected ? 'border-[var(--green)] bg-[var(--green-soft)]' : 'border-[var(--line)] bg-[var(--paper)]'}`}
            >
              <button
                type="button"
                className="min-h-11 w-full text-left"
                onClick={() => {
                  if (applyOnTap && onPick) onPick(item.salad.id)
                  else onOpenSalad?.(item.salad.id)
                }}
              >
                <span className="flex items-start justify-between gap-2">
                  <span className="block font-medium leading-snug">{item.salad.title}</span>
                  <span className="shrink-0 text-xs font-semibold text-[var(--green-deep)]">пара {item.score}</span>
                </span>
                <span className="mt-1 flex flex-wrap gap-1.5 text-xs">
                  <span className={`rounded-full px-2 py-1 ${selected ? 'bg-[var(--paper)] text-[var(--ink)]' : 'bg-[var(--stone)] text-[var(--ink-soft)]'}`}>{reason}</span>
                  {item.reasons[1] && (
                    <span className={`rounded-full px-2 py-1 ${selected ? 'bg-[var(--paper)] text-[var(--ink)]' : 'bg-[var(--stone)] text-[var(--ink-soft)]'}`}>{item.reasons[1]}</span>
                  )}
                  {!compact && (
                    <span className={`rounded-full px-2 py-1 ${selected ? 'bg-[var(--paper)] text-[var(--ink-soft)]' : 'bg-[var(--stone)] text-[var(--ink-soft)]'}`}>{item.salad.cookTimeMin} мин</span>
                  )}
                  {(ironFocus || ironRich) && item.hasVitaminC && !item.reasons.some((entry) => entry.includes('Витамин С')) && (
                    <span className={`rounded-full px-2 py-1 text-[var(--green-deep)] ${selected ? 'bg-[var(--paper)]' : 'bg-[var(--green-soft)]'}`}>+ Витамин С</span>
                  )}
                  {(ironFocus || ironRich) && !item.hasCalcium && ironRich && !item.reasons.some((entry) => entry.includes('кальц') || entry.includes('брынз')) && (
                    <span className={`rounded-full px-2 py-1 text-[var(--green-deep)] ${selected ? 'bg-[var(--paper)]' : 'bg-[var(--green-soft)]'}`}>Без брынзы</span>
                  )}
                </span>
              </button>
              {!compact && applyOnTap && onOpenSalad && (
                <button type="button" className="min-h-11 text-sm text-[var(--green)]" onClick={() => onOpenSalad(item.salad.id)}>
                  Открыть рецепт
                </button>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function Badge({ children, tone }: { children: ReactNode; tone?: 'green' | 'warn' }) {
  const cls = tone === 'green' ? 'bg-[var(--green-soft)] text-[var(--green-deep)]' : tone === 'warn' ? 'bg-[var(--terracotta-soft)] text-[var(--terracotta)]' : 'bg-[var(--stone)] text-[var(--ink-soft)]'
  return <span className={`rounded-full px-2.5 py-1 ${cls}`}>{children}</span>
}

function RecipeSheet({
  recipe,
  day,
  kind,
  view,
  selection,
  onRestore,
  ratings,
  allRatings,
  ironFocus,
  week,
  onClose,
  onView,
  onCook,
  onRate,
  onSwapIngredient,
  onOpenSalad,
  onPickSalad,
}: {
  recipe: Recipe
  day?: DaySlot
  kind?: 'main' | 'salad'
  view: PersonView
  selection: ReturnType<typeof recipeSelection>
  onRestore: () => void
  ratings: Partial<Record<RatingPerson, RatingValue>>
  allRatings: PersistedState['ratings']
  ironFocus: boolean
  week: WeekPlan | null
  onClose: () => void
  onView: (view: PersonView) => void
  onCook: () => void
  onRate: (person: RatingPerson, value: RatingValue) => void
  onSwapIngredient: (ingredientId: string) => void
  onOpenSalad: (recipeId: string) => void
  onPickSalad: (saladId: string) => void
}) {
  const { swaps, preparation } = selection
  const lines = resolveLines(recipe, swaps)
  const batch = recipeMacros(recipe, swaps)
  const dish = plannedRecipe(recipe, swaps)
  const portion = view === 'batch' ? selection.factor : mealFactor(view) * (recipe.type === 'main' ? 1 : 2)
  const shown = scaleMacros(batch, portion)
  const iron = recipeIron(recipe, swaps) * portion
  const pairedSalad = day && kind !== 'salad' ? getRecipe(day.saladId) : null
  const pairedDish = day && pairedSalad ? plannedRecipe(pairedSalad, day.saladSwaps) : null
  const pairedMain = day && kind === 'salad' ? getRecipe(day.recipeId) : null
  const vitaminC = pairedSalad
    ? mealHasVitaminC(recipe, pairedSalad, swaps, day?.saladSwaps ?? {})
    : pairedMain
      ? mealHasVitaminC(pairedMain, recipe, day?.mainSwaps ?? {}, swaps)
      : linesHaveVitaminC(recipe, swaps)
  const calciumClash = pairedSalad
    ? calciumConflictsWithIron(recipe, pairedSalad, swaps, day?.saladSwaps ?? {})
    : pairedMain
      ? calciumConflictsWithIron(pairedMain, recipe, day?.mainSwaps ?? {}, swaps)
      : false
  const ironRich = isHighIronRecipe(recipe, swaps)
  const pairing = {
    ironFocus,
    ratings: allRatings,
    adjacentSaladIds: day && week ? adjacentSaladIds(week.days, day.id) : [],
  }
  const saladPairs = recipe.type === 'main' ? recommendSalads(dish,
    saladRecipes.map(item => item.id === pairedDish?.id ? pairedDish : item), pairing, 3) : []
  const pairClash = Boolean(day && pairedDish && saladClashesWithMain(dish, pairedDish, pairing))
  const bestPair = recipe.type === 'main' ? bestSaladForMain(dish, pairing) : undefined

  return (
    <div className="fixed inset-0 z-40 overflow-y-auto bg-[var(--stone)]">
      <div className="mx-auto max-w-2xl px-4 py-4 pb-28">
        <button type="button" onClick={onClose} className="min-h-11 text-sm text-[var(--green)]">Закрыть</button>
        <p className="mt-2 text-sm text-[var(--terracotta)]">{recipe.type === 'main' ? 'Основное блюдо' : 'Салат'} · {proteinLabel[dish.proteinCategory]}{preparation && ` · ${preparation.cookTimeMin} мин`}</p>
        <h2 className="serif mt-1 text-3xl leading-tight">{preparation?.title ?? recipe.title}</h2>
        {preparation?.note && <p className="mt-2 text-sm text-[var(--ink-soft)]">{preparation.note}</p>}
        {!preparation && (
          <div role="alert" className="mt-3 rounded-2xl bg-[var(--terracotta-soft)] p-4">
            {Object.entries(selection.restoreField ? day?.[selection.restoreField] ?? {} : swaps).map(([fromId, swap]) => swap.toId && (
              <p key={fromId} className="font-semibold">{getIngredient(fromId).name} → {getIngredient(swap.toId).name}</p>
            ))}
            Для сохранённой замены нет проверенных шагов. В расчётах использован исходный состав.
            Шаги и таймеры скрыты до отмены замены.
            <button type="button" className="mt-2 block min-h-11 font-semibold" onClick={onRestore}>
              Вернуть исходный состав
            </button>
          </div>
        )}
        <div className="mt-4 grid grid-cols-3 gap-2">
          <ViewChipLight active={view === 'dmitriy'} label={recipe.type === 'salad' ? 'Дмитрий 60%' : 'Дмитрий 30%'} onClick={() => onView('dmitriy')} />
          <ViewChipLight active={view === 'girlfriend'} label={recipe.type === 'salad' ? 'Девушка 40%' : 'Девушка 20%'} onClick={() => onView('girlfriend')} />
          <ViewChipLight active={view === 'batch'} label={selection.factor === 0.5 ? 'На двоих' : 'Вся партия'} onClick={() => onView('batch')} />
        </div>
        <p className="mt-3 text-sm">{formatMacros(shown)}</p>
        <p className="mt-1 text-sm">Железо: {formatIron(iron)}</p>
        <div className="mt-2 flex flex-wrap gap-2 text-xs">
          {vitaminC && <Badge tone="green">+ Витамин С</Badge>}
          {calciumClash && <Badge tone="warn">Сыр рядом с железом</Badge>}
        </div>
        {ironRich && (
          <p className="mt-2 text-sm text-[var(--ink-soft)]">
            {vitaminC
              ? 'Для лучшего усвоения железа: витамин С уже в блюде/салате, а чай и кофе лучше пить через час после еды.'
              : 'Для лучшего усвоения железа чай и кофе лучше пить через час после еды. Перец, брокколи, томаты или лайм добавляют витамин С.'}
          </p>
        )}
        <p className="text-xs text-[var(--ink-soft)]">
          {recipe.type === 'main'
            ? selection.factor === 0.5
              ? 'На один приём пищи для двоих идёт половина полной партии. Доли указаны от полной партии.'
              : 'Для основного блюда 30% и 20% — порция одного приёма. Вся партия закрывает ужин и обед.'
            : 'Салат рассчитан на двоих.'}
        </p>

        {recipe.type === 'main' && (
          <>
            <SaladPairingList
              title="Идеальная пара — салаты"
              recommendations={saladPairs}
              selectedId={day?.saladId}
              ironFocus={ironFocus}
              ironRich={ironRich}
              applyOnTap={Boolean(day)}
              onPick={day ? onPickSalad : undefined}
              onOpenSalad={onOpenSalad}
            />
            {day && pairClash && bestPair && (
              <button
                type="button"
                onClick={() => onPickSalad(bestPair.salad.id)}
                className="mt-2 min-h-11 w-full rounded-full bg-[var(--green)] px-4 text-sm font-semibold text-white"
              >
                Поставить лучший салат
              </button>
            )}
          </>
        )}

        <h3 className="mt-6 font-semibold">Ингредиенты</h3>
        {selection.field && preparation && !selection.cooked && <p className="mt-1 text-sm text-[var(--ink-soft)]">Нажмите на продукт, чтобы изменить количество, выбрать замену или добавить заметку.</p>}
        <ul className="mt-2 grid gap-2">
          {lines.map((line) => {
            const ingredient = getIngredient(line.ingredientId)
            const editable = Boolean(selection.field && preparation)
            const canSwap = substitutionsFor(line.originalId, recipe.id, swaps).length > 0
            const adjusted = swaps[line.originalId]?.amount !== undefined
            return (
              <li key={`${line.originalId}-${line.ingredientId}`} className="relative flex items-center justify-between gap-3 rounded-2xl bg-[var(--paper)] px-3 py-2">
                <div>
                  <p>{ingredient.name}</p>
                  <p className="text-sm text-[var(--ink-soft)]">
                    {formatAmount(line.ingredientId, line.amount * portion)}
                    {line.swapped && ` · вместо «${getIngredient(line.originalId).name}»`}
                    {adjusted && ' · своё количество'}
                    {line.note ? ` · ${line.note}` : ''}
                    {line.customNote ? ` · Заметка: ${line.customNote}` : ''}
                  </p>
                </div>
                {editable && (
                  <button type="button" aria-label={`Изменить · ${ingredient.name}`} className="min-h-11 shrink-0 text-sm font-semibold text-[var(--green)] after:absolute after:inset-0" onClick={() => onSwapIngredient(line.originalId)}>
                    {selection.cooked ? 'Заметка' : canSwap ? 'Заменить' : 'Изменить'}
                  </button>
                )}
              </li>
            )
          })}
        </ul>

        {preparation && (
          <>
            <h3 className="mt-6 font-semibold">Шаги</h3>
            <ol className="mt-2 grid gap-2">
              {preparation.steps.map((step, index) => (
                <li key={step.text} className="rounded-2xl bg-[var(--paper)] px-3 py-3">
                  <p><span className="font-semibold">{index + 1}. </span>{step.text}</p>
                  {step.timerMin ? <p className="mt-1 text-sm text-[var(--terracotta)]">Таймер {step.timerMin} мин</p> : null}
                </li>
              ))}
            </ol>
          </>
        )}

        <h3 className="mt-6 font-semibold">Оценка на двоих</h3>
        <RatingRow person="Дмитрий" value={ratings.dmitriy} onRate={(value) => onRate('dmitriy', value)} />
        <RatingRow person="Девушка" value={ratings.girlfriend} onRate={(value) => onRate('girlfriend', value)} />

        {preparation && (
          <button type="button" onClick={onCook} className="mt-6 min-h-12 w-full rounded-full bg-[var(--green)] font-semibold text-white">
            Режим готовки
          </button>
        )}
        {selection.field && preparation && (
          <p className="mt-2 text-center text-xs text-[var(--ink-soft)]">Доступны только замены с проверенными шагами. Заметки не меняют состав.</p>
        )}
      </div>
    </div>
  )
}

function ViewChipLight({ active, label, onClick }: { active: boolean; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={`min-h-11 rounded-full px-2 text-sm ${active ? 'bg-[var(--green)] text-white' : 'bg-[var(--paper)] text-[var(--ink)]'}`}>
      {label}
    </button>
  )
}

function RatingRow({ person, value, onRate }: { person: string; value?: RatingValue; onRate: (value: RatingValue) => void }) {
  return (
    <div className="mt-2">
      <p className="text-sm text-[var(--ink-soft)]">{person}</p>
      <div className="mt-1 flex flex-wrap gap-2">
        {(['love', 'ok', 'hide'] as RatingValue[]).map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => onRate(item)}
            className={`min-h-11 rounded-full px-3 text-sm ${value === item ? 'bg-[var(--terracotta)] text-white' : 'bg-[var(--paper)]'}`}
          >
            {ratingLabel[item]}
          </button>
        ))}
      </div>
    </div>
  )
}

function DishSwapSheet({
  options,
  onClose,
  onMore,
  onPick,
}: {
  options: SwapOption[]
  onClose: () => void
  onMore: () => void
  onPick: (option: SwapOption) => void
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/30" onClick={onClose}>
      <div className="max-h-[80dvh] w-full overflow-y-auto rounded-t-3xl bg-[var(--paper)] p-4" onClick={(event) => event.stopPropagation()}>
        <p className="serif text-2xl">Выберите ужин</p>
        <p className="mt-1 text-sm text-[var(--ink-soft)]">3–4 варианта без супов, с подходящим салатом. Супы остаются только на обед.</p>
        <div className="mt-3 grid gap-2">
          {options.map((option) => (
            <button key={option.recipe.id} type="button" className="min-h-14 rounded-2xl border border-[var(--line)] px-3 py-2 text-left" onClick={() => onPick(option)}>
              <span className="font-medium">{option.recipe.title}</span>
              <span className="mt-1 block text-sm text-[var(--ink-soft)]">{option.reason} · салат: {option.salad.title}</span>
            </button>
          ))}
        </div>
        <button type="button" className="mt-3 min-h-11 rounded-full border border-[var(--line)] px-4" onClick={onMore}>
          Другие варианты
        </button>
      </div>
    </div>
  )
}

function CookMode({ recipe, swaps, factor, onClose }: { recipe: Recipe; swaps: Record<string, Swap>; factor: number; onClose: () => void }) {
  const [done, setDone] = useState<Record<number, boolean>>({})
  const lines = resolveLines(recipe, swaps)
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-[#f7f1e8]">
      <div className="mx-auto max-w-2xl px-4 py-4 pb-16">
        <button type="button" onClick={onClose} className="min-h-11 text-[var(--green)]">Выйти из готовки</button>
        <h2 className="serif mt-2 text-3xl leading-tight">{recipe.title}</h2>
        {Object.values(swaps).some(s => s.amount !== undefined) && <p className="mt-2 text-sm">Количество изменено. Время ориентировочное, проверяйте готовность.</p>}
        <ul className="mt-4 grid gap-1 text-lg">
          {lines.map((line) => (
            <li key={line.originalId}>{getIngredient(line.ingredientId).name} — {formatAmount(line.ingredientId, line.amount * factor)}{line.customNote && <span className="block text-sm">{line.customNote}</span>}</li>
          ))}
        </ul>
        <div className="mt-6 grid gap-3">
          {recipe.steps.map((step, index) => (
            <article key={step.text} className={`rounded-3xl px-4 py-4 ${done[index] ? 'bg-[var(--green-soft)]' : 'bg-white'}`}>
              <label className="flex items-start gap-3">
                <input type="checkbox" className="mt-1 h-6 w-6" checked={Boolean(done[index])} onChange={() => setDone((prev) => ({ ...prev, [index]: !prev[index] }))} />
                <span className="text-xl leading-snug">{step.text}</span>
              </label>
              {step.timerMin ? <StepTimer minutes={step.timerMin} /> : null}
            </article>
          ))}
        </div>
      </div>
    </div>
  )
}

function StepTimer({ minutes }: { minutes: number }) {
  const total = minutes * 60
  const [left, setLeft] = useState(total)
  const [running, setRunning] = useState(false)
  const [finished, setFinished] = useState(false)

  useEffect(() => {
    if (!running) return
    const id = window.setInterval(() => {
      setLeft((value) => {
        if (value <= 1) {
          window.clearInterval(id)
          setRunning(false)
          setFinished(true)
          beep()
          return 0
        }
        return value - 1
      })
    }, 1000)
    return () => window.clearInterval(id)
  }, [running])

  const mm = String(Math.floor(left / 60)).padStart(2, '0')
  const ss = String(left % 60).padStart(2, '0')

  return (
    <div className="mt-3 rounded-2xl bg-[var(--stone)] px-3 py-3">
      <p className="serif text-4xl tabular-nums">{mm}:{ss}</p>
      {finished && <p className="mt-1 font-semibold text-[var(--terracotta)]">Время вышло</p>}
      <div className="mt-2 flex gap-2">
        <button type="button" className="min-h-11 rounded-full bg-[var(--green)] px-4 text-white" onClick={() => { setFinished(false); setRunning(true) }}>Старт</button>
        <button type="button" className="min-h-11 rounded-full border border-[var(--line)] px-4" onClick={() => setRunning(false)}>Пауза</button>
        <button type="button" className="min-h-11 rounded-full border border-[var(--line)] px-4" onClick={() => { setRunning(false); setLeft(total); setFinished(false) }}>Сброс</button>
      </div>
    </div>
  )
}

function beep() {
  try {
    const ctx = new AudioContext()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.frequency.value = 740
    gain.gain.value = 0.04
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start()
    osc.stop(ctx.currentTime + 0.25)
  } catch {
    // Audio is optional if the browser blocks it.
  }
}

function positionWord(count: number): string {
  const n10 = count % 10
  const n100 = count % 100
  if (n10 === 1 && n100 !== 11) return 'позиция'
  if (n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14)) return 'позиции'
  return 'позиций'
}

function ShoppingPreview({
  lines,
  total,
  onOpenShop,
}: {
  lines: ShoppingLine[]
  total: number
  onOpenShop: () => void
}) {
  const buyable = lines.filter((line) => line.toBuy > 0)
  return (
    <details className="rounded-3xl border border-[var(--line)] bg-[var(--paper)] px-4 py-3">
      <summary className="min-h-11 cursor-pointer list-none font-semibold leading-snug">
        Докупить на неделю
        <span className="mt-1 block text-sm font-medium text-[var(--ink-soft)]">{buyable.length} {positionWord(buyable.length)} · ~{formatRub(total)}</span>
      </summary>
      <ul className="mt-2 grid gap-1 text-sm">
        {buyable.slice(0, 8).map((line) => (
          <li key={line.ingredientId} className="flex justify-between gap-3">
            <span>{line.name}: {formatAmount(line.ingredientId, line.toBuy)}</span>
            <span>{formatRub(line.cost)}</span>
          </li>
        ))}
      </ul>
      {buyable.length > 8 && <p className="mt-1 text-xs text-[var(--ink-soft)]">И ещё {buyable.length - 8} в полном списке</p>}
      <button type="button" onClick={onOpenShop} className="mt-3 min-h-11 rounded-full bg-[var(--green)] px-4 text-sm text-white">
        Открыть список покупок
      </button>
    </details>
  )
}

const BUY_UNITS: Unit[] = ['г', 'мл', 'шт', 'уп', 'ч. л.', 'ст. л.', 'зубч.']

function ShoppingScreen({
  week,
  lines,
  checked,
  buyOverrides,
  onBuyOverride,
  onToggle,
  onCopy,
}: {
  week: WeekPlan | null
  lines: ReturnType<typeof buildShoppingList>
  checked: string[]
  buyOverrides: Record<string, BuyOverride>
  onBuyOverride: (id: string, override: BuyOverride | null) => void
  onToggle: (id: string) => void
  onCopy: () => void
}) {
  if (!week) return <p className="text-[var(--ink-soft)]">Сначала соберите неделю на экране «Меню».</p>
  const buyable = lines.filter((line) => line.toBuy > 0)
  const groups = groupShopping(buyable)
  const done = buyable.filter((line) => isShoppingItemChecked(checked, line)).length
  const progress = buyable.length === 0 ? 0 : Math.round((done / buyable.length) * 100)

  return (
    <section>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="serif text-3xl">Докупить</h2>
          <p className="text-sm text-[var(--ink-soft)]">{buyable.length} поз. · {formatRub(shoppingTotal(lines))} · остатки уже вычтены · цены ориентировочные</p>
        </div>
        <button type="button" onClick={onCopy} className="min-h-11 shrink-0 whitespace-nowrap rounded-full bg-[var(--green)] px-4 text-sm text-white">Скопировать список</button>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-[var(--line)]">
        <div className="h-full bg-[var(--green)]" style={{ width: `${progress}%` }} />
      </div>
      <p className="mt-1 text-xs text-[var(--ink-soft)]">Отмечено {done} из {buyable.length}</p>
      <div className="mt-4 grid gap-4">
        {groups.map((group) => (
          <section key={group.category}>
            <h3 className="font-semibold">{group.category}</h3>
            <ul className="mt-2 grid gap-2">
              {group.lines.map((line) => {
                const itemKey = shoppingItemKey(line)
                const isChecked = isShoppingItemChecked(checked, itemKey)
                return (
                  <li key={itemKey} className={`rounded-2xl px-3 py-2 ${isChecked ? 'bg-[var(--green-soft)]' : 'bg-[var(--paper)]'}`}>
                    <button
                      type="button"
                      aria-pressed={isChecked}
                      onClick={() => onToggle(itemKey)}
                      className="flex min-h-14 w-full items-center justify-between gap-3 text-left"
                    >
                      <span className="min-w-0">
                        <span className={`block ${isChecked ? 'line-through' : ''}`}>{line.name}</span>
                        <span className="text-sm text-[var(--ink-soft)]">
                          {line.atHome > 0
                            ? `По рецептам: ${formatAmount(line.ingredientId, line.needed)} · дома ${formatAmount(line.ingredientId, line.atHome)} → докупить ${formatAmount(line.ingredientId, line.toBuy)}`
                            : `По рецептам: ${formatAmount(line.ingredientId, line.toBuy)}`}
                        </span>
                      </span>
                      <span className="shrink-0 whitespace-nowrap text-sm">{formatRub(line.cost)}</span>
                    </button>
                    <BuyAmountEditor
                      ingredientId={itemKey}
                      fallbackAmount={line.toBuy}
                      fallbackUnit={getIngredient(itemKey).unit}
                      value={buyOverrides[itemKey]}
                      onChange={(override) => onBuyOverride(itemKey, override)}
                    />
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
      </div>
    </section>
  )
}

function BuyAmountEditor({
  ingredientId,
  fallbackAmount,
  fallbackUnit,
  value,
  onChange,
}: {
  ingredientId: string
  fallbackAmount: number
  fallbackUnit: Unit
  value?: BuyOverride
  onChange: (override: BuyOverride | null) => void
}) {
  const amount = value?.amount ?? fallbackAmount
  const unit = value?.unit ?? fallbackUnit
  return (
    <label className="mt-2 flex flex-wrap items-center gap-2 text-sm">
      Купить:
      <input
        type="number"
        min={0}
        step="any"
        inputMode="decimal"
        value={Number.isFinite(amount) ? amount : 0}
        max={1_000_000}
        onChange={(event) => {
          const next = Number(event.target.value)
          if (Number.isFinite(next) && next >= 0 && next <= 1_000_000) onChange({ amount: next, unit })
        }}
        className="min-h-11 w-24 rounded-xl border border-[var(--line)] bg-white px-2"
        aria-label={`Своя фасовка для ${getIngredient(ingredientId).name}`}
      />
      <select
        value={unit}
        onChange={(event) => onChange({ amount, unit: event.target.value as Unit })}
        className="min-h-11 rounded-xl border border-[var(--line)] bg-white px-2"
      >
        {BUY_UNITS.map((item) => <option key={item} value={item}>{item}</option>)}
      </select>
      {value && (
        <button type="button" className="min-h-11 text-[var(--green)]" onClick={() => onChange(null)}>
          Как в рецептах
        </button>
      )}
      {value && <span className="text-xs text-[var(--ink-soft)]">в списке: {formatPlainAmount(value.amount, value.unit)}</span>}
    </label>
  )
}

function FridgeScreen({
  leftovers,
  onChange,
  onRebuild,
  onOpen,
}: {
  leftovers: Leftover[]
  onChange: (leftovers: Leftover[], pace?: SavePace) => void
  onRebuild: () => void
  onOpen: (recipeId: string) => void
}) {
  const [query, setQuery] = useState('')
  const [adding, setAdding] = useState(false)
  const [draftName, setDraftName] = useState('')
  const [draftAmount, setDraftAmount] = useState('200')
  const [draftUnit, setDraftUnit] = useState<Unit>('г')
  const [draftCategory, setDraftCategory] = useState<IngredientCategory>('Овощи и зелень')
  const [amountDrafts, setAmountDrafts] = useState<Record<string, string>>({})
  const dishes = dishesUsingLeftovers(leftovers.filter((item) => findIngredient(item.ingredientId)))
  const needle = normalizeSearch(query)
  const visibleLeftovers = leftovers.filter((item) => !needle || normalizeSearch(leftoverName(item)).includes(needle))
  const matches = needle
    ? ingredients.filter((item) => normalizeSearch(item.name).includes(needle)).slice(0, 12)
    : []

  function upsert(next: Leftover) {
    const rest = leftovers.filter((item) => item.ingredientId !== next.ingredientId)
    onChange([...rest, next])
  }

  function updateAmount(item: Leftover, amount: number, pace: SavePace = 'fast') {
    if (!Number.isFinite(amount) || amount < 0 || amount > 1_000_000) return
    onChange(leftovers.map((row) => (row.ingredientId === item.ingredientId ? { ...row, amount } : row)), pace)
  }

  function addProduct() {
    const name = draftName.trim()
    const amount = Number(draftAmount.replace(',', '.'))
    if (!name || !draftAmount.trim() || !Number.isFinite(amount) || amount < 0 || amount > 1_000_000) return
    const catalog = findIngredientByName(name)
    if (catalog) {
      upsert({ ingredientId: catalog.id, amount, urgent: false })
    } else {
      upsert({
        ingredientId: `custom:${normalizeSearch(name)}`,
        amount,
        urgent: false,
        customName: name,
        customUnit: draftUnit,
        customCategory: draftCategory,
      })
    }
    setDraftName('')
    setDraftAmount('200')
    setAdding(false)
    setQuery('')
  }

  return (
    <section>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="serif text-3xl">Остатки дома</h2>
        <button type="button" className="min-h-11 rounded-full bg-[var(--green)] px-4 font-semibold text-white" onClick={() => setAdding((value) => !value)}>
          + Добавить продукт
        </button>
      </div>
      <div className="relative mt-3">
        <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ink-soft)]" size={18} />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Найти продукт"
          className="min-h-12 w-full rounded-2xl border border-[var(--line)] bg-[var(--paper)] py-2 pl-10 pr-12"
        />
        {query && (
          <button type="button" aria-label="Очистить поиск" className="absolute right-1 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center" onClick={() => setQuery('')}>
            <X size={18} />
          </button>
        )}
      </div>
      {adding && (
        <form
          className="mt-3 grid gap-2 rounded-2xl bg-[var(--paper)] p-3"
          onSubmit={(event) => {
            event.preventDefault()
            addProduct()
          }}
        >
          <input value={draftName} onChange={(event) => setDraftName(event.target.value)} placeholder="Название" className="min-h-11 rounded-xl border border-[var(--line)] px-3" />
          <div className="grid grid-cols-2 gap-2">
            <input value={draftAmount} onChange={(event) => setDraftAmount(event.target.value)} inputMode="decimal" placeholder="Количество" className="min-h-11 rounded-xl border border-[var(--line)] px-3" />
            <select value={draftUnit} onChange={(event) => setDraftUnit(event.target.value as Unit)} className="min-h-11 rounded-xl border border-[var(--line)] px-2">
              {BUY_UNITS.map((unit) => <option key={unit} value={unit}>{unit}</option>)}
            </select>
          </div>
          <select value={draftCategory} onChange={(event) => setDraftCategory(event.target.value as IngredientCategory)} className="min-h-11 rounded-xl border border-[var(--line)] px-2">
            {CATEGORIES.map((category) => <option key={category} value={category}>{category}</option>)}
          </select>
          <button type="submit" className="min-h-11 rounded-full bg-[var(--green)] font-semibold text-white">Сохранить продукт</button>
        </form>
      )}
      {!query && (
        <div className="mt-2 flex flex-wrap gap-2">
          {QUICK_LEFTOVERS.map((id) => (
            <button key={id} type="button" className="min-h-11 rounded-full bg-[var(--paper)] px-3 text-sm" onClick={() => upsert({ ingredientId: id, amount: leftovers.find((item) => item.ingredientId === id)?.amount ?? 200, urgent: false })}>
              {getIngredient(id).name}
            </button>
          ))}
        </div>
      )}
      {query && visibleLeftovers.length === 0 && matches.length === 0 && (
        <p className="mt-3 text-sm text-[var(--ink-soft)]">Ничего не найдено. Очистите поиск или добавьте продукт.</p>
      )}
      <ul className="mt-4 grid gap-2">
        {visibleLeftovers.map((item) => (
          <li key={item.ingredientId} className="rounded-2xl bg-[var(--paper)] p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="font-medium">{leftoverName(item)}</p>
              <button type="button" className="min-h-11 text-sm text-[var(--terracotta)]" onClick={() => onChange(leftovers.filter((row) => row.ingredientId !== item.ingredientId))}>Убрать</button>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button type="button" className="grid h-11 w-11 place-items-center rounded-full border border-[var(--line)]" onClick={() => updateAmount(item, Math.max(0, item.amount - amountStep(item)))}>−</button>
              <input
                type="text"
                inputMode="decimal"
                value={amountDrafts[item.ingredientId] ?? String(item.amount).replace('.', ',')}
                onChange={(event) => {
                  const raw = event.target.value
                  setAmountDrafts((prev) => ({ ...prev, [item.ingredientId]: raw }))
                  const parsed = Number(raw.replace(',', '.'))
                  if (Number.isFinite(parsed)) updateAmount(item, parsed, 'debounced')
                }}
                onBlur={() => setAmountDrafts((prev) => {
                  const next = { ...prev }
                  delete next[item.ingredientId]
                  return next
                })}
                className="min-h-11 w-24 rounded-xl border border-[var(--line)] px-3"
              />
              <button type="button" className="grid h-11 w-11 place-items-center rounded-full border border-[var(--line)]" onClick={() => updateAmount(item, item.amount + amountStep(item))}>+</button>
              <span className="text-sm">{leftoverUnit(item)}</span>
              <button type="button" onClick={() => onChange(leftovers.map((row) => (row.ingredientId === item.ingredientId ? { ...row, urgent: !row.urgent } : row)))} className={`min-h-11 rounded-full px-3 text-sm ${item.urgent ? 'bg-[var(--terracotta)] text-white' : 'bg-[var(--stone)]'}`}>
                Срочно (1–2 дня)
              </button>
            </div>
          </li>
        ))}
      </ul>
      {query && matches.length > 0 && (
        <ul className="mt-2 grid gap-1">
          {matches.map((item) => (
            <li key={item.id}>
              <button type="button" className="min-h-11 w-full rounded-xl bg-[var(--paper)] px-3 text-left" onClick={() => { upsert({ ingredientId: item.id, amount: leftovers.find((row) => row.ingredientId === item.id)?.amount ?? 200, urgent: false }); setQuery('') }}>
                Добавить: {item.name}
              </button>
            </li>
          ))}
        </ul>
      )}
      {leftovers.length > 0 && (
        <button type="button" onClick={onRebuild} className="mt-4 min-h-12 w-full rounded-full bg-[var(--terracotta)] font-semibold text-white">
          Пересобрать неделю с учётом остатков
        </button>
      )}
      <h3 className="mt-6 font-semibold">Что можно приготовить сейчас</h3>
      <ul className="mt-2 grid gap-2">
        {dishes.slice(0, 8).map((recipe) => (
          <li key={recipe.id}>
            <button type="button" className="min-h-12 w-full rounded-2xl bg-[var(--paper)] px-3 text-left" onClick={() => onOpen(recipe.id)}>{recipe.title}</button>
          </li>
        ))}
        {dishes.length === 0 && <li className="text-sm text-[var(--ink-soft)]">Отметьте продукты, и здесь появятся подходящие блюда.</li>}
      </ul>
    </section>
  )
}

function normalizeSearch(value: string): string {
  return value.trim().toLocaleLowerCase('ru-RU').replaceAll('ё', 'е')
}

function leftoverName(item: Leftover): string {
  return item.customName ?? findIngredient(item.ingredientId)?.name ?? item.ingredientId
}

function leftoverUnit(item: Leftover): string {
  return item.customUnit ?? findIngredient(item.ingredientId)?.unit ?? 'г'
}

function amountStep(item: Leftover): number {
  const unit = leftoverUnit(item)
  if (unit === 'шт' || unit === 'зубч.' || unit === 'уп') return 1
  if (unit === 'ч. л.' || unit === 'ст. л.') return 0.5
  return 10
}

function BaseScreen({
  ratings,
  week,
  onOpen,
  onAssign,
}: {
  ratings: PersistedState['ratings']
  week: WeekPlan | null
  onOpen: (recipeId: string) => void
  onAssign: (dayId: string, recipeId: string) => void
}) {
  const [query, setQuery] = useState('')
  const [type, setType] = useState<'all' | 'main' | 'salad'>('all')
  const [protein, setProtein] = useState('all')
  const [cookware, setCookware] = useState('all')
  const [time, setTime] = useState('all')
  const [budget, setBudget] = useState('all')
  const [rating, setRating] = useState('all')
  const [ironOnly, setIronOnly] = useState(false)
  const [assignId, setAssignId] = useState<string | null>(null)

  const list = recipes.filter((recipe) => {
    if (type !== 'all' && recipe.type !== type) return false
    if (protein !== 'all' && recipe.proteinCategory !== protein) return false
    if (cookware !== 'all' && !recipe.cookware.includes(cookware as Recipe['cookware'][number])) return false
    if (time === 'fast' && recipe.cookTimeMin > 25) return false
    if (budget !== 'all' && recipe.budgetTier !== budget) return false
    const marks = ratings[recipe.id]
    if (rating === 'love' && marks?.dmitriy !== 'love' && marks?.girlfriend !== 'love') return false
    if (rating === 'hide' && marks?.dmitriy !== 'hide' && marks?.girlfriend !== 'hide') return false
    if (rating === 'unrated' && (marks?.dmitriy || marks?.girlfriend)) return false
    if (ironOnly && !isHighIronRecipe(recipe)) return false
    if (query) {
      const haystack = [
        recipe.title,
        ...recipe.ingredients.map((line) => getIngredient(line.ingredientId).name),
      ].join(' ').toLowerCase()
      const needle = query.toLowerCase().trim()
      const stem = needle.length > 4 ? needle.slice(0, -1) : needle
      if (!haystack.includes(needle) && !haystack.includes(stem)) return false
    }
    return true
  })

  return (
    <section>
      <h2 className="serif text-3xl">База рецептов</h2>
      <p className="text-sm text-[var(--ink-soft)]">{mainRecipes.length} основных блюд и {saladRecipes.length} салатов</p>
      <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Поиск по названию" className="mt-3 min-h-12 w-full rounded-2xl border border-[var(--line)] bg-[var(--paper)] px-3" />
      <button
        type="button"
        onClick={() => setIronOnly((value) => !value)}
        aria-pressed={ironOnly}
        className={`mt-2 min-h-11 rounded-full border px-4 text-sm ${ironOnly ? 'border-[var(--green)] bg-[var(--green-soft)]' : 'border-[var(--line)] bg-[var(--paper)]'}`}
      >
        Много железа
      </button>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <select value={type} onChange={(event) => setType(event.target.value as typeof type)} className="min-h-11 rounded-xl border border-[var(--line)] bg-[var(--paper)] px-2">
          <option value="all">Все типы</option>
          <option value="main">Основные</option>
          <option value="salad">Салаты</option>
        </select>
        <select value={protein} onChange={(event) => setProtein(event.target.value)} className="min-h-11 rounded-xl border border-[var(--line)] bg-[var(--paper)] px-2">
          <option value="all">Любой белок</option>
          <option value="poultry">Птица</option>
          <option value="fish">Рыба</option>
          <option value="seafood">Морепродукты</option>
          <option value="beef">Говядина</option>
          <option value="mixed">Смешанное</option>
        </select>
        <select value={cookware} onChange={(event) => setCookware(event.target.value)} className="min-h-11 rounded-xl border border-[var(--line)] bg-[var(--paper)] px-2">
          <option value="all">Любая посуда</option>
          <option value="pan">Сковорода</option>
          <option value="pot">Кастрюля</option>
          <option value="multicooker">Мультиварка</option>
        </select>
        <select value={time} onChange={(event) => setTime(event.target.value)} className="min-h-11 rounded-xl border border-[var(--line)] bg-[var(--paper)] px-2">
          <option value="all">Любое время</option>
          <option value="fast">До 25 минут</option>
        </select>
        <select value={budget} onChange={(event) => setBudget(event.target.value)} className="min-h-11 rounded-xl border border-[var(--line)] bg-[var(--paper)] px-2">
          <option value="all">Любой бюджет</option>
          <option value="budget">Бюджетно</option>
          <option value="medium">Средне</option>
          <option value="treat">Побаловать</option>
        </select>
        <select value={rating} onChange={(event) => setRating(event.target.value)} className="min-h-11 rounded-xl border border-[var(--line)] bg-[var(--paper)] px-2">
          <option value="all">Любые оценки</option>
          <option value="love">Есть «Любимое»</option>
          <option value="hide">Есть «Убрать»</option>
          <option value="unrated">Без оценок</option>
        </select>
      </div>
      <ul className="mt-4 grid gap-2">
        {list.length === 0 && <li className="text-sm text-[var(--ink-soft)]">Ничего не найдено. Попробуйте другое слово или снимите фильтр.</li>}
        {list.map((recipe) => {
          const rating = ratings[recipe.id]
          return (
            <li key={recipe.id} className="rounded-2xl bg-[var(--paper)] p-3">
              <button type="button" className="w-full text-left" onClick={() => onOpen(recipe.id)}>
                <p className="font-medium">{recipe.title}</p>
                <p className="text-sm text-[var(--ink-soft)]">{recipe.cookTimeMin} мин · {budgetLabel[recipe.budgetTier]} · {formatMacros(scaleMacros(recipeMacros(recipe), recipe.type === 'main' ? 0.3 : 0.6))} · Железо: {formatIron(recipeIron(recipe) * (recipe.type === 'main' ? 0.3 : 0.6))}</p>
                {(rating?.dmitriy || rating?.girlfriend) && (
                  <p className="text-xs text-[var(--ink-soft)]">Дмитрий: {rating.dmitriy ? ratingLabel[rating.dmitriy] : '—'} · Девушка: {rating.girlfriend ? ratingLabel[rating.girlfriend] : '—'}</p>
                )}
              </button>
              <button type="button" className="mt-2 min-h-11 text-sm text-[var(--green)]" onClick={() => setAssignId(recipe.id)}>Поставить в день</button>
              {assignId === recipe.id && week && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {week.days.map((day) => (
                    <button key={day.id} type="button" className="min-h-11 rounded-full bg-[var(--stone)] px-3 text-sm" onClick={() => { onAssign(day.id, recipe.id); setAssignId(null) }}>
                      {day.cookLabel}
                    </button>
                  ))}
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
