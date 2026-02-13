import { z } from 'zod'

export const ProjectStatusSchema = z.enum([
  'DRAFT',
  'ACTIVE',
  'ON_HOLD',
  'COMPLETED',
  'CANCELLED',
])

export const ProjectSchema = z.object({
  id: z.string(),
  tenantId: z.string(),
  clientId: z.string().nullable().optional(),
  createdById: z.string().nullable().optional(),
  name: z.string(),
  code: z.string().nullable().optional(),
  description: z.string().optional(),
  status: ProjectStatusSchema,
  createdAt: z.date(),
  updatedAt: z.date(),
})

export type Project = z.infer<typeof ProjectSchema>

export const CreateProjectSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
  clientId: z.string().optional(),
  code: z.string().optional(),
  status: ProjectStatusSchema.optional(),
})

export type CreateProjectInput = z.infer<typeof CreateProjectSchema>
