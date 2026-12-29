import { getLocale } from "next-intl/server";
import { ConversationList } from "@/features/messages/conversation-list";
import { conversations } from "@/features/messages/conversations";
import { Panes } from "@/features/messages/panes";
import { requireViewer } from "@/server/viewer";

export default async function MessagesLayout({ children }: LayoutProps<"/[locale]/messages">) {
  const viewer = await requireViewer();
  return <Panes list={<ConversationList items={await conversations(viewer, await getLocale())} />}>{children}</Panes>;
}
