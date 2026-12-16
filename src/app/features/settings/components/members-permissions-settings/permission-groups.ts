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
