export type Status =
  | 'booked'
  | 'confirmed'
  | 'arrived'
  | 'in_service'
  | 'completed'
  | 'no_show'
  | 'cancelled'

export type PayMethod = 'pix' | 'dinheiro' | 'credito' | 'debito'

export type Staff = {
  id: string
  name: string
  role: string
  color: string
  email: string
  phone: string
  bookable: boolean
  workStart: string
  workEnd: string
  commissionPercent: number
}

export type Service = {
  id: string
  name: string
  category: string
  minutes: number
  price: number
  returnDays: number
}

export type StaffPrice = {
  staffId: string
  serviceId: string
  price: number
}

export type Product = {
  id: string
  name: string
  price: number
  stock: number
}

export type DocFieldKind = 'short' | 'long' | 'yesno' | 'date'

export type DocField = {
  id: string
  label: string
  kind: DocFieldKind
}

export type DocTemplate = {
  id: string
  name: string
  body: string
  fields: DocField[]
}

export type DocAnswer = {
  fieldId: string
  label: string
  value: string
}

export type SignedDoc = {
  id: string
  templateId: string
  templateName: string
  body: string
  clientId: string | null
  clientName: string
  appointmentId: string | null
  answers: DocAnswer[]
  signature: string
  createdAt: string
  signedAt: string
}

export type Client = {
  id: string
  name: string
  email: string
  phone: string
  notes: string
  birthday: string
  allergies: string
  points: number
  credit: number
  createdAt: string
}

export type CrmSettings = {
  birthdayEnabled: boolean
  birthdayLeadDays: number
  birthdayMessage: string
  followMessage: string
  lapsedEnabled: boolean
  lapsedDays: number
  lapsedMessage: string
  reminderEnabled: boolean
  reminderMessage: string
}

export type Loyalty = {
  enabled: boolean
  spendPerPoint: number
  pointsPerReal: number
}

export type WaitEntry = {
  id: string
  clientId: string | null
  clientName: string
  phone: string
  serviceId: string
  staffId: string
  date: string
  note: string
  createdAt: string
}

export type Outreach = {
  id: string
  clientId: string
  kind: 'birthday' | 'follow' | 'lapsed' | 'reminder'
  ref: string
  at: string
}

export type MediaOwner = 'client' | 'appointment' | 'service' | 'product'

export type MediaItem = {
  id: string
  ownerKind: MediaOwner
  ownerId: string
  kind: 'image' | 'video'
  name: string
  mime: string
  createdAt: string
}

export type Appointment = {
  id: string
  clientId: string | null
  clientName: string
  staffId: string
  serviceId: string
  date: string
  start: string
  status: Status
  notes: string
}

export type SaleItem = {
  name: string
  qty: number
  price: number
  kind: 'service' | 'product' | 'gift' | 'credit'
  productId?: string
}

export type Sale = {
  id: string
  appointmentId: string | null
  clientId: string | null
  clientName: string
  staffId: string
  items: SaleItem[]
  tip: number
  discount: number
  method: PayMethod
  total: number
  pointsUsed: number
  pointsEarned: number
  creditUsed: number
  giftCardId: string | null
  giftUsed: number
  commission: number
  refundedAt: string
  refundReason: string
  createdAt: string
}

export type GiftCard = {
  id: string
  code: string
  initial: number
  balance: number
  clientId: string | null
  createdAt: string
}

export type SalonStatus = 'trial' | 'active' | 'expired' | 'cancelled' | 'local'

export type Business = {
  name: string
  phone: string
  city: string
  openMin: number
  closeMin: number
  logo: string
  slug: string
  contactWhatsapp: string
  status: SalonStatus
  trialStartedAt: string | null
  trialEndsAt: string | null
  paidUntil: string | null
}

export type AccessRole = 'owner' | 'partner' | 'employee'

export type AccessPerson = {
  userId: string
  email: string
  name: string
  role: AccessRole
}

export type SalonInvite = {
  id: string
  email: string
  role: 'partner' | 'employee'
  createdAt: string
}

export type PendingInvite = {
  id: string
  businessName: string
  email: string
  role: 'partner' | 'employee'
  createdAt: string
}

export type Session = {
  email: string
  name: string
}

export type State = {
  version: number
  demo: boolean
  session: Session | null
  business: Business
  staff: Staff[]
  services: Service[]
  products: Product[]
  clients: Client[]
  appointments: Appointment[]
  sales: Sale[]
  templates: DocTemplate[]
  documents: SignedDoc[]
  crm: CrmSettings
  outreach: Outreach[]
  loyalty: Loyalty
  waitlist: WaitEntry[]
  staffPrices: StaffPrice[]
  giftCards: GiftCard[]
  members: AccessPerson[]
  invites: SalonInvite[]
  pendingInvite: PendingInvite | null
  media: MediaItem[]
}

export type CheckoutRequest = {
  clientId: string | null
  clientName: string
  staffId: string
  appointmentId: string | null
  lines: SaleItem[]
  completeAppointment: boolean
}

export type Draft =
  | {
      mode: 'create'
      date: string
      start: string
      staffId: string
      clientId?: string
      clientName?: string
      phone?: string
      serviceId?: string
      waitId?: string
    }
  | { mode: 'edit'; id: string }
