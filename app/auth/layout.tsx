import { CalendarDays, Images, ReceiptText } from "lucide-react";
import { CalotypeLogo, CalotypeMark } from "@/components/brand/Logo";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { BRAND_STORY, BRAND_TAGLINE } from "@/lib/brand";

const highlights = [
  {
    icon: CalendarDays,
    title: "Every shoot in one place",
    body: "Bookings, assignments and photographer payouts stay in step.",
  },
  {
    icon: ReceiptText,
    title: "Invoices on your letterhead",
    body: "Branded, printable invoices in taka, emailed to clients in a click.",
  },
  {
    icon: Images,
    title: "Private client galleries",
    body: "PIN-protected delivery with favorites and full-resolution downloads.",
  },
];

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-background lg:grid lg:grid-cols-2">
      <aside className="relative hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:self-start flex-col justify-between gap-12 overflow-hidden border-r border-border bg-surface p-12 xl:p-16">
        <div className="pointer-events-none absolute -top-40 -left-32 h-[480px] w-[480px] rounded-full bg-brand/10 blur-[120px]" />
        <CalotypeMark className="pointer-events-none absolute -bottom-44 -right-44 h-[560px] w-[560px] opacity-[0.07]" />

        <CalotypeLogo size="md" className="relative" />

        <div className="relative max-w-md space-y-10">
          <div className="space-y-4">
            <p className="text-[10px] font-sans uppercase tracking-[0.3em] text-brand">
              Studio management for photographers
            </p>
            <h2 className="font-serif text-5xl leading-[1.05] tracking-[-0.02em] text-text-primary">
              {BRAND_TAGLINE}
            </h2>
          </div>
          <ul className="space-y-5">
            {highlights.map(({ icon: Icon, title, body }) => (
              <li key={title} className="flex items-start gap-4">
                <div className="w-9 h-9 rounded-md bg-brand-subtle border border-brand/20 flex items-center justify-center shrink-0">
                  <Icon className="w-4 h-4 text-brand" strokeWidth={1.75} />
                </div>
                <div>
                  <p className="text-sm font-sans font-medium text-text-primary">{title}</p>
                  <p className="text-xs font-sans text-text-secondary mt-0.5 leading-relaxed">
                    {body}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative max-w-sm text-[11px] font-sans leading-relaxed text-text-muted">
          {BRAND_STORY}
        </p>
      </aside>

      <div className="relative flex min-h-screen flex-col">
        <div className="flex items-center justify-between px-6 py-5">
          <CalotypeLogo size="sm" className="lg:invisible" />
          <ThemeToggle />
        </div>
        <div className="flex flex-1 items-center justify-center px-4 pb-12">
          <div className="w-full max-w-md">{children}</div>
        </div>
      </div>
    </div>
  );
}
