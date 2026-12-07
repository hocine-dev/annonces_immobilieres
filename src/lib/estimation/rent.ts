import rentData from './rent-data.json'
import type { Commune, SaleType } from './market'

const indicators: Record<string, (number[] | null)[]> = rentData.communes

export type RentEstimate = {
  amount: number
  low: number
  high: number
  perSquareMeter: number
  year: number
  category: string
  pooled: boolean
  fragile: boolean
}

export function estimateRent(commune: Commune, kind: SaleType, area: number, rooms: number | null): RentEstimate | null {
  const data = indicators[commune.code]
  if (!data) return null

  const group = kind === 'maison' ? 3 : rooms === null ? 0 : rooms <= 2 ? 1 : 2
  const selected = data[group] ?? (kind === 'appartement' ? data[0] : null)
  if (!selected || selected.length !== 4) return null

  const [center, lower, upper, quality] = selected
  const category = data[group] && group === 1 ? 'Appartement de 1 à 2 pièces'
    : data[group] && group === 2 ? 'Appartement de 3 pièces ou plus'
    : kind === 'maison' ? 'Maison' : 'Appartement, tous nombres de pièces'
  const monthly = (perSquareMeter: number) => Math.round(perSquareMeter * area / 5) * 5
  return {
    amount: monthly(center), low: monthly(lower), high: monthly(upper), perSquareMeter: center,
    year: rentData.year, category, pooled: Boolean(quality & 1), fragile: Boolean(quality & 2),
  }
}
