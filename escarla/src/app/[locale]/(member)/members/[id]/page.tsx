import type { Metadata } from "next";
import { getLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { readProfile } from "@/features/discovery/profile-data";
import { ProfileView } from "@/features/discovery/profile-view";
import { privateMetadata } from "@/lib/seo";
import { requireViewer } from "@/server/viewer";

export async function generateMetadata({ params }: PageProps<"/[locale]/members/[id]">): Promise<Metadata> {
  const viewer = await requireViewer();
  const profile = await readProfile(viewer, await getLocale(), (await params).id);
  return { ...privateMetadata, title: profile?.name };
}

export default async function MemberPage({ params }: PageProps<"/[locale]/members/[id]">) {
  const viewer = await requireViewer();
  const profile = await readProfile(viewer, await getLocale(), (await params).id);
  if (!profile) notFound();
  return <ProfileView profile={profile} report={!profile.isSelf} />;
}
