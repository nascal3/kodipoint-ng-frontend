import { OrganizationPermission } from '../../models/settings.interface';

export interface PermissionGroup {
  title: string;
  permissions: OrganizationPermission[];
}

const PERMISSION_GROUPS = [
  { title: 'Properties & Units', resources: ['properties', 'property_units', 'property_charges'] },
  { title: 'Tenants & Tenancies', resources: ['tenants', 'tenancies'] },
  { title: 'Billing, Payments & Receipts', resources: ['invoices', 'payments', 'payment_allocations', 'receipts'] },
  { title: 'Documents, Reports & Members', resources: ['documents', 'reports', 'members', 'organizations'] },
];

const LINKED_PERMISSION_GROUPS: readonly (readonly string[])[] = [
  ['payments:write', 'payment_allocations:write', 'receipts:write'],
];

export function toggleLinkedPermission(current: string[], permission: string, checked: boolean): string[] {
  const linkedGroup = LINKED_PERMISSION_GROUPS.find((group) => group.includes(permission));
  const targets = linkedGroup ?? [permission];

  if (checked) {
    const missing = targets.filter((item) => !current.includes(item));
    return missing.length ? [...current, ...missing] : current;
  }

  return current.filter((item) => !targets.includes(item));
}

export function groupOrganizationPermissions(permissions: OrganizationPermission[]): PermissionGroup[] {
  const groups = PERMISSION_GROUPS.map(({ title, resources }) => ({
    title,
    permissions: permissions.filter((permission) => resources.includes(permission.resource)),
  }));
  const knownResources = PERMISSION_GROUPS.flatMap(({ resources }) => resources);
  const otherPermissions = permissions.filter((permission) => !knownResources.includes(permission.resource));
  if (otherPermissions.length) {
    groups.push({ title: 'Other Permissions', permissions: otherPermissions });
  }
  return groups;
}
