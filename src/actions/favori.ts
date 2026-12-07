"use server"

import { headers } from "next/headers"
import { revalidatePath } from "next/cache"

import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { favoriSchema } from "@/lib/validators/interaction-annonce"

// Ajouter ou retirer une annonce des favoris de l'utilisateur connecté,
// après vérification de l'authentification, de l'autorisation et des données.
export async function toggleFavori(formData: FormData) {

  // 1. AUTHENTIFICATION

  // Récupérer et vérifier la session à partir des en-têtes HTTP via Better Auth.
  const session = await auth.api.getSession({
    headers: await headers(),
  })

  // Refuser l'opération si aucune session n'existe.
  if (!session) {
    return {
      success: false,
      message: "Vous devez être connecté.",
    }
  }

  // 2. AUTORISATION

  // Vérifier que l'utilisateur connecté possède le rôle USER ou ADMIN.
  // Refuser l'opération si l'utilisateur est AGENT.
  if (
    session.user.role !== "USER" &&
    session.user.role !== "ADMIN"
  ) {
    return {
      success: false,
      message:
        "Cette fonctionnalité est réservée aux utilisateurs.",
    }
  }

  // 3. VALIDATION ZOD

  // Récupérer et valider l'identifiant de l'annonce
  // depuis le formulaire avec le schéma Zod favoriSchema.
  const result = favoriSchema.safeParse({
    annonceId: formData.get("annonceId"),
  })

  // Refuser l'opération si l'identifiant de l'annonce est invalide.
  if (!result.success) {
    return {
      success: false,
      message: "Annonce invalide.",
    }
  }

  // Récupérer l'identifiant de l'annonce validé par Zod.
  const { annonceId } = result.data

  // Rechercher l'annonce dans la BDD en vérifiant qu'elle est publiée.
  // Récupérer uniquement son identifiant.
  const annonce = await prisma.annonce.findFirst({
    where: {
      id: annonceId,
      statut: "PUBLIE",
    },
    select: {
      id: true,
    },
  })

  // Refuser l'opération si l'annonce n'existe pas ou n'est pas publiée.
  if (!annonce) {
    return {
      success: false,
      message: "Cette annonce n'existe pas.",
    }
  }

  // Vérifier si l'annonce existe déjà dans les favoris de l'utilisateur connecté.
  // La recherche utilise la clé unique composée de userId et annonceId.
  const existing = await prisma.favori.findUnique({
    where: {
      userId_annonceId: {
        userId: session.user.id,
        annonceId,
      },
    },
  })

  // Si l'annonce est déjà dans les favoris, supprimer le favori de la BDD.
  if (existing) {
    await prisma.favori.delete({
      where: {
        id: existing.id,
      },
    })

  // Sinon, ajouter l'annonce aux favoris de l'utilisateur connecté.
  } else {
    await prisma.favori.create({
      data: {
        userId: session.user.id,
        annonceId,
      },
    })
  }

  // Invalider le cache des pages concernées afin qu'elles affichent
  // les données actualisées lors de leur prochain rendu.
  revalidatePath(`/annonces/${annonceId}`)
  revalidatePath("/favoris")
  revalidatePath("/dashboard")

  // Retourner un résultat indiquant que l'opération a réussi
  // et préciser si l'annonce est maintenant dans les favoris.
  return {
    success: true,
    isFavorite: !existing,
  }
}