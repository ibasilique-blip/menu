// Storage is always a full batch. The field edits the actual quantity
// for the planned cooking session, independent of the selected person.
export function amountText(value: number): string {
  return String(Number(value.toFixed(3))).replace('.', ',')
}

export function parseQuantity(raw: string, factor: number): number | null {
  const value = raw.trim().replace(',', '.')
  if (!/^(?:\d+\.?\d{0,3}|\.\d{1,3})$/.test(value)) return null
  const full = Number(value) / factor
  return full > 0 && full <= 1_000_000 ? Number(full.toFixed(3)) : null
}
