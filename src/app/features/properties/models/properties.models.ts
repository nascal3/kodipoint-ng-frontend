export type propertyUseType = 'RESIDENTIAL' | 'COMMERCIAL' | 'MIXED';

export interface ProjectedRentProperty {
  property: {
    id: string;
    name: string;
    address: string;
  };
  income: string;
  occupiedRent: string;
  occupiedUnits: number;
  projectedRent: string;
  status: string;
  currency: string;
}

export interface ProjectedRentResponse {
  summary: {
    totalProjectedRent: string;
    totalPotentialRent: string;
    totalOccupiedUnits: number;
    totalVacantUnits: number;
    totalProperties: number;
    currency: string;
  };
  properties: ProjectedRentProperty[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasNextPage: boolean,
    hasPreviousPage: boolean
  };
}

export interface PropertyItem {
  id: string;
  managerId: string;
  name: string;
  addressLine1: string;
  addressLine2: string | null;
  city: string;
  state: string;
  postalCode: string;
  propertyUseType: propertyUseType;
  countryId?: string;
  country?: string;
  description: string | null;
  currency: string;
  unitCount: number;
  status: string;
  createdAt: string;
  updatedAt: string;
  occupancyRate: number;
  occupiedUnits: number;
  vacantUnits: number;
  minRent: number;
  maxRent: number;
}

export interface Country {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
}

export interface City {
  id: string;
  name: string;
  countryId: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreatePropertyRequest {
  name: string;
  addressLine1: string;
  addressLine2: string | null;
  city: string;
  state: string;
  postalCode: string;
  propertyUseType: propertyUseType;
  countryId: string;
  description: string | null;
  currency: string;
  status: string;
}

export interface CreatePropertyResponse {
  id: string;
}

export interface CreatePropertyCharge {
  propertyId: string;
  name: string;
  description?: string;
  amount: number;
  isActive: boolean;
}

export interface CreatePropertyChargesRequest {
  charges: CreatePropertyCharge[];
}

export interface PropertiesResponse {
  data: PropertyItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasNextPage: boolean,
    hasPreviousPage: boolean
  };
}

export interface PropertyCharge {
  id: string;
  managerId: string;
  propertyId: string;
  name: string;
  description: string;
  amount: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PropertyChargesResponse {
  data: PropertyCharge[];
  pagination: {
    page: number;
    limit: number;
    totalCount: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPreviousPage: boolean;
  };
}

export interface PropertyUnitCharge {
  id: string;
  managerId: string;
  propertyId: string;
  name: string;
  description: string;
  amount: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  customAmount: string | null;
  effectiveAmount: string;
}

export interface PropertyUnit {
  id: string;
  managerId: string;
  propertyId: string;
  propertyUseType: propertyUseType;
  unitNumber: string;
  bedroomCount: number;
  status: string;
  marketRent: string;
  billingFrequency: UnitBillingFrequency;
  tenancyId?: string | null;
  tenant_id?: string | null;
  assigned_at?: string | null;
  unassignedAt?: string | null;
  startDate: string | null;
  endDate: string | null;
  createdAt: string;
  updatedAt: string;
  tenantName: string | null;
  charges: PropertyUnitCharge[];
}

export interface PropertyUnitsResponse {
  data: PropertyUnit[];
  pagination: {
    page: number;
    limit: number;
    totalCount: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPreviousPage: boolean;
  };
}

export interface PropertyTenant {
  tenantId: string;
  firstName: string;
  lastName: string;
  phone: string;
  unit: string;
  movedIn: string;
  monthlyRent: number;
  status: string;
}

export interface PropertyTenantsResponse {
  property: Pick<PropertyItem, 'id' | 'name' | 'addressLine1' | 'addressLine2' | 'city' | 'state' | 'postalCode' | 'currency'>;
  activeCount: number;
  data: PropertyTenant[];
  pagination: {
    page: number;
    limit: number;
    totalCount: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPreviousPage: boolean;
  };
}

export interface UpdatePropertyCharge {
  name?: string;
  description?: string | null;
  amount?: string;
  isActive?: boolean;
}

export type UnitBillingFrequency = 'MONTHLY' | 'QUARTERLY' | 'BI_ANNUALLY' | 'ANNUALLY';
export type UnitStatus = 'AVAILABLE' | 'NOTICE' | 'MAINTENANCE' | 'UNAVAILABLE' | 'OCCUPIED' | 'ARCHIVED';

export interface CreatePropertyUnitRequest {
  propertyId: string;
  unitNumber: string;
  bedroomCount: number;
  status: UnitStatus;
  propertyUseType: propertyUseType;
  marketRent: number;
  billingFrequency: UnitBillingFrequency;
  propertyCharges: Array<{
    propertyChargeId: string;
    amount: number;
  }>;
}

export interface UpdatePropertyUnitRequest {
  propertyId: string;
  unitNumber: string;
  bedroomCount: number;
  status: string;
  propertyUseType: propertyUseType;
  marketRent: number;
  billingFrequency: UnitBillingFrequency;
  propertyChargeIds: string[];
  propertyCharges: Array<{
    propertyChargeId: string;
    amount: number;
  }>;
}
