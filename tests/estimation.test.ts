import { describe, expect, it } from 'vitest'
import { POST } from '@/app/api/estimation/route'
import { emptyDraft, respond } from '@/lib/estimation/dialogue'

function ask(message: string, draft = emptyDraft) {
  return respond({ message, draft })
}

describe('conseiller immobilier', () => {
  it.each([
    'Je vends un T3 de 65 m² au Havre',
    'À combien revendre mon appart de 65m2 à 76600 ?',
    'Mon appartement au Havre mesure soixante-cinq mètres carrés',
  ])('interprète des formulations équivalentes. %s', (message) => {
    const reply = ask(message)
    expect(reply.draft).toMatchObject({ kind: 'appartement', area: 65, communeCode: '76351' })
    const estimate = reply.estimate!
    expect(estimate.sold).toBeGreaterThanOrEqual(8)
    expect(estimate.low).toBeLessThan(estimate.median)
    expect(estimate.high).toBeGreaterThan(estimate.median)
    expect(estimate.from <= estimate.to).toBe(true)
  })

  it('conserve le contexte sur plusieurs tours et prend en compte une correction', () => {
    const kind = ask('Un pavillon avec jardin').draft
    const location = ask('Nantes', kind).draft
    const initial = ask('cent vingt', location)
    const updated = ask('Finalement la surface est de 105,5 m²', initial.draft)
    expect(initial.estimate).toMatchObject({ area: 120, kind: 'maison' })
    expect(updated.estimate).toMatchObject({ area: 105.5, kind: 'maison' })
    expect(updated.draft.features).toContain('extérieur')
    expect(updated.text).toContain('pas l’objet d’un ajustement chiffré')
  })

  it('demande le secteur précis pour Paris et accepte une réponse courte', () => {
    const incomplete = ask('J’ai un studio de 24 m² à Paris')
    expect(incomplete.estimate).toBeUndefined()
    expect(incomplete.text).toContain('Quel arrondissement')
    const complete = ask('dans le 15e', incomplete.draft)
    expect(complete.estimate?.commune.code).toBe('75115')
  })

  it('garde une description hors domaine ou sans données hors du calcul', () => {
    const previous = ask('Maison à 76600').draft
    expect(ask('Raconte-moi une blague sur Marseille', previous)).toMatchObject({ draft: previous, text: expect.stringContaining('dépasse mon domaine') })
    expect(ask('Quel loyer pour cette maison ?', previous).estimate).toBeUndefined()
    expect(ask('Maison de 90 m² à Strasbourg')).toMatchObject({ source: 'dvf', text: expect.stringContaining('pas assez de ventes') })
    const unknown = ask('Finalement 60 m² à Londres', previous)
    expect(unknown.draft.communeCode).toBeNull()
    expect(unknown.estimate).toBeUndefined()
  })

  it('explique la méthode sous plusieurs formulations', () => {
    const first = ask('Comment calculez-vous le prix ?')
    expect(first.source).toBe('dvf')
    expect(ask('Sur quoi vous basez-vous ?').text).toBe(first.text)
    expect(ask('D’où viennent ces prix ?').text).toBe(first.text)
  })

  it.each([
    'À combien puis-je louer mon T3 de 65 m² au Havre ?',
    'Quel loyer pour un appartement de trois pièces de 65m2 à 76600 ?',
    'Combien demander par mois pour mon T3 de 65 m² au Havre ?',
    'À combien fixer mon loyer pour un T3 de 65 m² au Havre ?',
  ])('donne un repère de loyer pour différentes formulations. %s', (message) => {
    const reply = ask(message)
    expect(reply.draft).toMatchObject({ objective: 'location', rooms: 3, communeCode: '76351' })
    expect(reply.rentEstimate).toMatchObject({ category: 'Appartement de 3 pièces ou plus', year: 2025, amount: 760 })
    expect(reply.rentEstimate!.low).toBeLessThan(reply.rentEstimate!.amount)
    expect(reply.rentEstimate!.high).toBeGreaterThan(reply.rentEstimate!.amount)
    expect(reply.estimate).toBeUndefined()
  })

  it('passe de la vente à la location et inversement avec le même bien', () => {
    const sale = ask('Je vends un T3 de 65 m² au Havre')
    const rent = ask('Et si je loue le bien ?', sale.draft)
    expect(rent.rentEstimate?.amount).toBe(760)
    expect(ask('Comment calculez-vous le loyer ?', rent.draft).source).toBe('rent')
    expect(ask('Et pour une vente ?', rent.draft).estimate?.median).toBe(sale.estimate?.median)
  })

  it('conserve le nom complet des communes comportant « sur »', () => {
    const reply = ask('À combien puis-je louer mon appartement de 65 m² à Boulogne-sur-Mer ?')
    expect(reply.commune?.name).toBe('Boulogne-sur-Mer')
    expect(reply.rentEstimate?.amount).toBeGreaterThan(0)
  })

  it('conserve le projet de location sur plusieurs réponses', () => {
    const mode = ask('Je voudrais connaître le loyer').draft
    const type = ask('Une maison', mode).draft
    const location = ask('à Nantes', type).draft
    const answer = ask('110 m²', location)
    expect(answer.rentEstimate).toMatchObject({ category: 'Maison' })
    expect(answer.rentEstimate!.amount).toBeGreaterThan(0)
  })

  it('traite les questions de bail et oriente vers les annonces', () => {
    expect(ask('Quelle est la caution pour un meublé ?')).toMatchObject({ source: 'lease', text: expect.stringContaining('deux mois') })
    expect(ask('Quel est le loyer de référence majoré à Paris ?').source).toBe('regulation')
    expect(ask('Quel préavis si je quitte mon logement ?').source).toBe('notice')
    expect(ask('Je cherche une location à Nantes').catalogue).toBe('/annonces?type=LOCATION&ville=Nantes')
  })

  it('valide les requêtes de la route HTTP', async () => {
    const request = (body: unknown) => new Request('http://localhost/api/estimation', { method: 'POST', body: JSON.stringify(body) })
    expect((await POST(request({ message: 'Bonjour' }))).status).toBe(400)
    const response = await POST(request({ message: 'Je vends un studio de 24 m² au Havre', draft: emptyDraft }))
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ estimate: { area: 24, kind: 'appartement' } })
  })
})
