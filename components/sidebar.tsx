 "use client";

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LayoutDashboard, FolderKanban, Receipt, PieChart, Building, Wallet } from 'lucide-react';
import { cn } from '@/lib/utils';

export default function Sidebar({ className }: { className?: string }) {
  const pathname = usePathname();
  const navItems = [
    { name: 'Inicio', icon: LayoutDashboard, href: '/' },
    { name: 'Proyectos', icon: FolderKanban, href: '/projects' },
    { name: 'Clientes', icon: Building, href: '/clients' },
    { name: 'Facturas', icon: Receipt, href: '/invoices' },
    { name: 'Costos', icon: Wallet, href: '/costs' },
  ];

  return (
    <aside className={cn("py-6 flex flex-col gap-6", className)}>
      <div className="px-6 relative">
        <Link href="/" className="flex items-center gap-2 group">
          <div className="h-8 w-8 rounded-xl bg-gradient-to-br from-primary to-blue-600 flex items-center justify-center shadow-lg shadow-primary/20 group-hover:scale-105 transition-transform duration-300">
            <PieChart className="h-4 w-4 text-white" />
          </div>
          <span className="font-semibold text-lg tracking-tight">ProfitFlow</span>
        </Link>
      </div>

      <div className="px-3 flex-1 overflow-y-auto">
        <nav className="flex flex-col gap-1">
          {navItems.map((item, index) => (
            (() => {
              const isActive = pathname === item.href;
              return (
            <Link
              key={index}
              href={item.href}
              className={cn(
                "flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-200",
                isActive
                  ? "bg-primary/10 text-primary"
                  : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
              )}
            >
              <item.icon className={cn("h-4 w-4", isActive ? "text-primary" : "text-muted-foreground")} />
              {item.name}
            </Link>
              );
            })()
          ))}
        </nav>
      </div>

    </aside>
  );
}
