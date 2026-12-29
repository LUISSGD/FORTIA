"use client"

import Link from "next/link"
import Image from "next/image"
import { usePathname } from "next/navigation"
import { useSession } from "next-auth/react"
import {
  Gauge,
  LayoutDashboard,
  Users,
  Calendar,
  DollarSign,
  CreditCard,
  BookOpen,
  LogOut,
  Landmark,
  ClipboardList,
  AlertCircle,
  Dumbbell,
  UserCog,
  LineChart,
  Salad,
  HeartPulse,
  Target,
  HandCoins,
  UserPlus,
  Sun,
} from "lucide-react"
import { signOut } from "next-auth/react"
import { cn } from "@/lib/utils"

const adminNavItems = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/coaching/hoy", label: "Hoy", icon: Sun },
  { href: "/coaching", label: "Coaching", icon: HeartPulse },
  { href: "/coaching/interesados", label: "Interesados", icon: UserPlus },
  { href: "/finances", label: "Finanzas", icon: DollarSign },
  { href: "/memberships", label: "Membresías", icon: CreditCard },
  { href: "/debts", label: "Deudas", icon: Landmark },
  { href: "/finances/cobranza", label: "Cobranza", icon: HandCoins },
  { href: "/finances/monthly-expenses", label: "Gastos Corrientes", icon: ClipboardList },
  { href: "/finances/obligaciones", label: "Obligaciones", icon: AlertCircle },
  { href: "/finances/plan", label: "Plan del mes", icon: Target },
  { href: "/finances/kpis", label: "KPIs", icon: Gauge },
  { href: "/finances/panel", label: "Panel del negocio", icon: LineChart },
  { href: "/ventas", label: "Objetivos de ventas", icon: Target },
  { href: "/finances/renovaciones", label: "Renovaciones", icon: LineChart },
  { href: "/training-plans", label: "Entrena. Personal", icon: Dumbbell },
  { href: "/nutrition", label: "Nutrición", icon: Salad },
  { href: "/settings/users", label: "Usuarios", icon: UserCog },
]

const userNavItems = [
  { href: "/clients", label: "Clientes", icon: Users },
  { href: "/finances", label: "Finanzas", icon: DollarSign },
  { href: "/training-plans", label: "Entrena. Personal", icon: Dumbbell },
]

export default function Sidebar() {
  const pathname = usePathname()
  const { data: session } = useSession()
  const role = session?.user?.role ?? "ADMIN"
  const navItems = role === "USER" ? userNavItems : adminNavItems

  return (
    <aside className="hidden md:flex w-64 bg-gray-900 text-white flex-col min-h-screen">
      {/* Logo */}
      <div className="flex items-center gap-3 px-6 py-5 border-b border-gray-800">
        <Image src="/logo.png" alt="FORTIA" width={40} height={40} className="rounded-lg" />
        <span className="text-xl font-bold tracking-wide">FORTIA</span>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-3 py-4 space-y-1">
        {navItems.map((item) => {
          const isActive = pathname === item.href || (item.href !== "/finances" && pathname.startsWith(item.href + "/"))
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors",
                isActive
                  ? "bg-orange-500 text-white"
                  : "text-gray-400 hover:bg-gray-800 hover:text-white"
              )}
            >
              <item.icon className="h-4 w-4" />
              {item.label}
            </Link>
          )
        })}
      </nav>

      {/* User info + Sign out */}
      <div className="px-3 py-4 border-t border-gray-800 space-y-1">
        {session?.user?.name && (
          <p className="px-3 text-xs text-gray-500 truncate">{session.user.name}</p>
        )}
        <button
          onClick={() => signOut({ callbackUrl: "/login" })}
          className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-gray-400 hover:bg-gray-800 hover:text-white w-full transition-colors"
        >
          <LogOut className="h-4 w-4" />
          Cerrar sesión
        </button>
      </div>
    </aside>
  )
}
