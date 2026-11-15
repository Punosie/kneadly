import { addressLines, type AddressFields } from "./address";

/** Buyer / ship-to blocks frozen onto a PO when it is raised. */
export interface PartySnapshot {
  name: string;
  branchName?: string;
  branchCode?: string;
  gstin: string | null;
  addressLines: string[];
  stateName: string | null;
  stateCode: string | null;
  contactName: string | null;
  contactPhone: string | null;
  email: string | null;
  logoPath?: string | null;
  clientCode?: string | null;
}

export function billingSnapshot(client: AddressFields & {
  legalName: string;
  gstin: string | null;
  primaryContactName: string;
  primaryContactPhone: string;
  primaryEmail: string;
  logoPath: string | null;
  code: string | null;
}): PartySnapshot {
  return {
    name: client.legalName,
    gstin: client.gstin,
    addressLines: addressLines(client),
    stateName: client.state ?? null,
    stateCode: client.stateCode ?? null,
    contactName: client.primaryContactName,
    contactPhone: client.primaryContactPhone,
    email: client.primaryEmail,
    logoPath: client.logoPath,
    clientCode: client.code,
  };
}

export function shippingSnapshot(
  client: { legalName: string; gstin: string | null },
  branch: AddressFields & { name: string; code: string; gstin: string | null; contactName: string | null; contactPhone: string | null },
): PartySnapshot {
  return {
    name: client.legalName,
    branchName: branch.name,
    branchCode: branch.code,
    gstin: branch.gstin ?? client.gstin,
    addressLines: addressLines(branch),
    stateName: branch.state ?? null,
    stateCode: branch.stateCode ?? null,
    contactName: branch.contactName,
    contactPhone: branch.contactPhone,
    email: null,
  };
}
