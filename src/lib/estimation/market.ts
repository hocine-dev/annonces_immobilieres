import data from './market-data.json'

export const saleTypes = ['appartement', 'maison'] as const
export type SaleType = typeof saleTypes[number]
export type Commune = { code: string; name: string; department: string; postalCodes: string[] }
type ComparableSales = [count: number, lower: number, median: number, upper: number, from: string, to: string]
type MarketRow = [string, string, string, string[], number, Record<string, (ComparableSales | null)[]>]
type MarketData = { period: [string, string]; communes: MarketRow[] }
export type Estimate = {
  commune: Commune
  kind: SaleType
  area: number
  low: number
  median: number
  high: number
  pricePerSquareMeter: number
  sold: number
  from: string
  to: string
  similarSurface: boolean
}

const market = data as MarketData
export const minimumArea = 10
export const maximumArea = 650
export const districtCities = ['Paris', 'Lyon', 'Marseille'] as const

const rowsByCode = new Map(market.communes.map(row => [row[0], row]))
const names = new Map<string, MarketRow[]>()
const postcodes = new Map<string, MarketRow[]>()

export function normalise(value: string) {
  return value.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/œ/g, 'oe')
}

function nameKey(value: string) {
  return normalise(value)
    .replace(/\bste\b/g, 'sainte')
    .replace(/\bst\b/g, 'saint')
    .replace(/\b(\d+)(?:er|eme|e)\b/g, '$1')
    .replace(/\barrondissement\b/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function register(index: Map<string, MarketRow[]>, key: string, row: MarketRow) {
  const matching = index.get(key)
  if (matching) {
    if (!matching.includes(row)) matching.push(row)
  } else {
    index.set(key, [row])
  }
}

for (const row of market.communes) {
  const key = nameKey(row[1])
  register(names, key, row)
  if (key.startsWith('le ')) register(names, key.slice(3), row)
  if (key.startsWith('la ')) register(names, key.slice(3), row)
  if (key.startsWith('les ')) register(names, key.slice(4), row)
  if (key.startsWith('l ')) register(names, key.slice(2), row)
  for (const postcode of row[3]) register(postcodes, postcode, row)
}

function asCommune([code, name, department, postalCodes]: MarketRow): Commune {
  return { code, name, department, postalCodes }
}

export function getCommune(code: string | null) {
  const row = code ? rowsByCode.get(code) : undefined
  return row ? asCommune(row) : null
}

export function findCommunes(message: string, expectLocation: boolean) {
  const key = nameKey(message)
  const postcode = message.match(/\b\d{5}\b/)?.[0]
  const words = key.split(' ')
  let byName = key === 'louer' && !/\bLouer\b/.test(message) ? undefined : names.get(key)
  const includesDistrict = /\b(?:paris|lyon|marseille) \d{1,2}\b/.test(key)
  if (!byName && (expectLocation || includesDistrict || /\b(?:a|au|aux|sur|commune|ville|secteur)\b/.test(key))) {
    function findAt(start: number, size: number) {
      const slice = words.slice(start, start + size)
      if (slice.length !== size || (size === 1 && slice[0].length < 3)) return undefined
      const group = slice.join(' ')
      // « À louer » peut désigner l’action de louer ou la commune des Landes.
      if (group === 'louer' && !/\bLouer\b/.test(message)) return undefined
      return names.get(group)
    }

    const markedStarts: number[] = []
    for (let index = words.length - 2; index >= 0; index--) {
      const marker = words[index]
      if (!['a', 'au', 'aux', 'sur', 'commune', 'ville', 'secteur'].includes(marker)) continue
      markedStarts.push(index + (words[index + 1] === 'de' ? 2 : 1))
    }
    for (let size = Math.min(words.length, 7); size > 0 && !byName; size--) {
      for (const start of markedStarts) {
        byName = findAt(start, size)
        if (byName) break
      }
      for (let start = 0; start + size <= words.length && !byName; start++) {
        byName = findAt(start, size)
      }
    }
  }

  const byPostcode = postcode ? postcodes.get(postcode) : undefined
  let matches = byName ?? byPostcode ?? []
  if (byName && byPostcode && postcode) {
    const intersection = byName.filter(row => row[3].includes(postcode))
    const municipalDistrict = byPostcode.find(row => nameKey(row[1]).startsWith(`${nameKey(byName[0][1])} `))
    if (municipalDistrict) matches = [municipalDistrict]
    else if (intersection.length) matches = intersection
    else return []
  } else if (byPostcode && byPostcode.length > 1) {
    const districts = byPostcode.filter(row => /\barrondissement\b/i.test(row[1]))
    if (districts.length) matches = districts
  }
  if (!postcode && matches.length === 1 && (districtCities as readonly string[]).includes(matches[0][1])) {
    return []
  }

  return [...matches].sort((a, b) => b[4] - a[4]).slice(0, 6).map(asCommune)
}

const areas = {
  appartement: [30, 45, 60, 80, 110],
  maison: [70, 95, 120, 160, 220],
}

export function estimateSale(commune: Commune, kind: SaleType, area: number): Estimate | null {
  const markets = rowsByCode.get(commune.code)?.[5]
  const stats = markets?.[kind === 'maison' ? 'M' : 'A']
  if (!stats?.[0]) return null

  const band = areas[kind].filter(limit => area >= limit).length
  const comparable = stats[band + 1]
  const [sold, lower, median, upper, from, to] = comparable ?? stats[0]
  const price = (perMeter: number) => Math.round(perMeter * area / 1000) * 1000
  return {
    commune, kind, area, low: price(lower), median: price(median), high: price(upper),
    pricePerSquareMeter: median, sold, from, to, similarSurface: Boolean(comparable),
  }
}
