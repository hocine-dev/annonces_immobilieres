import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { Footer } from '@/components/Footer'
import { Navbar } from '@/components/NavBar'
import { EstimationConversation } from './EstimationConversation'

export const metadata: Metadata = {
  title: 'Estimer mon bien | Horizon Immo',
  description: 'Estimez le prix de vente ou le loyer de votre logement à partir des ventes DVF et de la Carte des loyers du ministère du Logement.',
}

export default function EstimationPage() {
  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="flex-1 bg-[radial-gradient(ellipse_at_top_right,var(--color-secondary),transparent_58%)]">
        <div className="mx-auto max-w-6xl px-4 pb-14 pt-7 sm:px-6 sm:pb-20 sm:pt-10">
          <Link href="/" className="inline-flex items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-primary">
            <ArrowLeft className="size-4" aria-hidden="true" /> Retour à l’accueil
          </Link>
          <div className="mb-7 mt-5 sm:mb-9 sm:mt-6">
            <h1 className="max-w-3xl text-3xl font-bold tracking-tight sm:text-5xl">Combien vaut votre bien&nbsp;?</h1>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
              Décrivez votre logement au conseiller Horizon Immo et obtenez une estimation de vente ou de loyer dans votre secteur.
            </p>
          </div>
          <EstimationConversation />
        </div>
      </main>
      <Footer />
    </div>
  )
}
