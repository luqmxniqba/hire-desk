import { createNavigation } from "next-intl/navigation";
import { routing } from "./routing";

export const { Link, redirect, usePathname, useRouter, getPathname } = createNavigation(routing);
// It reads whichever Link it sits inside, so it carries no address of its own.
// eslint-disable-next-line no-restricted-imports
export { useLinkStatus } from "next/link";
