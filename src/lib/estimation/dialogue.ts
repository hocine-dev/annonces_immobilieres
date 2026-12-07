import { z } from 'zod'
import { knowledge, rentalKnowledge, rentalMethod, type KnowledgeSource } from './knowledge'
import { districtCities, estimateSale, findCommunes, getCommune, maximumArea, minimumArea, normalise, saleTypes, type Commune, type Estimate, type SaleType } from './market'
import { estimateRent, type RentEstimate } from './rent'

export const draftSchema = z.object({
  objective: z.enum(['vente', 'location']).default('vente'),
  kind: z.enum(saleTypes).nullable(),
  area: z.number().min(minimumArea).max(maximumArea).nullable(),
  rooms: z.number().int().min(1).max(30).nullable().default(null),
  communeCode: z.string().regex(/^[0-9A-Z]{5}$/).nullable(),
  districtCity: z.enum(districtCities).nullable(),
  options: z.array(z.string().regex(/^[0-9A-Z]{5}$/)).max(6),
  condition: z.enum(['rénové', 'bon état', 'à rafraîchir', 'à rénover']).nullable(),
  features: z.array(z.enum(['extérieur', 'garage ou stationnement', 'ascenseur', 'sans ascenseur', 'étage', 'DPE'])).max(6),
})

export type Draft = z.infer<typeof draftSchema>
export const emptyDraft: Draft = { objective: 'vente', kind: null, area: null, rooms: null, communeCode: null, districtCity: null, options: [], condition: null, features: [] }
export const requestSchema = z.object({ message: z.string().trim().min(1).max(500), draft: draftSchema, option: z.string().regex(/^[0-9A-Z]{5}$/).optional() })
export type Reply = {
  text: string
  draft: Draft
  commune: Commune | null
  choices?: Commune[]
  suggestions?: string[]
  estimate?: Estimate
  rentEstimate?: RentEstimate
  source?: KnowledgeSource
  catalogue?: string
}

const apartment = /\b(?:appart(?:ement)?s?|studio|duplex|triplex|loft|[tf]\s*[1-7])\b/
const house = /\b(?:maisons?|villa|pavillon|longere|chalet|propriete individuelle)\b/
const question = /\?|^(?:comment|pourquoi|quel(?:le)?s?|est.ce|d'ou|ou (?:puis|se)|que|qui|quand|c'est quoi|lequel|combien|peux.tu|pouvez.vous|parle.moi|explique.moi)\b/
const generalSale = /\b(?:immobilier|estimation|estimer|vaut|vendrais|vendre|vente|revente|prix|valeur|marche|bien|surface|metres? carres?)\b/
const explicitOutside = /\b(?:recette|pates|meteo|football|fiction|blague|programmer|code (?:moi|javascript|en python)|politique|diagnostic medical|capitale? du|bitcoin|cryptomonnaie|marche boursier|(?:prix|valeur) d'une voiture|(?:estimer|vendre) ma voiture)\b/
const rental = /\b(?:loyers?|louer|loue(?:r|s|e|es)?|locations?|locati(?:f|ve|fs|ves)|bail|baux|locataire)\b/
const sale = /\b(?:vente|revendre|vendre|vendrais|revente|je vends)\b/
const listings = /\b(?:voir les annonces|voir les locations|(?:je )?cherche (?:une location|un logement a louer)|(?:avez|proposez)[- ]vous (?:des locations|des biens a louer))\b/
const shortStay = /\b(?:airbnb|saisonnier|saisonniere|courte duree|par nuit|a la nuitee|meuble de tourisme)\b/
const unsupported = /\b(?:terrain (?:constructible|a batir)|local commercial|bureau professionnel|immeuble entier|commerce|parking seul)\b/
const reset = /^(?:recommencer|nouvelle estimation|on repart de zero|reinitialiser)[.! ]*$/
const formatter = new Intl.NumberFormat('fr-FR')
const ordinal = ['premi[eè]re?', 'deuxi[eè]me|seconde?', 'troisi[eè]me', 'quatri[eè]me', 'cinqui[eè]me', 'sixi[eè]me']

const numberWords: Record<string, number> = {
  zero: 0, un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9,
  dix: 10, onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16,
  vingt: 20, vingts: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60,
}

function spokenNumber(text: string) {
  const tokens = text.trim().split(/[\s-]+/)
  let value = 0
  let hundreds = 0
  let found = false
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index]
    if (token === 'et') continue
    if (token === 'cent' || token === 'cents') {
      hundreds += Math.max(value, 1) * 100
      value = 0
    } else if (token === 'quatre' && ['vingt', 'vingts'].includes(tokens[index + 1])) {
      value += 80
      index++
    } else if (Object.hasOwn(numberWords, token)) {
      value += numberWords[token]
    } else {
      return null
    }
    found = true
  }
  return found ? hundreds + value : null
}

