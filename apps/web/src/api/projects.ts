import { api } from './client'

export type Project = {
  id: string
  tenantId: string
  name: string
  description?: string | null
  code?: string | null
  status: 'DRAFT' | 'ACTIVE' | 'ON_HOLD' | 'COMPLETED' | 'CANCELLED'
  createdAt: string
  updatedAt: string
}

export type CreateProjectInput = {
  name: string
  description?: string
  clientId?: string
  code?: string
}

export const projectsApi = {
  getAll: async (): Promise<Project[]> => {
    const response = await api.get('/projects')
    return response.data
  },

  getById: async (id: string): Promise<Project> => {
    const response = await api.get(`/projects/${id}`)
    return response.data
  },

  create: async (data: CreateProjectInput): Promise<Project> => {
    const response = await api.post('/projects', data)
    return response.data
  },
}
