import React from 'react';
import { Search, Bell, Menu } from 'lucide-react';
import { cn } from '@/lib/utils';

export default function Header({ className }: { className?: string }) {
  return (
    <header className={cn("flex items-center justify-between border-b border-border/50", className)}>
      <div className="flex items-center gap-4">
        <button className="lg:hidden p-2 text-muted-foreground hover:text-foreground">
          <Menu className="h-5 w-5" />
        </button>
        
        <div className="relative hidden md:block">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input 
            type="text" 
            placeholder="Buscar proyectos..." 
            className="h-9 w-64 rounded-full bg-muted/50 border-none pl-9 pr-4 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all placeholder:text-muted-foreground"
          />
        </div>
      </div>

      <div className="flex items-center gap-4">
        <button className="relative p-2 text-muted-foreground hover:text-foreground transition-colors">
          <Bell className="h-5 w-5" />
          <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-primary ring-2 ring-background"></span>
        </button>
        
        <div className="h-8 w-8 rounded-full bg-gradient-to-tr from-purple-500 to-indigo-500 p-[2px] cursor-pointer hover:scale-105 transition-transform">
          <div className="h-full w-full rounded-full bg-background flex items-center justify-center overflow-hidden">
            <span className="text-xs font-medium">EM</span>
          </div>
        </div>
      </div>
    </header>
  );
}
