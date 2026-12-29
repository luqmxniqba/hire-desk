import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { after } from "next/server";
import { BottomBar, TopBar } from "@/components/app/navigation";
import { DemoBanner } from "@/components/demo-banner";
import { requestNonce } from "@/components/document";
import { Providers } from "@/components/providers";
import { ServiceWorker } from "@/components/service-worker";
import { SkipLink } from "@/components/skip-link";
import { Decisions } from "@/features/discovery/decisions";
import { LiveProvider } from "@/features/live/live";
import { clientMessages } from "@/i18n/client-messages";
import { privateMetadata } from "@/lib/seo";
import { asMember, call, sql } from "@/server/db";
import { env } from "@/server/env";
import { requireViewer } from "@/server/viewer";

export const metadata: Metadata = privateMetadata;

export default async function MemberLayout({ children }: LayoutProps<"/[locale]">) {
  const viewer = await requireViewer();
  after(() => asMember(viewer.userId, (tx) => call(tx, sql`app.touch_activity()`)));
  const { supabase } = env();
  const name = viewer.displayName ?? "";
  const photo = viewer.photo ? { ...viewer.photo, alt: "", access: "clear" as const } : null;
  return (
    <NextIntlClientProvider
      messages={await clientMessages("common", "app", "discover", "connections", "messages", "profile", "vocabulary")}
    >
      <Providers nonce={await requestNonce()}>
        <LiveProvider
          userId={viewer.userId}
          transport={supabase ? { kind: "supabase", url: supabase.url, key: supabase.publishableKey } : { kind: "stream" }}
        >
          <Decisions me={{ name, photo, verified: viewer.verified, notes: viewer.entitlements.like_notes }}>
            <ServiceWorker />
            {/* The immersive view and conversations fit the window exactly; everything else scrolls. */}
            <div className="flex min-h-dvh flex-col has-[[data-immersive]]:h-dvh has-[[data-immersive]]:overflow-hidden">
              <SkipLink />
              <DemoBanner />
              <TopBar
                name={name}
                photo={photo}
                counts={{ messages: viewer.unreadConversations, notifications: viewer.unreadNotifications }}
                places={viewer.entitlements.places}
                staff={viewer.staff !== null}
              />
              <main id="content" tabIndex={-1} className="flex min-h-0 flex-1 flex-col outline-none">
                {children}
              </main>
              <BottomBar counts={{ messages: viewer.unreadConversations, notifications: viewer.unreadNotifications }} />
            </div>
          </Decisions>
        </LiveProvider>
      </Providers>
    </NextIntlClientProvider>
  );
}
