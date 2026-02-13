import dotenv from 'dotenv'

dotenv.config()

export const env = {
  DATABASE_URL: process.env.DATABASE_URL || '',
  API_PORT: parseInt(process.env.API_PORT || '3000', 10),
  NODE_ENV: process.env.NODE_ENV || 'development',
  JWT_SECRET: process.env.JWT_SECRET || 'your-secret-key',
}
