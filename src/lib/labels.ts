import type { BudgetTier, Cookware, ProteinCategory, RatingValue } from '../data/types'

export const proteinLabel: Record<ProteinCategory, string> = {
  poultry: 'Птица',
  fish: 'Рыба',
  seafood: 'Морепродукты',
  beef: 'Говядина',
  mixed: 'Смешанное',
}

export const cookwareLabel: Record<Cookware, string> = {
  pan: 'Сковорода',
  pot: 'Кастрюля',
  multicooker: 'Мультиварка',
}

export const budgetLabel: Record<BudgetTier, string> = {
  budget: 'Бюджетно',
  medium: 'Средне',
  treat: 'Побаловать',
}

export const ratingLabel: Record<RatingValue, string> = {
  love: 'Любимое',
  ok: 'Ок',
  hide: 'Убрать из выдачи',
}

export function formatRub(value: number): string {
  return `${Math.round(value).toLocaleString('ru-RU')} ₽`
}
