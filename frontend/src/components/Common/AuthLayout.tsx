import { Logo } from "@/components/Common/Logo"
import { Footer } from "./Footer"

interface AuthLayoutProps {
  children: React.ReactNode
}

export function AuthLayout({ children }: AuthLayoutProps) {
  return (
    <div className="grid min-h-svh lg:grid-cols-2 bg-background">
      <div className="flex flex-col gap-4 p-6 md:p-10">
        <div className="flex items-center justify-between lg:hidden">
          <Logo variant="full" asLink={false} />
        </div>
        <div className="hidden lg:flex items-center">
          <Logo variant="full" asLink={false} />
        </div>
        <div className="flex flex-1 items-center justify-center">
          <div className="w-full max-w-sm">{children}</div>
        </div>
        <Footer />
      </div>

      <div className="bg-muted border-l border-border relative hidden lg:flex lg:flex-col lg:items-center lg:justify-center lg:p-12">
        <div className="max-w-md space-y-5">
          <p className="text-xs font-medium uppercase tracking-widest text-primary">
            Cadence
          </p>
          <p className="font-serif text-4xl leading-snug text-foreground">
            Plan the day you actually have.
          </p>
          <p className="text-sm text-muted-foreground leading-relaxed">
            A calm daily planner that shows what will realistically get done
            within your available time—without noisy boards or endless backlog
            guilt.
          </p>
        </div>
      </div>
    </div>
  )
}
