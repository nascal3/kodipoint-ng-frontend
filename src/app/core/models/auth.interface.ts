export interface SignupRequest {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  address: string;
  password: string;
}

export interface User {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  address: string;
  createdAt: string;
  updatedAt: string;
}

export interface SignupResponse {
  user: User;
  organizationId: string;
  accessToken: string;
}

export interface ApiError {
  success: false;
  statusCode: number;
  timestamp: string;
  message: string;
  error: string;
  details: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface EligibleOrganization {
  id: string;
  name: string;
}

export interface AuthSessionResponse {
  user: User;
  organizationId: string;
  accessToken: string;
}

export interface OrganizationSelectionResponse {
  user: User;
  requiresOrganizationSelection: true;
  organizations: EligibleOrganization[];
  selectionToken: string;
}

export type LoginResponse = AuthSessionResponse | OrganizationSelectionResponse;

export interface SelectOrganizationRequest {
  selectionToken: string;
  organizationId: string;
}

export type SelectOrganizationResponse = AuthSessionResponse;
