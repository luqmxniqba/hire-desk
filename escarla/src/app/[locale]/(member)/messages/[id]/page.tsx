import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { ButtonLink } from "@/components/ui/button";
import { Conversation } from "@/features/messages/conversation";
import { readThread } from "@/features/messages/data";
import { isPlaceIdea } from "@/features/places/ideas";
import { privateMetadata } from "@/lib/seo";
import { requireViewer } from "@/server/viewer";

/** The browser's own title and history say only "Messages", never who with. */
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("messages");
  return { ...privateMetadata, title: t("title") };
}

export default async function ConversationPage({ params, searchParams }: PageProps<"/[locale]/messages/[id]">) {
  const viewer = await requireViewer();
  const { id } = await params;
  const thread = await readThread(viewer, await getLocale(), id);
  if (!thread) {
    const t = await getTranslations("messages");
    return (
      <div className="grid flex-1 place-content-center justify-items-start gap-6 px-6">
        <h1 className="type-heading">{t("thread.ended")}</h1>
        <ButtonLink href="/messages" variant="outline">{t("title")}</ButtonLink>
      </div>
    );
  }
  // Coming from Places. Only an idea's name is in the address, and it only fills the box: sending is theirs to do.
  const { idea } = await searchParams;
  const p = await getTranslations("app.places");
  return (
    <Conversation
      key={id}
      thread={thread}
      verified={viewer.verified}
      restricted={viewer.status === "restricted"}
      translates={viewer.entitlements.translation}
      now={new Date().toISOString()}
      starter={isPlaceIdea(idea) ? p("draft", { idea: p(`ideas.${idea}.title`) }) : undefined}
    />
  );
}
