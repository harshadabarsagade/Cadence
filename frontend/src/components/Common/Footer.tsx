export function Footer() {
  const currentYear = new Date().getFullYear()

  return (
    <footer className="border-t border-border py-4 px-6">
      <div className="flex flex-col items-center justify-between gap-2 sm:flex-row">
        <p className="text-muted-foreground text-xs">
          Cadence &middot; {currentYear}
        </p>
        <p className="text-muted-foreground text-xs">
          Plan the day you actually have.
        </p>
      </div>
    </footer>
  )
}
