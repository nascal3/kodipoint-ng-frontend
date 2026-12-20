export interface UserProfileResponse {
  address: string;
  billingAddress: string | null;
  billingEmail: string | null;
  billingPhone: string | null;
  createdAt: string;
  email: string;
  firstName: string;
  id: string;
  is_owner?: boolean;
  lastName: string;
  organization: string | null;
  passwordUpdatedAt: string | null;
  phone: string;
  role: string;
  status: string;
  updatedAt: string;
}

export interface UpdateProfileRequest {
  email: string;
  firstName: string;
  lastName: string;
  address: string;
  billingAddress?: string | null;
  billingEmail?: string | null;
  billingPhone?: string | null;
  organization?: string | null;
  phone: string;
}

export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
}

export interface OrganizationResponse {
  id: string;
  name: string;
  ownerId: string;
  officeAddress: string | null;
  billingPhone: string;
  billingEmail: string;
  billingAddress: string;
  status: string;
  createdAt: string;
  updatedAt: string;
}

export interface UpdateOrganizationRequest {
  name: string;
  officeAddress: string;
  billingPhone: string;
  billingEmail: string;
  billingAddress: string;
}

export interface OrganizationMember {
  id: string;
  organizationId: string;
  userId: string;
  isOwner: boolean;
  status: string;
  createdAt: string;
  updatedAt: string;
  user: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    phone: string | null;
    status: string;
  };
  permissions: string[];
}

export interface CreateOrganizationMemberRequest {
  email: string;
  permissions: string[];
  firstName?: string;
  lastName?: string;
  password?: string;
  phone?: string;
  address?: string;
}

export type CreateOrganizationMemberResponse = OrganizationMember | { data: OrganizationMember };

export interface OrganizationMembersResponse {
  data: OrganizationMember[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPreviousPage: boolean;
  };
}

export interface OrganizationPermission {
  key: string;
  resource: string;
  action: string;
  description: string;
}

export interface OrganizationPermissionsResponse {
  permissions: OrganizationPermission[];
  templates: Record<string, string[]>;
}
