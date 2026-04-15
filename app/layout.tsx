import type { Metadata } from 'next'
import { Inter } from 'next/font/google'
import './globals.css'
import Sidebar from '@/components/sidebar'
import Header from '@/components/header'

const inter = Inter({ subsets: ['latin'] })

export const metadata: Metadata = {
  title: 'ProfitFlow - Project Profitability Management',
  description: 'Manage and optimize your business project profitability.',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en" className="dark">
      <body className={`${inter.className} min-h-screen bg-background antialiased flex selection:bg-primary/30`}>
        <Sidebar className="w-64 hidden lg:block shrink-0 border-r border-border/50 glass z-50 sticky top-0 h-screen" />
        <div className="flex-1 flex flex-col min-h-screen">
          <Header className="h-16 shrink-0 z-40 sticky top-0 glass px-6" />
          <main className="flex-1 p-6 md:p-8 w-full max-w-7xl mx-auto">
            {children}
          </main>
        </div>
      </body>
    </html>
  )
}
