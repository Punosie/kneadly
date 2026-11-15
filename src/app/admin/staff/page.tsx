import { requireAdminPage } from "@/server/auth/session";
import { db } from "@/server/db";
import { formatDateTime } from "@/server/domain/dates";
import { PageHeader } from "@/components/ui/misc";
import { AddStaff, StaffToggle } from "./staff-client";

export const metadata = { title: "Staff" };

export default async function Staff() {
  const me = await requireAdminPage();
  const staff = await db.user.findMany({ where: { role: "ADMIN" }, orderBy: { createdAt: "asc" } });
  return (
    <>
      <PageHeader title="Staff" subtitle="People at the bakery who can use this console. Everyone here has full access." actions={<AddStaff />} />
      <div className="overflow-x-auto rounded-lg border border-line bg-paper">
        <table className="table">
          <thead>
            <tr>
              <th className="!pl-5">Name</th>
              <th>Email</th>
              <th>Last signed in</th>
              <th className="!pr-5" />
            </tr>
          </thead>
          <tbody>
            {staff.map((s) => (
              <tr key={s.id} className={s.isActive ? "" : "opacity-60"}>
                <td className="!pl-5 font-medium">
                  {s.name}
                  {s.id === me.id ? <span className="ml-2 text-[12px] text-ink-3">(you)</span> : null}
                </td>
                <td>{s.email}</td>
                <td className="text-ink-3">{s.lastLoginAt ? formatDateTime(s.lastLoginAt) : "Never"}</td>
                <td className="!pr-5 text-right">{s.id === me.id ? null : <StaffToggle userId={s.id} active={s.isActive} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
