import { Link } from "@tanstack/react-router"

import { cn } from "@/lib/utils"

interface LogoProps {
  variant?: "full" | "icon" | "responsive"
  className?: string
  asLink?: boolean
}

export function Logo({
  variant = "full",
  className,
  asLink = true,
}: LogoProps) {
  const iconMark = (
    <span
      aria-hidden="true"
      className="inline-flex size-6 shrink-0 items-center justify-center rounded-[8px] bg-primary text-primary-foreground"
    >
      <svg
        viewBox="0 0 16 16"
        fill="none"
        className="size-3.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        aria-hidden="true"
      >
        <path d="M3 5.5h10M3 8.5h7M3 11.5h4.5" />
      </svg>
    </span>
  )

  const wordmark = (
    <span className="font-serif text-[22px] leading-none tracking-tight text-foreground">
      Cadence
    </span>
  )

  const content =
    variant === "responsive" ? (
      <span className={cn("inline-flex items-center gap-2.5", className)}>
        {iconMark}
        <span className="font-serif text-[22px] leading-none tracking-tight text-foreground group-data-[collapsible=icon]:hidden">
          Cadence
        </span>
      </span>
    ) : variant === "icon" ? (
      <span className={cn("inline-flex items-center", className)}>
        {iconMark}
      </span>
    ) : (
      <span className={cn("inline-flex items-center gap-2.5", className)}>
        {iconMark}
        {wordmark}
      </span>
    )

  if (!asLink) {
    return content
  }

  return (
    <Link to="/dashboard" className="inline-flex items-center">
      {content}
    </Link>
  )
}