function readArea(text: string, expectingArea: boolean) {
  const unit = /(?:m\s*(?:²|\^?2)|m\s*carres?|metres?\s+carres?|mc\b)/
  const numbers = [...text.matchAll(/\b(\d{1,5}(?:[.,]\d{1,2})?)\s*(?=m\s*(?:²|\^?2|carres?)|metres?\s+carres?|mc\b)/g)]
  const contextual = text.match(/\b(?:surface (?:de |est de )?|mesure |(?:elle |il |ca )?fait |de )\s*(\d{1,4}(?:[.,]\d{1,2})?)(?=\s*(?:$|[,.!?]|(?:a|au|en|sur)\s))/)
  // Un jardin exprimé en m² ne doit pas remplacer la surface habitable.
  const byUnit = numbers.find(match => !/\b(?:terrain|jardin|terrasse|garage|balcon)\b(?:\s+(?:de|d'environ|fait))?\s*$/.test(text.slice(Math.max(0, match.index - 35), match.index)))
  const numeric = byUnit?.[1] ?? contextual?.[1] ?? (expectingArea ? text.match(/^\s*(\d{1,4}(?:[.,]\d{1,2})?)\s*[.!]?$/)?.[1] : undefined)
  if (numeric) return Number(numeric.replace(',', '.'))

  const unitMatch = unit.exec(text)
  if (!unitMatch && !expectingArea) return null
  const before = (unitMatch ? text.slice(0, unitMatch.index) : text).trim().replace(/[.!?]+$/, '')
  const tokens = before.split(/[\s-]+/)
  const numericWords = []
  for (const token of tokens.reverse()) {
    if (!Object.hasOwn(numberWords, token) && !['et', 'cent', 'cents'].includes(token)) break
    numericWords.unshift(token)
  }
  return spokenNumber(numericWords.join(' '))
}

function complement(text: string) {
  const condition = /\b(?:a renover|gros travaux|a refaire|mauvais etat)\b/.test(text) ? 'à rénover'
    : /\b(?:a rafraichir|petits travaux|rafraichissement)\b/.test(text) ? 'à rafraîchir'
    : /\b(?:renove|refait|entierement refait|comme neuf)\b/.test(text) ? 'rénové'
    : /\b(?:bon etat|bien entretenu|sans travaux|correct)\b/.test(text) ? 'bon état'
    : null
  const features: Draft['features'] = []
  if (/\b(?:avec|j'ai|il y a|dispose d(?:e|u))\s+(?:(?:un|une|du|le|la)\s+)?(?:jardin|balcon|terrasse)\b/.test(text)) features.push('extérieur')
  if (/\b(?:avec|j'ai|il y a|dispose d(?:e|u))\s+(?:(?:un|une|du|le|la)\s+)?(?:garage|parking|stationnement)\b/.test(text)) features.push('garage ou stationnement')
  if (/\b(?:sans|pas d')\s*ascenseur\b/.test(text)) features.push('sans ascenseur')
  else if (/\b(?:avec|j'ai|il y a)\s+(?:un\s+)?ascenseur\b/.test(text)) features.push('ascenseur')
  if (/\b(?:rez.de.chaussee|dernier etage|(?:au|en) [\w-]+ etage)\b/.test(text)) features.push('étage')
  if (/\b(?:dpe|classe (?:energie|energetique))\s+(?:est |en )?[a-g]\b/.test(text)) features.push('DPE')
  return { condition, features } as const
}

function readRooms(text: string) {
  if (/\bstudio\b/.test(text)) return 1
  const tagged = text.match(/\b[tf]\s*([1-9])\b/)?.[1]
  const count = text.match(/\b(\d{1,2}|une?|deux|trois|quatre|cinq|six|sept|huit|neuf|dix)[ -]+pieces?\b/)?.[1]
  if (tagged) return Number(tagged)
  if (!count) return null
  const value = Number(count) || numberWords[count]
  return value >= 1 && value <= 30 ? value : null
}

function nextQuestion(draft: Draft) {
  if (!draft.kind) return { text: draft.objective === 'location' ? 'Vous souhaitez estimer le loyer d’un appartement ou d’une maison ?' : 'Vous souhaitez estimer un appartement ou une maison ?', suggestions: ['Appartement', 'Maison'] }
  if (draft.districtCity) return { text: `Quel arrondissement de ${draft.districtCity} ? Vous pouvez aussi m’indiquer son code postal.` }
  if (!draft.communeCode) return { text: 'Dans quelle commune se trouve le bien ? Le nom de la ville ou le code postal me suffit.' }
  if (!draft.area) return { text: 'Quelle est la surface habitable du logement, en mètres carrés ?' }
  return { text: 'Dites-moi si vous souhaitez corriger une information ou savoir comment j’ai calculé le montant.' }
}

function where(name: string) {
  if (name.startsWith('Le ')) return `au ${name.slice(3)}`
  if (name.startsWith('Les ')) return `aux ${name.slice(4)}`
  return `à ${name}`
}

function presentation(draft: Draft) {
  const commune = getCommune(draft.communeCode)
  const kind = draft.kind === 'maison' ? 'une maison' : draft.kind ? 'un appartement' : 'le bien'
  const area = draft.area ? ` de ${formatter.format(draft.area)} m²` : ''
  const location = commune ? ` ${where(commune.name)}` : ''
  return draft.kind || area || location ? `Je note ${kind}${area}${location}. ` : ''
}

export function respond({ message, draft: previous, option }: z.infer<typeof requestSchema>): Reply {
  const text = normalise(message).replace(/[’‘]/g, "'").trim()
  const reply = (answer: string, extra?: Partial<Reply>): Reply => ({
    text: answer, draft: previous, commune: getCommune(previous.communeCode), ...extra,
  })
  if (reset.test(text)) return reply(nextQuestion(emptyDraft).text, { draft: emptyDraft, commune: null, suggestions: ['Appartement', 'Maison'] })
  if (explicitOutside.test(text)) {
    return reply(`Cette question dépasse mon domaine. Je peux vous renseigner sur la vente ou la location d’un logement. ${nextQuestion(previous).text}`)
  }
  if (shortStay.test(text)) {
    return reply('Pour estimer une location à la nuit, il faudrait des données sur les tarifs et le taux d’occupation saisonnier. Je peux vous donner un repère de loyer mensuel pour une location à l’année.', { suggestions: ['Estimer un loyer mensuel'] })
  }
  if (unsupported.test(text)) {
    return reply('Mon estimation couvre les maisons et les appartements. Pour ce type de bien, il faudrait des références de ventes spécifiques.')
  }

  const isQuestion = question.test(text)
  const discussesRent = rental.test(text) || /\b(?:combien\b.*\bpar mois|combien\b.*\ben meuble)\b/.test(text)
  const rentalTopic = rentalKnowledge.find(entry => entry.matches.test(text))
  if (rentalTopic) return reply(rentalTopic.answer, { source: rentalTopic.source })
  if (listings.test(text) && discussesRent) {
    const [place, ...others] = findCommunes(message, false)
    const filters = new URLSearchParams({ type: 'LOCATION' })
    if (place && !others.length) filters.set('ville', place.name)
    return reply(place && !others.length ? `Voici les annonces en location ${where(place.name)} sur Horizon Immo.` : 'Vous pouvez consulter les annonces en location et affiner les résultats par ville ou budget.', { catalogue: `/annonces?${filters}` })
  }
  const objective: Draft['objective'] = sale.test(text) ? 'vente' : discussesRent ? 'location' : previous.objective
  const intentDraft = { ...previous, objective }
  const topic = isQuestion ? knowledge.find(entry => entry.matches.test(text)) : undefined
  const ordinalIndex = ordinal.findIndex(form => new RegExp(`^(?:(?:la|le) )?(?:${form})[.! ]*$`).test(text))
  const choice = option && previous.options.includes(option) ? option : previous.options[ordinalIndex]
  const matchingOption = choice ? getCommune(choice) : null
  const isPropertyDescription = /\b(?:mon|ma|c'est|je (?:souhaite|veux|vends|possede|decris)|j'ai)\b/.test(text)
  const typeKind: SaleType | null = house.test(text) === apartment.test(text) ? null : house.test(text) ? 'maison' : 'appartement'
  const hasDistrictNumber = previous.districtCity && !/\b\d{5}\b/.test(text) && /\b\d{1,2}(?:er|e|eme)\b|^\d{1,2}$/.test(text)
  const locality = hasDistrictNumber
    ? `${previous.districtCity} ${text.match(/\b\d{1,2}(?:er|e|eme)\b|^\d{1,2}$/)?.[0]}`
    : message
  const area = hasDistrictNumber ? null : readArea(text, Boolean(previous.kind && previous.communeCode && !previous.area))
  const looksLikePlace = !isQuestion || isPropertyDescription || typeKind || area !== null || discussesRent
  const communes = matchingOption ? [matchingOption] : looksLikePlace ? findCommunes(locality, !previous.communeCode && Boolean(previous.kind || typeKind)) : []
  if (topic && !(typeKind && (communes.length || area !== null)) && !matchingOption) {
    const rentMethod = objective === 'location' && ['methode', 'prix', 'fiabilite', 'couverture'].some(intent => intent === topic.intent)
    return reply(`${rentMethod ? rentalMethod : topic.answer} ${nextQuestion(intentDraft).text}`, { draft: intentDraft, source: rentMethod ? 'rent' : topic.intent === 'travaux' ? 'notaires' : 'dvf' })
  }
  const districtCity = !communes.length && looksLikePlace
    ? districtCities.find(city => new RegExp(`\\b${city.toLowerCase()}\\b`).test(text))
    : undefined
  const unknownLocation = !communes.length && !districtCity && /(?:^|\s)(?:à|au|aux|sur)\s+\p{Lu}[\p{L}-]+/u.test(message)
  const detail = !isQuestion || isPropertyDescription ? complement(text) : { condition: null, features: [] }
  const correctedFeatures = previous.features.filter(feature =>
    !(feature === 'ascenseur' && detail.features.includes('sans ascenseur')) &&
    !(feature === 'sans ascenseur' && detail.features.includes('ascenseur')),
  )
  const draft: Draft = {
    ...intentDraft,
    kind: typeKind ?? previous.kind,
    area: area !== null && area >= minimumArea && area <= maximumArea ? area : previous.area,
    rooms: readRooms(text) ?? (typeKind && typeKind !== previous.kind ? null : previous.rooms),
    communeCode: communes.length === 1 ? communes[0].code : communes.length || districtCity || unknownLocation ? null : previous.communeCode,
    districtCity: communes.length || unknownLocation ? null : districtCity ?? previous.districtCity,
    options: communes.length > 1 ? communes.map(place => place.code) : communes.length ? [] : previous.options,
    condition: detail.condition ?? previous.condition,
    features: [...new Set([...correctedFeatures, ...detail.features])],
  }
  const commune = getCommune(draft.communeCode)
  const extra = { draft, commune }
  if (area !== null && (area < minimumArea || area > maximumArea)) {
    return reply('Pouvez-vous vérifier la surface habitable ? Cette estimation accepte les surfaces de 10 à 650 m².', extra)
  }
  if (communes.length > 1) {
    return reply('J’ai trouvé plusieurs communes possibles. Laquelle correspond à votre bien ?', { ...extra, choices: communes })
  }
  if (districtCity) return reply(`Quel arrondissement de ${districtCity} ? Vous pouvez aussi m’indiquer son code postal.`, extra)
  if (unknownLocation) return reply('Je n’ai pas identifié cette commune dans le référentiel français. Quel est son code postal ?', extra)
  const understood = Boolean(typeKind || area !== null || communes.length || detail.condition || detail.features.length || draft.rooms !== previous.rooms)
  const requestsPrice = discussesRent || /\b(?:estim(?:er|e|ation)|evaluer|valeur|vaut|prix|combien|revend|vendrais|vendre|vente|revente|refaire le calcul)\b/.test(text)
  if (commune && draft.kind && draft.area && (understood || requestsPrice)) {
    if (objective === 'location') {
      const rentEstimate = estimateRent(commune, draft.kind, draft.area, draft.rooms)
      if (!rentEstimate) return reply(`Les données que j’utilise ne donnent pas de repère de loyer pour ce type de bien ${where(commune.name)}. L’observatoire local des loyers peut avoir des données sur ce secteur.`, { ...extra, source: 'rent' })
      const furnished = /\bmeuble(?:e|es|s)?\b/.test(text) ? ' Le repère porte sur la location vide. Le mobilier peut changer le loyer, et je n’applique pas de majoration forfaitaire.' : ''
      return reply(`Voici le repère mensuel ${where(commune.name)} pour ${draft.kind === 'maison' ? 'une maison' : 'un appartement'} de ${formatter.format(draft.area)} m².${furnished}`, { ...extra, rentEstimate, suggestions: ['Comment calculez-vous le loyer ?', 'Et pour une vente ?'] })
    }
    const estimate = estimateSale(commune, draft.kind, draft.area)
    if (!estimate) {
      return reply(`Je n’ai pas assez de ventes ${draft.kind === 'maison' ? 'de maisons' : 'd’appartements'} ${where(commune.name)} dans les données disponibles pour donner une fourchette. Souhaitez-vous vérifier la commune ou le type du bien ?`, { ...extra, source: 'dvf' })
    }
    const condition = draft.condition || draft.features.length
      ? ` J’ai noté ${[draft.condition && `l’état « ${draft.condition} »`, ...draft.features].filter(Boolean).join(', ')}. Ces éléments peuvent faire varier le prix et ne font pas l’objet d’un ajustement chiffré ici.`
      : ' Vous pouvez aussi me préciser l’état du logement ou ses prestations pour discuter de ce qui peut influencer le prix.'
    const headline = `${formatter.format(estimate.sold)} ventes ${where(commune.name)} me donnent un repère pour ${draft.kind === 'maison' ? 'votre maison' : 'votre appartement'} de ${formatter.format(draft.area)} m².`
    return reply(`${headline}${condition}`, { ...extra, estimate, suggestions: ['Comment calculez-vous le prix ?', 'Et si je loue le bien ?'] })
  }
  if (topic) return reply(`${topic.answer} ${nextQuestion(draft).text}`, { ...extra, source: 'dvf' })
  if (understood || discussesRent || generalSale.test(text) || /^(?:oui|ok|bonjour|salut|bonsoir|merci|bien sur|d'accord)[\s!,.]*$/.test(text)) {
    const next = nextQuestion(draft)
    return reply(`${understood ? presentation(draft) : ''}${next.text}`, { ...extra, suggestions: next.suggestions })
  }
  if (!previous.communeCode && /^[\p{L}\p{M}\d][\p{L}\p{M}\d.'’\- ]{1,45}$/u.test(message) && (previous.kind || /^\d{5}$/.test(message)) && !isQuestion) {
    return reply('Je n’ai pas identifié la commune. Pouvez-vous préciser son nom ou donner son code postal ? Pour Paris, Lyon ou Marseille, indiquez aussi l’arrondissement si possible.')
  }
  return reply(`Cette question dépasse mon domaine. Je peux vous accompagner sur la vente et la location de logements. ${nextQuestion(previous).text}`)
}
