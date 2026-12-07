'use client'

import { useActionState, type FormEvent } from 'react'
import { CircleCheck, Send } from 'lucide-react'

const fieldClass = 'mt-2 block w-full rounded-xl border border-input bg-background px-3.5 py-3 text-sm text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/20'

type Submission = 'idle' | 'invalid' | 'sent'

async function simulateSend(_previous: Submission, data: FormData): Promise<Submission> {
  const fields = ['firstName', 'lastName', 'email', 'message']
  const missingField = fields.some(field => {
    const value = data.get(field)
    return typeof value !== 'string' || !value.trim()
  })
  if (missingField) return 'invalid'

  await new Promise<void>(resolve => setTimeout(resolve, 600))
  return 'sent'
}

function checkWhitespace(event: FormEvent<HTMLInputElement | HTMLTextAreaElement>) {
  const field = event.currentTarget
  field.setCustomValidity(field.value && !field.value.trim() ? 'Renseignez ce champ avec du texte.' : '')
}

export function ContactForm() {
  const [submission, send, pending] = useActionState(simulateSend, 'idle')

  return (
    <form action={send} aria-label="Formulaire de contact" className="p-6 sm:p-9 lg:p-10">
      <fieldset disabled={pending} className="space-y-5">
        <div className="grid gap-5 sm:grid-cols-2">
          <label htmlFor="contact-first-name" className="block text-sm font-semibold">
            Prénom
            <input id="contact-first-name" name="firstName" type="text" autoComplete="given-name" required onInput={checkWhitespace} className={fieldClass} />
          </label>
          <label htmlFor="contact-last-name" className="block text-sm font-semibold">
            Nom
            <input id="contact-last-name" name="lastName" type="text" autoComplete="family-name" required onInput={checkWhitespace} className={fieldClass} />
          </label>
        </div>
        <label htmlFor="contact-email" className="block text-sm font-semibold">
          Adresse e-mail
          <input id="contact-email" name="email" type="email" autoComplete="email" required className={fieldClass} />
        </label>
        <label htmlFor="contact-message" className="block text-sm font-semibold">
          Message
          <textarea id="contact-message" name="message" rows={5} required onInput={checkWhitespace} className={`${fieldClass} min-h-32 resize-y`} />
        </label>
        <button type="submit" disabled={pending} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-wait disabled:opacity-60 sm:w-auto">
          <Send className="size-4" aria-hidden="true" />
          {pending ? 'Envoi en cours…' : 'Envoyer le message'}
        </button>
      </fieldset>
      <div role="status" aria-live="polite" aria-atomic="true">
        {!pending && submission === 'sent' && (
          <div className="mt-5 flex items-start gap-3 rounded-xl border border-primary/20 bg-secondary/60 px-4 py-3 text-sm leading-relaxed">
            <CircleCheck className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
            <div>
              <p className="font-semibold">Votre message a été envoyé.</p>
              <p className="text-muted-foreground">Vous recevrez une réponse dans les prochaines heures.</p>
            </div>
          </div>
        )}
        {!pending && submission === 'invalid' && <p className="mt-4 text-sm text-destructive">Merci de renseigner tous les champs.</p>}
      </div>
    </form>
  )
}
