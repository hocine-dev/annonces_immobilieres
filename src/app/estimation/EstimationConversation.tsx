'use client'

import Link from 'next/link'
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { ArrowUp, Building2, ClipboardList, ExternalLink, House, MapPin, RotateCcw, Ruler } from 'lucide-react'
import type { Draft, Reply } from '@/lib/estimation/dialogue'
import { sources } from '@/lib/estimation/knowledge'
import type { Commune, Estimate } from '@/lib/estimation/market'

const welcome = 'Bonjour, vous souhaitez estimer un prix de vente ou un loyer ? Vous pouvez me décrire votre logement directement, par exemple « Je voudrais louer mon T3 de 65 m² au Havre ».'
const initialDraft: Draft = { objective: 'vente', kind: null, area: null, rooms: null, communeCode: null, districtCity: null, options: [], condition: null, features: [] }
const initialSuggestions = ['Estimer un prix de vente', 'Estimer un loyer']
const euro = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 })
const euroPerMeter = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' })
const number = new Intl.NumberFormat('fr-FR')
const formatDate = new Intl.DateTimeFormat('fr-FR', { month: 'short', year: 'numeric', timeZone: 'UTC' })

type Message = Pick<Reply, 'text' | 'estimate' | 'rentEstimate' | 'source' | 'catalogue'> & { author: 'conseiller' | 'visitor' }

function SourceLink({ source = 'dvf' }: { source?: Reply['source'] }) {
  const { label, href } = sources[source]
  return (
    <a className="inline-flex items-center gap-1.5 font-semibold text-primary underline-offset-2 hover:underline" href={href} target="_blank" rel="noreferrer">
      {label}
      <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
    </a>
  )
}

function RentEstimateCard({ estimate }: { estimate: NonNullable<Reply['rentEstimate']> }) {
  return (
    <div className="mt-4 rounded-2xl border border-primary/15 bg-background px-4 py-4 sm:px-5">
      <p className="text-sm font-semibold text-muted-foreground">Loyer d’annonce indicatif, charges comprises</p>
      <p className="mt-2 font-display text-xl font-bold tracking-tight text-navy sm:text-2xl">
        {euro.format(estimate.amount)} <span className="text-sm font-medium">par mois</span>
      </p>
      <p className="mt-2 text-sm">Fourchette du modèle de {euro.format(estimate.low)} à {euro.format(estimate.high)} par mois · {euroPerMeter.format(estimate.perSquareMeter)}/m²</p>
      <p className="mt-3 border-t border-border pt-3 text-xs leading-relaxed text-muted-foreground">
        {estimate.category} · Non meublé · Carte des loyers {estimate.year}. {estimate.pooled && 'Repère établi sur un groupe de communes comparables. '}{estimate.fragile && 'Indice local à interpréter avec prudence. '}
        Les plafonds éventuellement applicables se vérifient séparément.
      </p>
      <p className="mt-1.5 text-xs"><SourceLink source="rent" /></p>
    </div>
  )
}

function EstimateCard({ estimate }: { estimate: Estimate }) {
  const first = formatDate.format(new Date(estimate.from))
  const last = formatDate.format(new Date(estimate.to))
  return (
    <div className="mt-4 rounded-2xl border border-primary/15 bg-background px-4 py-4 sm:px-5">
      <p className="text-sm font-semibold text-muted-foreground">Fourchette de vente indicative</p>
      <p className="mt-2 font-display text-xl font-bold tracking-tight text-navy sm:text-2xl">
        {euro.format(estimate.low)} <span className="font-normal">à</span> {euro.format(estimate.high)}
      </p>
      <p className="mt-2 text-sm">Repère médian <strong>{euro.format(estimate.median)}</strong> · {euro.format(estimate.pricePerSquareMeter)}/m²</p>
      <p className="mt-3 border-t border-border pt-3 text-xs leading-relaxed text-muted-foreground">
        {number.format(estimate.sold)} ventes {estimate.similarSurface ? 'dans la même tranche de surface' : 'dans la commune, toutes surfaces confondues'} · {first === last ? first : `${first} à ${last}`}
      </p>
      <p className="mt-1.5 text-xs"><SourceLink /></p>
    </div>
  )
}

