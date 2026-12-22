"use client"

import { createContext, useContext, type ReactNode } from "react"
import Link from "next/link"

/** true dentro de Fortia Chats: no hay sesión de la app, así que los enlaces se muestran como texto */
export const PanelEmbedded = createContext(false)

/** `hide`: el enlace es una acción y no se muestra dentro de Fortia Chats */
export default function PanelLink({ href, className, hide, children }: { href: string; className?: string; hide?: boolean; children: ReactNode }) {
  if (!useContext(PanelEmbedded)) return <Link href={href} className={className}>{children}</Link>
  return hide ? null : <span className={className?.replace("hover:underline", "")}>{children}</span>
}
