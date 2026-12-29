import { useEffect, useRef, useState } from 'react'
import { Check, X } from 'lucide-react'
import { getIngredient } from './data/ingredients'
import { preparationFor, substitutionsFor, type recipeSelection } from './data/substitutions'
import type { Recipe, Swap } from './data/types'
import { formatRub } from './lib/labels'
import { formatIron, recipeCost, recipeIron, recipeMacros } from './lib/nutrition'
import { amountText, parseQuantity } from './lib/quantity'

export default function IngredientSheet({ recipe, ingredientId, selection, onClose, onApply }: {
  recipe: Recipe
  ingredientId: string
  selection: ReturnType<typeof recipeSelection>
  onClose: () => void
  onApply: (swap?: Swap) => void
}) {
  const modal = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = modal.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])

  const { swaps, factor, cooked } = selection
  const current = swaps[ingredientId]
  const line = recipe.ingredients.find(l => l.ingredientId === ingredientId)!
  const options = substitutionsFor(ingredientId, recipe.id, swaps)
  const initial = current?.toId ?? ingredientId
  const [selected, select] = useState(initial)
  const [note, setNote] = useState(current?.customNote ?? '')
  const [inputs, setInputs] = useState<Record<string, string>>({})
  const chosen = getIngredient(selected)
  const rule = options.find(item => item.toId === selected)
  const recommended = line.amount * (rule?.amountRatio ?? 1)
  const saved = selected === initial ? current?.amount ?? recommended : recommended
  const input = inputs[selected] ?? amountText(saved * factor)
  const value = parseQuantity(input, factor)
  const auto = amountText(recommended * factor)
  const custom = value !== null && amountText(value * factor) !== auto
  const edit: Swap = {}
  if (rule) {
    edit.toId = rule.toId
    edit.amountRatio = rule.amountRatio
  }
  if (custom) edit.amount = value
  if (note.trim()) edit.customNote = note.trim()
  const draft = { ...swaps, [ingredientId]: edit }
  const guide = preparationFor(recipe, draft)
  const macros = recipeMacros(recipe, draft)
  const changed = selected !== initial || edit.amount !== current?.amount || edit.customNote !== current?.customNote
  const scope = factor === 0.5 ? (selection.field === 'lunchSwaps' ? 'На обед для двоих' : 'На ужин для двоих')
    : recipe.type === 'salad' ? 'На салат для двоих' : 'На ужин и обед для двоих'
  const blocked = !options.length && substitutionsFor(ingredientId, recipe.id).length > 0
  const original = getIngredient(ingredientId)
  function setInput(raw: string) {
    setInputs(prev => ({ ...prev, [selected]: raw }))
  }

  return (
    <dialog ref={modal} aria-labelledby="product-heading" onCancel={onClose}
      onClick={event => { if (event.target === event.currentTarget) onClose() }}
      className="fixed inset-x-0 top-auto bottom-0 m-0 mx-auto max-h-[92dvh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-t-3xl bg-[var(--paper)] text-[var(--ink)] backdrop:bg-black/35">
      <form className="px-4 pt-3" onSubmit={event => {
        event.preventDefault()
        if (!changed || !guide || value === null) return
        onApply(Object.keys(edit).length ? edit : undefined)
      }}>
        <div className="flex items-center justify-between gap-2">
          <h2 id="product-heading" className="serif text-2xl leading-tight">{chosen.name}</h2>
          <button type="button" autoFocus aria-label="Закрыть без сохранения" onClick={onClose} className="grid size-11 shrink-0 place-items-center"><X size={21} /></button>
        </div>
        {cooked ? (
          <p className="mt-2 text-sm text-[var(--ink-soft)]">Продукты уже списаны. Чтобы поменять состав или количество, снимите отметку «Приготовлено» в меню.</p>
        ) : (
          <>
            <label htmlFor="ingredient-quantity" className="mt-2 block text-sm font-semibold">{scope}</label>
            <div className="mt-1 flex items-center gap-3">
              <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-[var(--line)] bg-white px-3">
                <input id="ingredient-quantity" type="text" inputMode="decimal" autoComplete="off"
                  value={input} onFocus={e => e.target.select()} onChange={e => setInput(e.target.value)}
                  aria-invalid={value === null} className="min-h-12 w-full min-w-0 tabular-nums" />
                <span className="shrink-0 text-[var(--ink-soft)]">{chosen.unit}</span>
              </div>
              <button type="button" className="min-h-11 shrink-0 text-sm font-semibold text-[var(--green)] disabled:font-normal disabled:text-[var(--ink-soft)]"
                disabled={input === auto} onClick={() => setInput(auto)}>По рецепту · {auto} {chosen.unit}</button>
            </div>
            {value === null ? <p role="alert" className="mt-2 text-sm text-[var(--terracotta)]">Введите положительное число до {(1_000_000 * factor).toLocaleString('ru-RU')} с точностью до трёх знаков после запятой.</p>
              : <p className="mt-2 text-sm text-[var(--ink-soft)]">Остальные количества останутся прежними.{custom && recipe.type === 'main' && ' Время ориентировочное, проверьте готовность.'}</p>}

            {options.length > 0 && <fieldset className="mt-4 grid gap-2">
              <legend className="mb-2 font-semibold">Варианты для рецепта</legend>
              {[{ toId: ingredientId, amountRatio: 1, stepNote: 'Исходный продукт' }, ...options].map(option => {
                const product = getIngredient(option.toId)
                const active = selected === option.toId
                return <button key={product.id} type="button" aria-pressed={active}
                  onClick={() => select(product.id)}
                  className={`rounded-2xl border px-3 py-2 text-left ${active ? 'border-[var(--green)] bg-[var(--green-soft)]' : 'border-[var(--line)]'}`}>
                  <span className="flex items-center justify-between gap-2">
                    <span className="font-semibold">{product.name}</span>
                    <span className="flex shrink-0 items-center gap-1 text-sm">{active && value !== null ? amountText(value * factor) : amountText(line.amount * option.amountRatio * factor)} {product.unit}
                      {active && <Check size={16} aria-hidden />}</span>
                  </span>
                  <span className="mt-0.5 block text-sm text-[var(--ink-soft)]">{option.toId === ingredientId && current?.toId ? 'Вернуть исходный продукт' : option.stepNote}</span>
                </button>
              })}
            </fieldset>}
            {blocked && <p className="mt-3 text-sm">Чтобы заменить ещё один продукт, сначала отмените предыдущую замену в этом блюде.</p>}
            {rule && <p className="mt-3 text-sm">{original.name} → {chosen.name} · {guide?.cookTimeMin} мин</p>}
            {guide && value !== null && <p aria-live="polite" className="mt-3 text-sm text-[var(--ink-soft)]">
              На двоих · {Math.round(macros.kcal * factor)} ккал · белок {Math.round(macros.p * factor)} г · железо {formatIron(recipeIron(recipe, draft) * factor)} · ≈ {formatRub(recipeCost(recipe, draft) * factor)}
            </p>}
          </>
        )}
        <details open={!!current?.customNote || cooked} className="mt-2">
          <summary className="min-h-11 cursor-pointer py-3 text-sm text-[var(--green)]">Заметка к продукту</summary>
          <input aria-label="Заметка к продукту" value={note} maxLength={1000} onChange={e => setNote(e.target.value)}
            className="min-h-11 w-full rounded-xl border border-[var(--line)] bg-white px-3" />
        </details>
        <div className="sticky bottom-0 flex gap-2 bg-[var(--paper)] pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <button type="submit" disabled={!changed || value === null || !guide} className="min-h-12 flex-1 rounded-full bg-[var(--green)] font-semibold text-white disabled:opacity-40">Сохранить</button>
          <button type="button" className="min-h-12 rounded-full px-4" onClick={onClose}>Отмена</button>
        </div>
      </form>
    </dialog>
  )
}
