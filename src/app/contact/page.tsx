import type { Metadata } from 'next'
import Image from 'next/image'
import { Mail } from 'lucide-react'
import { Footer } from '@/components/Footer'
import { Navbar } from '@/components/NavBar'
import { ContactForm } from './ContactForm'

export const metadata: Metadata = {
  title: 'Contact | Horizon Immo',
  description: 'Posez une question à Horizon Immo à propos d’une annonce, d’une estimation ou de votre projet immobilier.',
}

export default function ContactPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <main className="flex flex-1 items-center px-4 py-10 sm:px-6 sm:py-16">
        <div className="mx-auto grid w-full max-w-5xl overflow-hidden rounded-3xl border border-border bg-card shadow-lg shadow-navy/5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <div className="relative isolate flex min-h-60 items-end overflow-hidden bg-navy p-6 text-white sm:p-9 lg:p-10">
            <Image
              src="/hero.jpg"
              alt=""
              fill
              sizes="(max-width: 1023px) 100vw, 410px"
              className="-z-20 object-cover"
            />
            <div className="absolute inset-0 -z-10 bg-gradient-to-t from-navy via-navy/85 to-navy/35" />
            <div>
              <span className="mb-5 inline-flex size-12 items-center justify-center rounded-xl bg-gold text-navy">
                <Mail className="size-6" aria-hidden="true" />
              </span>
              <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">Contactez-nous</h1>
              <p className="mt-3 max-w-sm text-sm leading-relaxed text-white/85 sm:text-base">
                Une question sur une annonce, une estimation ou votre projet immobilier&nbsp;? Écrivez-nous.
              </p>
            </div>
          </div>
          <ContactForm />
        </div>
      </main>
      <Footer />
    </div>
  )
}
