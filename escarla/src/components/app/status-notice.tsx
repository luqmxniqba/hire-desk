import { getTranslations } from "next-intl/server";
import { ButtonLink } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { verificationProvider, verificationState } from "@/server/verification";
import type { Viewer } from "@/server/viewer";

/** The one thing standing between this member and the rest of the app, if there is one. */
export async function StatusNotice({ viewer, className }: { viewer: Viewer; className?: string }) {
  const t = await getTranslations("app.status");
  const check = viewer.verified ? "verified" : await verificationState(viewer);
  // The one thing they can do about it themselves, so it comes before everything else.
  if (check === "requested" && verificationProvider()) {
    const limited = viewer.status === "restricted";
    return (
      <Notice
        tone="caution"
        title={limited ? t("restrictedTitle") : t("askedTitle")}
        className={className}
        action={<ButtonLink href="/welcome/verify" size="sm">{t("verifyAction")}</ButtonLink>}
      >
        {t("askedBody")} {limited ? null : t("askedUntil")}
      </Notice>
    );
  }
  if (viewer.status === "restricted") {
    return (
      <Notice
        tone="caution"
        title={t("restrictedTitle")}
        className={className}
        action={<ButtonLink href="/account/status" variant="quiet" size="sm">{t("restrictedAction")}</ButtonLink>}
      >
        {t("restrictedBody")}
      </Notice>
    );
  }
  if (check === "verified") return null;
  if (check === "needs_review") {
    return <Notice className={className}>{t("verifyPending")}</Notice>;
  }
  if (!verificationProvider()) return <Notice className={className}>{t("verifyUnavailable")}</Notice>;
  return (
    <Notice
      title={t("verifyTitle")}
      className={className}
      action={<ButtonLink href="/welcome/verify" size="sm">{t("verifyAction")}</ButtonLink>}
    >
      {t("verifyBody")}
    </Notice>
  );
}
