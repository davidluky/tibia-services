import type { Metadata } from 'next'
import RegisterClient from './RegisterClient'

export const metadata: Metadata = {
  title: 'Criar conta',
}

export default function RegisterPage() {
  return <RegisterClient />
}
