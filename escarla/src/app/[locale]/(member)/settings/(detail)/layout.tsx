import { SettingsNav } from "@/features/settings/settings-nav";

export default function SettingsDetailLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="page-width page-gutter grid w-full gap-16 pt-4 pb-16 lg:grid-cols-12 lg:pt-14 lg:pb-28">
      <div className="hidden lg:col-span-3 lg:block">
        <SettingsNav />
      </div>
      <div className="min-w-0 lg:col-span-7 lg:col-start-5">{children}</div>
    </div>
  );
}
