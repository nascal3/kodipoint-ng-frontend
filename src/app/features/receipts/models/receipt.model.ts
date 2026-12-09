export type ReceiptPaymentStatus = 'PENDING' | 'SUCCESSFUL' | 'REVERSED' | 'FAILED';

export type ReceiptPaymentMethod =
  | 'CASH'
  | 'BANK_TRANSFER'
  | 'MPESA'
  | 'CARD'
  | 'CHEQUE'
  | 'OTHER';

export type InvoiceStatus =
  | 'DRAFT'
  | 'ISSUED'
  | 'PARTIALLY_PAID'
  | 'PAID'
  | 'OVERDUE'
  | 'CANCELLED';

export type IdentificationDoc = 'NATIONAL_ID' | 'PASSPORT';

export type TenancyStatus = 'ACTIVE' | 'NOTICE' | 'ENDED';

export type PropertyUseType = 'RESIDENTIAL' | 'COMMERCIAL' | 'MIXED';

export type PropertyUnitStatus =
  | 'AVAILABLE'
  | 'NOTICE'
  | 'OCCUPIED'
  | 'MAINTENANCE'
  | 'UNAVAILABLE'
  | 'ARCHIVED';

export type BillingFrequency = 'MONTHLY' | 'QUARTERLY' | 'BI_ANNUALLY' | 'ANNUALLY';

export type PropertyStatus = 'ACTIVE' | 'INACTIVE' | 'MAINTENANCE' | 'ARCHIVED';

export interface ReceiptPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export interface ReceiptAllocationApiItem {
  id: string;
  managerId: string;
  paymentId: string;
  invoiceId: string;
  amount: string;
  kind: string;
  allocatedAt: string;
  notes: string | null;
  createdAt: string;
}

export interface ReceiptPayment {
  id: string;
  managerId: string;
  propertyId: string;
  invoiceId: string;
  tenantId: string;
  paymentDate: string;
  amount: string;
  paymentMethod: ReceiptPaymentMethod;
  referenceNumber: string | null;
  notes: string | null;
  smsSent: string | null;
  emailSent: string | null;
  status: ReceiptPaymentStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ReceiptInvoice {
  id: string;
  managerId: string;
  propertyId: string;
  tenancyId: string;
  tenantId: string;
  invoiceNumber: string;
  issueDate: string;
  dueDate: string;
  subtotal: string;
  totalAmount: string;
  amountPaid: string;
  balanceDue: string;
  status: InvoiceStatus;
  notes: string | null;
  smsSent: string | null;
  emailSend: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ReceiptTenant {
  id: string;
  managerId: string;
  firstName: string;
  lastName: string;
  email: string;
  identificationDoc: IdentificationDoc;
  identificationDocNumber: string;
  phone: string;
  address: string | null;
  emergencyContactName: string;
  emergencyContactPhone: string;
  emergencyContactRelationship: string;
  createdAt: string;
  updatedAt: string;
}

export interface ReceiptTenancy {
  id: string;
  managerId: string;
  propertyId: string;
  propertyUnit: string;
  propertyUnitId: string;
  tenantId: string;
  startDate: string;
  endDate: string | null;
  status: TenancyStatus;
  notes: string | null;
  assignedAt: string;
  unassignedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ReceiptPropertyUnit {
  id: string;
  managerId: string;
  propertyId: string;
  propertyUseType: PropertyUseType;
  unitNumber: string;
  stub: string;
  bedroomCount: number;
  status: PropertyUnitStatus;
  marketRent: string;
  billingFrequency: BillingFrequency;
  createdAt: string;
  updatedAt: string;
}

export interface ReceiptProperty {
  id: string;
  managerId: string;
  name: string;
  stub: string;
  propertyUseType: PropertyUseType;
  addressLine1: string;
  addressLine2: string | null;
  city: string;
  state: string | null;
  postalCode: string | null;
  countryId: string;
  description: string | null;
  currency: string;
  unitCount: number;
  status: PropertyStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ReceiptApiItem {
  id: string;
  managerId: string;
  paymentId: string;
  paymentAllocationId: string | null;
  amount: string | null;
  receiptNumber: string;
  issuedAt: string;
  notes: string | null;
  smsSent: string | null;
  emailSend: string | null;
  createdAt: string;
  payment: ReceiptPayment;
  paymentAllocation: ReceiptAllocationApiItem | null;
  invoice: ReceiptInvoice;
  tenant: ReceiptTenant;
  property: ReceiptProperty;
  tenancy: ReceiptTenancy;
  propertyUnit: ReceiptPropertyUnit;
  allocations: ReceiptAllocationApiItem[];
}

export interface ReceiptListResponse {
  data: ReceiptApiItem[];
  pagination: ReceiptPagination;
}

export interface ReceiptQueryParams {
  fromDate?: string;
  toDate?: string;
  search?: string;
  invoiceId?: string;
  page?: number;
  limit?: number;
}

export type ReceiptDeliveryChannel = 'EMAIL' | 'SMS';

export interface BulkSendReceiptsResponse {
  message: string;
  total: number;
  successful: number;
  failed: number;
  results: Array<{
    receiptId: string;
    channels: Partial<Record<ReceiptDeliveryChannel, string>>;
  }>;
  errors: Array<{
    index: number;
    receiptId: string;
    error: string;
  }>;
}

export interface ReceiptAllocation {
  description: string;
  amount: number;
}

export interface Receipt {
  id: string;
  receiptNumber: string;
  tenant: string;
  initials: string;
  unit: string;
  property: string;
  channel: string;
  transactionReference: string;
  timestamp: string;
  amount: number;
  allocationStatus: 'allocated' | 'partial';
  outstandingBalance: number;
  invoiceNumber: string;
  allocations: ReceiptAllocation[];
  unallocatedBalance: number;
  email: string;
  phone: string;
  emailSent: boolean;
  smsSent: boolean;
}
