import type { Metadata } from "next";
import { Check } from "lucide-react";
import { Notice } from "@/components/ui/notice";
import { setStaff } from "@/features/admin/actions";
import { ChoiceField, ReasonField, StaffDialog, TextField, TickField } from "@/features/admin/forms";
import { permissions, roles } from "@/features/admin/labels";
import { PageTitle, Section, State, Table } from "@/features/admin/ui";
import { day } from "@/features/admin/words";
import { asStaff } from "@/server/db";
import { staffRoleValues } from "@/server/db/types.generated";
import { isDemo } from "@/server/env";
import { requireStaff } from "@/server/staff";

export const metadata: Metadata = { title: "Staff" };

const roleOptions = staffRoleValues.map((role) => [role, `${roles[role].name}: ${roles[role].about.charAt(0).toLowerCase()}${roles[role].about.slice(1)}`] as const);

export default async function StaffPage() {
  const viewer = await requireStaff("staff.manage");
  const { team, grants } = await asStaff(viewer.userId, async (tx) => ({
    team: await tx.selectFrom("staff").selectAll().orderBy("active", "desc").orderBy("created_at").execute(),
    grants: await tx.selectFrom("role_permissions").selectAll().execute(),
  }));
  const has = new Set(grants.map(({ role, permission }) => `${role}:${permission}`));
  return (
    <>
      <PageTitle
        title="Staff"
        aside={
          <StaffDialog label="Add somebody" variant="primary" title="Add somebody" description="They need an account with this address first. Give them the least they need." action={setStaff} values={{ active: "yes" }} confirm="Add them" done="They have access now.">
            <TextField name="email" label="Their email address" type="email" autoComplete="off" />
            <TextField name="name" label="Name colleagues will see" limit={60} autoComplete="off" />
            <ChoiceField name="role" label="Role" empty="Choose one" options={roleOptions} />
            <ReasonField />
          </StaffDialog>
        }
      >
        Who can come in here, and what each of them can see.
      </PageTitle>
      {isDemo() ? <Notice className="mb-10" title="Two-step sign-in">On a live service nobody can open this area without it. The demonstration lets you straight in.</Notice> : null}
      <Table
        label="Staff"
        columns={[{ label: "Name" }, { label: "Role" }, { label: "Access" }, { label: "Since" }, { label: "Change", end: true, action: true }]}
        rows={team.map((person) => ({
          key: person.user_id,
          cells: [
            <span key="n" className="font-medium">{person.display_name}</span>,
            roles[person.role].name,
            <State key="a" tone={person.active ? "positive" : "neutral"}>{person.active ? "Has access" : "No access"}</State>,
            day(person.created_at),
            person.user_id === viewer.userId ? (
              <span key="y" className="type-small text-muted">You</span>
            ) : (
              <StaffDialog key="e" label="Edit" variant="quiet" className="h-8" title={person.display_name} description="A change takes effect on their next click." action={setStaff} values={{ member: person.user_id }} confirm="Save" done="Saved.">
                <TextField name="name" label="Name colleagues see" limit={60} defaultValue={person.display_name} />
                <ChoiceField name="role" label="Role" options={roleOptions} defaultValue={person.role} />
                <TickField name="active" label="Has access" defaultChecked={person.active} />
                <ReasonField />
              </StaffDialog>
            ),
          ],
        }))}
      />
      <Section title="What each role can do" className="mt-16">
        <Table
          label="Permissions by role"
          stack={false}
          columns={[{ label: "Permission", className: "min-w-52 sm:min-w-64" }, ...staffRoleValues.map((role) => ({ label: roles[role].name }))]}
          rows={Object.entries(permissions).map(([key, name]) => ({
            key,
            cells: [
              name,
              ...staffRoleValues.map((role) =>
                has.has(`${role}:${key}`) ? (
                  <span key={role}><Check aria-hidden className="inline size-4 align-[-0.2em] text-accent" strokeWidth={2} /><span className="sr-only">Yes</span></span>
                ) : (
                  <span key={role} className="sr-only">No</span>
                ),
              ),
            ],
          }))}
        />
      </Section>
    </>
  );
}
