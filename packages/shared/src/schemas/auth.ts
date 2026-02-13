import { z } from 'zod'

export const RoleSchema = z.enum([
  'ADMIN',
  'PM',
  'CONSULTOR',
  'FINANZAS',
  'CLIENTE',
  'SPONSOR',
  'CHANGE_MANAGER',
])

export const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  tenantId: z.string().optional(),
})

export type LoginInput = z.infer<typeof LoginSchema>

export const AuthResponseSchema = z.object({
  token: z.string(),
  user: z.object({
    id: z.string(),
    email: z.string(),
    name: z.string(),
    role: RoleSchema,
    tenant: z.object({
      id: z.string(),
      name: z.string(),
      slug: z.string(),
    }),
    memberships: z.array(
      z.object({
        id: z.string(),
        role: RoleSchema,
        tenant: z.object({
          id: z.string(),
          name: z.string(),
          slug: z.string(),
        }),
      })
    ),
    permissions: z.array(z.string()),
  }),
})

export type AuthResponse = z.infer<typeof AuthResponseSchema>