async function requestReply(message: string, draft: Draft, option: string | undefined, showEstimateStatus: () => void) {
  const sentAt = performance.now()
  const response = await fetch('/api/estimation', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, draft, option }), signal: AbortSignal.timeout(15000),
  })
  if (!response.ok) throw new Error('La réponse est indisponible.')

  const result: Reply = await response.json()
  const hasEstimate = Boolean(result.estimate || result.rentEstimate)
  const minimumWait = hasEstimate ? 1600 : 800
  const remainingWait = minimumWait - (performance.now() - sentAt)
  if (remainingWait > 0) {
    if (hasEstimate) showEstimateStatus()
    await new Promise<void>(resolve => setTimeout(resolve, remainingWait))
  }
  return result
}

export function EstimationConversation() {
  const [messages, setMessages] = useState<Message[]>([{ text: welcome, author: 'conseiller' }])
  const [draft, setDraft] = useState(initialDraft)
  const [commune, setCommune] = useState<Commune | null>(null)
  const [choices, setChoices] = useState<Commune[]>([])
  const [suggestions, setSuggestions] = useState(initialSuggestions)
  const [input, setInput] = useState('')
  const [pendingStatus, setPendingStatus] = useState<'reply' | 'estimate' | null>(null)
  const [error, setError] = useState('')
  const transcript = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const requestInProgress = useRef(false)
  const pending = pendingStatus !== null

  useEffect(() => {
    const container = transcript.current
    if (container && (messages.length > 1 || pendingStatus)) container.scrollTop = container.scrollHeight
  }, [messages, pendingStatus])

  async function send(text: string, option?: string) {
    const message = text.trim()
    if (!message || requestInProgress.current) return
    requestInProgress.current = true
    setPendingStatus('reply')
    setError('')
    setInput('')
    setMessages(history => [...history, { author: 'visitor', text: message }])
    try {
      const result = await requestReply(message, draft, option, () => setPendingStatus('estimate'))
      const { text, estimate, rentEstimate, source, catalogue } = result
      setMessages(history => [...history, { text, author: 'conseiller', estimate, rentEstimate, source, catalogue }])
      setDraft(result.draft)
      setCommune(result.commune)
      setChoices(result.choices ?? [])
      setSuggestions(result.suggestions ?? [])
    } catch {
      setMessages(history => history.slice(0, -1))
      setError('Votre message n’a pas pu être envoyé. Vous pouvez réessayer.')
      setInput(message)
    } finally {
      setPendingStatus(null)
      requestInProgress.current = false
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void send(input)
  }

  function handleKey(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      void send(input)
    }
  }

  function restart() {
    setMessages([{ text: welcome, author: 'conseiller' }])
    setDraft(initialDraft)
    setCommune(null)
    setChoices([])
    setSuggestions(initialSuggestions)
    setInput('')
    setError('')
    field.current?.focus()
  }

  const facts = [
    { label: 'Type de bien', value: draft.kind === 'maison' ? 'Maison' : draft.kind ? 'Appartement' : 'À préciser', icon: House, filled: Boolean(draft.kind) },
    { label: 'Commune', value: commune ? commune.name : 'À préciser', icon: MapPin, filled: Boolean(commune) },
    { label: 'Surface habitable', value: draft.area ? `${number.format(draft.area)} m²` : 'À préciser', icon: Ruler, filled: Boolean(draft.area) },
  ]

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_18rem] lg:gap-6">
      <section aria-label="Conversation d’estimation" className="min-w-0 overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
        <div className="flex items-center justify-between gap-3 bg-navy px-4 py-4 text-navy-foreground sm:px-6 sm:py-5">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-gold text-navy">
              <Building2 className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold sm:text-base">Conseiller Horizon Immo</h2>
              <p className="text-xs text-white/75">Estimation automatisée de vente et de loyer</p>
            </div>
          </div>
          <button type="button" title="Nouvelle estimation" aria-label="Nouvelle estimation" disabled={pending || messages.length === 1} onClick={restart} className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-white/25 text-white hover:bg-white/10 disabled:opacity-40">
            <RotateCcw className="size-4" aria-hidden="true" />
          </button>
        </div>
        <div ref={transcript} role="log" aria-label="Messages" aria-live="polite" className="h-[clamp(17rem,45vh,29rem)] space-y-4 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6">
          {messages.map(({ text, author, estimate, rentEstimate, source, catalogue }, index) => (
            <div key={index} className={`flex ${author === 'visitor' ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[94%] whitespace-pre-wrap break-words rounded-2xl px-4 py-3 text-sm leading-relaxed sm:max-w-[88%] ${author === 'visitor' ? 'rounded-br-md bg-primary text-primary-foreground' : 'rounded-bl-md bg-muted text-foreground'}`}>
                <span className="sr-only">{author === 'visitor' ? 'Vous. ' : 'Conseiller. '}</span>{text}
                {estimate && <EstimateCard estimate={estimate} />}
                {rentEstimate && <RentEstimateCard estimate={rentEstimate} />}
                {source && <p className="mt-2 text-xs"><SourceLink source={source} /></p>}
                {catalogue && <Link href={catalogue} className="mt-2 inline-flex font-semibold text-primary underline underline-offset-2">Voir les annonces en location</Link>}
              </div>
            </div>
          ))}
          {pendingStatus && (
            <p className="flex w-fit items-center gap-2.5 rounded-2xl bg-muted px-4 py-2 text-sm text-muted-foreground">
              <span aria-hidden="true" className="flex shrink-0 gap-1">
                <span className="size-1.5 rounded-full bg-primary motion-safe:animate-pulse" />
                <span className="size-1.5 rounded-full bg-primary motion-safe:animate-pulse [animation-delay:150ms]" />
                <span className="size-1.5 rounded-full bg-primary motion-safe:animate-pulse [animation-delay:300ms]" />
              </span>
              {pendingStatus === 'estimate' ? 'Je prépare votre estimation…' : 'Le conseiller prépare sa réponse…'}
            </p>
          )}
        </div>
        <form onSubmit={submit} className="border-t border-border px-4 pb-4 pt-3 sm:px-6 sm:pb-5">
          {(suggestions.length > 0 || choices.length > 0) && (
            <div className="mb-3 flex flex-wrap gap-2">
              {choices.map(place => (
                <button key={place.code} type="button" disabled={pending} onClick={() => void send(place.name, place.code)} className="rounded-full border border-primary/20 px-3 py-1.5 text-left text-xs font-semibold text-primary hover:bg-secondary disabled:opacity-50">
                  {place.name} ({place.postalCodes[0] ?? place.department})
                </button>
              ))}
              {suggestions.map(text => (
                <button key={text} type="button" disabled={pending} onClick={() => void send(text)} className="rounded-full border border-primary/20 px-3 py-1.5 text-left text-xs font-semibold text-primary hover:bg-secondary disabled:opacity-50">
                  {text}
                </button>
              ))}
            </div>
          )}
          {error && <p role="alert" className="mb-3 text-sm text-destructive">{error}</p>}
          <div className="flex items-center gap-2 rounded-2xl border border-input bg-background p-2 pl-4 focus-within:ring-2 focus-within:ring-primary/35">
            <label htmlFor="estimation-message" className="sr-only">Votre message</label>
            <textarea ref={field} id="estimation-message" rows={2} maxLength={500} value={input} onChange={event => setInput(event.target.value)} onKeyDown={handleKey} placeholder="Décrivez votre bien ou posez votre question…" className="min-w-0 flex-1 resize-none bg-transparent pt-1.5 text-sm leading-relaxed placeholder:text-muted-foreground focus:outline-none" />
            <button type="submit" disabled={pending || !input.trim()} aria-label="Envoyer le message" className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground hover:bg-primary/85 disabled:opacity-45">
              <ArrowUp className="size-5" aria-hidden="true" />
            </button>
          </div>
        </form>
      </section>
      <aside className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
        <div className="rounded-3xl border border-border bg-card p-5 shadow-sm">
          <h2 className="flex items-center gap-2.5 text-base font-semibold">
            <ClipboardList className="size-5 text-primary" aria-hidden="true" /> Votre bien
          </h2>
          <dl className="mt-4 divide-y divide-border">
            {facts.map(({ label, value, icon: Icon, filled }) => (
              <div key={label} className="flex items-center gap-3 py-2.5">
                <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <div className="min-w-0">
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className={`mt-0.5 text-sm ${filled ? 'font-semibold' : 'text-muted-foreground'}`}>{value}</dd>
                </div>
              </div>
            ))}
          </dl>
        </div>
        <div className="rounded-3xl border border-border bg-secondary/60 p-5">
          <h2 className="text-sm font-semibold">Les données du marché</h2>
          <p className="my-2 text-sm leading-relaxed text-muted-foreground">Les fourchettes s’appuient sur les ventes enregistrées ou sur les loyers d’annonce, selon votre projet.</p>
          <p className="text-xs"><SourceLink source={draft.objective === 'location' ? 'rent' : 'dvf'} /></p>
        </div>
      </aside>
    </div>
  )
}
