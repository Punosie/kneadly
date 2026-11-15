import { requireClientPage } from "@/server/auth/session";
import { db } from "@/server/db";
import { PageHeader, TabLinks } from "@/components/ui/misc";
import { BranchesTab, CompanyTab, PasswordTab } from "./profile-client";

export const metadata = { title: "Profile" };

const TABS = ["company", "branches", "password"] as const;

export default async function Profile({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const user = await requireClientPage();
  const sp = await searchParams;
  const tab = (TABS as readonly string[]).includes(sp.tab ?? "") ? sp.tab! : "company";
  const c = await db.client.findUniqueOrThrow({
    where: { id: user.client.id },
    include: { branches: { orderBy: [{ isPrimary: "desc" }, { name: "asc" }], include: { _count: { select: { purchaseOrders: true } } } } },
  });
  const resetPending = await db.passwordResetRequest.count({ where: { userId: user.id, status: { in: ["REQUESTED", "APPROVED"] } } });
  return (
    <>
      <PageHeader title="Profile" subtitle={`${c.legalName}, client code ${c.code}. Changes apply immediately and the bakery is notified.`} />
      <TabLinks
        current={tab}
        tabs={[
          { key: "company", label: "Company", href: "?tab=company" },
          { key: "branches", label: "Branches", href: "?tab=branches", count: c.branches.length },
          { key: "password", label: "Password", href: "?tab=password" },
        ]}
      />
      {tab === "company" ? (
        <CompanyTab
          logoPath={c.logoPath}
          values={{
            clientId: c.id,
            legalName: c.legalName,
            displayName: c.displayName,
            primaryContactName: c.primaryContactName,
            primaryContactPhone: c.primaryContactPhone,
            addressLine1: c.addressLine1,
            addressLine2: c.addressLine2,
            city: c.city,
            district: c.district,
            stateCode: c.stateCode,
            pincode: c.pincode,
            gstin: c.gstin,
            pan: c.pan,
            bankAccountNo: c.bankAccountNo,
            bankAccountName: c.bankAccountName,
            bankName: c.bankName,
            bankBranchName: c.bankBranchName,
            bankIfsc: c.bankIfsc,
          }}
        />
      ) : null}
      {tab === "branches" ? <BranchesTab clientId={c.id} branches={c.branches.map((b) => ({ ...b, poCount: b._count.purchaseOrders }))} /> : null}
      {tab === "password" ? <PasswordTab pending={resetPending > 0} /> : null}
    </>
  );
}
