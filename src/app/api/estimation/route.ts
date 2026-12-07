import { requestSchema, respond } from '@/lib/estimation/dialogue'

export async function POST(request: Request) {
  const body = await request.text()
  if (body.length > 4096) {
    return Response.json({ error: 'Le message est trop long.' }, { status: 413 })
  }
  let input: unknown
  try {
    input = JSON.parse(body)
  } catch {
    return Response.json({ error: 'Le message est illisible.' }, { status: 400 })
  }

  const result = requestSchema.safeParse(input)
  if (!result.success) {
    return Response.json({ error: 'Vérifiez votre message avant de réessayer.' }, { status: 400 })
  }
  return Response.json(respond(result.data))
}
