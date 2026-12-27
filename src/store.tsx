import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { nameFromEmail, nowStamp, ymd } from './format'
import { loadLocal } from './local'
import { deleteStoredMedia, prepareMedia, saveStoredMedia } from './mediaFiles'
import { commissionFor } from './money'
import { acceptInvite, createInvite, loadAccess, loadLab, onSyncError, pullSalon, refreshSalon, removeMember, renameMe, requestPasswordReset, revokeInvite, saveSalonProfile, schedulePush, signInWithPassword, signOutRemote, signUpWithPassword, updateOwnPassword, watchAuth } from './remote'
import { accessOf, READ_ONLY_MESSAGE } from './trial'
import { blankState, freshId, guestState, seedState } from './seed'
import { supabaseConfig } from './supabase'
import type { Appointment, CheckoutRequest, Client, CrmSettings, DocTemplate, GiftCard, Loyalty, MediaItem, MediaOwner, Outreach, PayMethod, Product, Sale, Service, SignedDoc, Staff, StaffPrice, State, WaitEntry } from './types'

const KEY = 'frexa.v1'

type Store = State & {
  checkout: CheckoutRequest | null
  openCheckout: (req: CheckoutRequest) => void
  closeCheckout: () => void
  login: (email: string, name: string) => void
  logout: () => void
  setSessionName: (name: string) => void
  invitePerson: (email: string, role: 'partner' | 'employee') => Promise<string | null>
  revokeInvite: (id: string) => Promise<string | null>
  removeAccess: (userId: string) => Promise<string | null>
  acceptPending: () => Promise<string | null>
  setBusiness: (patch: Partial<State['business']>) => void
  addStaff: (input: Omit<Staff, 'id'>) => void
  updateStaff: (id: string, patch: Partial<Staff>) => void
  addService: (input: Omit<Service, 'id'>) => void
  updateService: (id: string, patch: Partial<Service>) => void
  deleteService: (id: string) => void
  addProduct: (input: Omit<Product, 'id'>) => void
  updateProduct: (id: string, patch: Partial<Product>) => void
  deleteProduct: (id: string) => void
  addClient: (input: Omit<Client, 'id' | 'createdAt'>) => Client
  updateClient: (id: string, patch: Partial<Client>) => void
  deleteClient: (id: string) => void
  addAppointment: (input: Omit<Appointment, 'id'>) => Appointment
  updateAppointment: (id: string, patch: Partial<Appointment>) => void
  deleteAppointment: (id: string) => void
  addMedia: (ownerKind: MediaOwner, ownerId: string, file: File) => Promise<string | null>
  removeMedia: (id: string) => Promise<string | null>
  addSale: (
    input: Pick<Sale, 'appointmentId' | 'clientId' | 'clientName' | 'staffId' | 'items' | 'tip' | 'discount' | 'method'> & {
      pointsUsed?: number
      creditUsed?: number
      giftCardId?: string | null
      giftUsed?: number
      completeAppointment?: boolean
    },
  ) => Sale
  addTemplate: (input: Omit<DocTemplate, 'id'>) => DocTemplate
  updateTemplate: (id: string, patch: Partial<Omit<DocTemplate, 'id'>>) => void
  deleteTemplate: (id: string) => void
  addDocument: (input: Omit<SignedDoc, 'id' | 'createdAt' | 'signedAt'>) => SignedDoc
  updateDocument: (id: string, patch: Partial<Omit<SignedDoc, 'id'>>) => void
  deleteDocument: (id: string) => void
  setCrm: (patch: Partial<CrmSettings>) => void
  setLoyalty: (patch: Partial<Loyalty>) => void
  addWait: (input: Omit<WaitEntry, 'id' | 'createdAt'>) => WaitEntry
  removeWait: (id: string) => void
  setStaffPrices: (staffId: string, prices: StaffPrice[]) => void
  issueGiftCard: (input: { value: number; code: string; method: PayMethod; staffId: string; clientId: string | null; clientName: string }) => GiftCard | null
  addCredit: (input: { clientId: string; clientName: string; amount: number; method: PayMethod; staffId: string }) => Sale | null
  refundSale: (id: string, reason: string) => void
  markReached: (input: Omit<Outreach, 'id' | 'at'>) => void
  restoreDemo: () => void
  startBlank: () => void
  usingSupabase: boolean
  ready: boolean
  syncError: string
  supabaseUrl: string | null
  mustSetPassword: boolean
  readOnly: boolean
  lab: boolean
  noSalon: boolean
  labWhatsapp: string
  signInWithPassword: (email: string, password: string) => Promise<string | null>
  signUpWithPassword: (email: string, password: string, trialCode?: string) => Promise<{ error: string | null; needsEmailConfirm: boolean }>
  requestPasswordReset: (email: string) => Promise<string | null>
  setPassword: (password: string) => Promise<string | null>
  changePassword: (current: string, next: string) => Promise<string | null>
  saveProfile: (patch: { name: string; city: string; contactWhatsapp: string; slug: string }) => Promise<string | null>
}

const Ctx = createContext<Store | null>(null)

export function StoreProvider({ children }: { children: ReactNode }) {
  const usingSupabase = supabaseConfig() !== null
  const [state, setState] = useState<State>(() => (usingSupabase ? guestState() : loadLocal()))
  const [checkout, setCheckout] = useState<CheckoutRequest | null>(null)
  const [ready, setReady] = useState(!usingSupabase)
  const [syncError, setSyncError] = useState('')
  const [mustSetPassword, setMustSetPassword] = useState(false)
  const [lab, setLab] = useState(false)
  const [noSalon, setNoSalon] = useState(false)
  const [labWhatsapp, setLabWhatsapp] = useState('')

  const update = useCallback((recipe: (prev: State) => State) => {
    setState((prev) => {
      const next = recipe(prev)
      const locked = supabaseConfig() !== null && !accessOf(prev.business, true).canWrite
      if (locked) {
        const { session: previousSession, ...previousBody } = prev
        const { session: nextSession, ...nextBody } = next
        const bodySame = JSON.stringify(previousBody) === JSON.stringify(nextBody)
        const loggingOut = Boolean(previousSession) && !nextSession && bodySame
        const untouched = bodySame && previousSession?.email === nextSession?.email && previousSession?.name === nextSession?.name
        if (!loggingOut && !untouched) {
          queueMicrotask(() => setSyncError(READ_ONLY_MESSAGE))
          return prev
        }
      }
      if (supabaseConfig()) {
        if (next.session) schedulePush(next)
      } else {
        localStorage.setItem(KEY, JSON.stringify(next))
      }
      return next
    })
  }, [])

  useEffect(() => {
    if (supabaseConfig()) return
    localStorage.setItem(KEY, JSON.stringify(state))
  }, [state])

  useEffect(() => {
    onSyncError(setSyncError)
  }, [])

  useEffect(() => {
    if (!supabaseConfig()) return
    return watchAuth((user, event) => {
      if (event === 'PASSWORD_RECOVERY') setMustSetPassword(true)
      void (async () => {
        try {
          if (!user) {
            setState(guestState())
            setNoSalon(false)
            setLab(false)
            setLabWhatsapp('')
            setSyncError('')
          } else {
            const next = await pullSalon(user.id, user.email, user.name || nameFromEmail(user.email))
            const who = await loadLab()
            setState(next.state)
            setNoSalon(next.noSalon)
            setLab(who.lab)
            setLabWhatsapp(who.whatsapp)
            setSyncError('')
          }
        } catch (error) {
          setSyncError(error instanceof Error ? error.message : 'Não consegui falar com o Supabase')
        } finally {
          setReady(true)
        }
      })()
    })
  }, [])

  const api = useMemo<Store>(() => {
    return {
      ...state,
      checkout,
      openCheckout: (req) => setCheckout(req),
      closeCheckout: () => setCheckout(null),
      login: (email, name) => update((prev) => ({ ...prev, session: { email, name } })),
      logout: () => {
        if (supabaseConfig()) void signOutRemote()
        setMustSetPassword(false)
        update((prev) => ({ ...prev, session: null }))
      },
      setSessionName: (name) => {
        update((prev) => (prev.session ? { ...prev, session: { ...prev.session, name } } : prev))
        if (supabaseConfig()) void renameMe(name)
      },
      invitePerson: async (email, role) => {
        const message = await createInvite(email, role)
        if (message) return message
        const access = await loadAccess()
        setState((prev) => ({ ...prev, ...access }))
        return null
      },
      revokeInvite: async (id) => {
        const message = await revokeInvite(id)
        if (message) return message
        const access = await loadAccess()
        setState((prev) => ({ ...prev, ...access }))
        return null
      },
      removeAccess: async (userId) => {
        const message = await removeMember(userId)
        if (message) return message
        const access = await loadAccess()
        setState((prev) => ({ ...prev, ...access }))
        return null
      },
      acceptPending: async () => {
        const current = state.pendingInvite
        const session = state.session
        if (!current || !session) return 'Não há convite pendente.'
        const message = await acceptInvite(current.id)
        if (message) return message
        setState(await refreshSalon(session.email, session.name))
        return null
      },
      setBusiness: (patch) => update((prev) => ({ ...prev, business: { ...prev.business, ...patch } })),
      addMedia: async (ownerKind, ownerId, file) => {
        if (usingSupabase && !accessOf(state.business, true).canWrite) return READ_ONLY_MESSAGE
        try {
          const prepared = await prepareMedia(file)
          const id = freshId()
          await saveStoredMedia(id, prepared.blob, prepared.mime)
          const item: MediaItem = {
            id,
            ownerKind,
            ownerId,
            kind: prepared.kind,
            name: prepared.name,
            mime: prepared.mime,
            createdAt: nowStamp(),
          }
          update((prev) => ({ ...prev, media: [item, ...prev.media] }))
          return null
        } catch (error) {
          return error instanceof Error ? error.message : 'Não consegui guardar o arquivo.'
        }
      },
      removeMedia: async (id) => {
        if (usingSupabase && !accessOf(state.business, true).canWrite) return READ_ONLY_MESSAGE
        try {
          await deleteStoredMedia(id)
        } catch (error) {
          return error instanceof Error ? error.message : 'Não consegui remover o arquivo.'
        }
        update((prev) => ({ ...prev, media: prev.media.filter((item) => item.id !== id) }))
        return null
      },
      addStaff: (input) => update((prev) => ({ ...prev, staff: [...prev.staff, { ...input, id: freshId() }] })),
      updateStaff: (id, patch) =>
        update((prev) => ({ ...prev, staff: prev.staff.map((person) => (person.id === id ? { ...person, ...patch } : person)) })),
      addService: (input) => update((prev) => ({ ...prev, services: [...prev.services, { ...input, id: freshId() }] })),
      updateService: (id, patch) =>
        update((prev) => ({
          ...prev,
          services: prev.services.map((service) => (service.id === id ? { ...service, ...patch } : service)),
        })),
      deleteService: (id) => {
        if (state.appointments.some((appt) => appt.serviceId === id)) return
        for (const item of state.media) {
          if (item.ownerKind === 'service' && item.ownerId === id) void deleteStoredMedia(item.id)
        }
        update((prev) => {
          if (prev.appointments.some((appt) => appt.serviceId === id)) return prev
          return {
            ...prev,
            services: prev.services.filter((service) => service.id !== id),
            media: prev.media.filter((item) => item.ownerKind !== 'service' || item.ownerId !== id),
          }
        })
      },
      addProduct: (input) => update((prev) => ({ ...prev, products: [...prev.products, { ...input, id: freshId() }] })),
      updateProduct: (id, patch) =>
        update((prev) => ({
          ...prev,
          products: prev.products.map((product) => (product.id === id ? { ...product, ...patch } : product)),
        })),
      deleteProduct: (id) => {
        for (const item of state.media) {
          if (item.ownerKind === 'product' && item.ownerId === id) void deleteStoredMedia(item.id)
        }
        update((prev) => ({
          ...prev,
          products: prev.products.filter((product) => product.id !== id),
          media: prev.media.filter((item) => item.ownerKind !== 'product' || item.ownerId !== id),
        }))
      },
      addClient: (input) => {
        const client: Client = { ...input, id: freshId(), createdAt: ymd(new Date()) }
        update((prev) => ({
          ...prev,
          clients: [...prev.clients, client].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
        }))
        return client
      },
      updateClient: (id, patch) =>
        update((prev) => ({
          ...prev,
          clients: prev.clients.map((client) => (client.id === id ? { ...client, ...patch } : client)),
          appointments: patch.name
            ? prev.appointments.map((appt) => (appt.clientId === id ? { ...appt, clientName: patch.name! } : appt))
            : prev.appointments,
          sales: patch.name
            ? prev.sales.map((sale) => (sale.clientId === id ? { ...sale, clientName: patch.name! } : sale))
            : prev.sales,
          documents: patch.name
            ? prev.documents.map((doc) => (doc.clientId === id ? { ...doc, clientName: patch.name! } : doc))
            : prev.documents,
        })),
      deleteClient: (id) => {
        for (const item of state.media) {
          if (item.ownerKind === 'client' && item.ownerId === id) void deleteStoredMedia(item.id)
        }
        update((prev) => ({
          ...prev,
          clients: prev.clients.filter((client) => client.id !== id),
          media: prev.media.filter((item) => item.ownerKind !== 'client' || item.ownerId !== id),
        }))
      },
      addAppointment: (input) => {
        const appt: Appointment = { ...input, id: freshId() }
        update((prev) => ({ ...prev, appointments: [...prev.appointments, appt] }))
        return appt
      },
      updateAppointment: (id, patch) =>
        update((prev) => ({
          ...prev,
          appointments: prev.appointments.map((appt) => (appt.id === id ? { ...appt, ...patch } : appt)),
        })),
      deleteAppointment: (id) => {
        for (const item of state.media) {
          if (item.ownerKind === 'appointment' && item.ownerId === id) void deleteStoredMedia(item.id)
        }
        update((prev) => ({
          ...prev,
          appointments: prev.appointments.filter((appt) => appt.id !== id),
          media: prev.media.filter((item) => item.ownerKind !== 'appointment' || item.ownerId !== id),
        }))
      },
      addSale: (input) => {
        const sub = input.items.reduce((sum, item) => sum + item.price * item.qty, 0)
        const spend = Math.max(1, state.loyalty.spendPerPoint || 1)
        const payer = input.clientId ? state.clients.find((item) => item.id === input.clientId) : undefined
        const asked = Math.max(0, Math.floor(input.pointsUsed ?? 0))
        const pointsUsed = state.loyalty.enabled && payer ? Math.min(payer.points || 0, asked) : 0
        const creditUsed = payer ? Math.min(payer.credit || 0, Math.max(0, input.creditUsed ?? 0)) : 0
        const card = input.giftCardId ? state.giftCards.find((item) => item.id === input.giftCardId) : undefined
        const giftUsed = card ? Math.min(card.balance, Math.max(0, input.giftUsed ?? 0)) : 0
        const loadsCredit = input.items.some((item) => item.kind === 'credit')
        const earned = state.loyalty.enabled && payer && !loadsCredit ? Math.floor(Math.max(0, sub - input.discount - creditUsed - giftUsed) / spend) : 0
        const sale: Sale = {
          id: freshId(),
          appointmentId: input.appointmentId,
          clientId: input.clientId,
          clientName: input.clientName,
          staffId: input.staffId,
          items: input.items,
          tip: input.tip,
          discount: input.discount,
          method: input.method,
          pointsUsed,
          pointsEarned: earned,
          creditUsed,
          giftCardId: card?.id ?? null,
          giftUsed,
          commission: commissionFor(state.staff.find((person) => person.id === input.staffId), input.items, input.discount),
          refundedAt: '',
          refundReason: '',
          total: Math.max(0, sub - input.discount - creditUsed - giftUsed + input.tip),
          createdAt: nowStamp(),
        }
        update((prev) => ({
          ...prev,
          sales: [sale, ...prev.sales],
          clients: input.clientId
            ? prev.clients.map((client) =>
                client.id === input.clientId
                  ? {
                      ...client,
                      points: Math.max(0, (client.points || 0) - pointsUsed + earned),
                      credit: Math.max(0, (client.credit || 0) - creditUsed),
                    }
                  : client,
              )
            : prev.clients,
          giftCards: card
            ? prev.giftCards.map((item) => (item.id === card.id ? { ...item, balance: Math.max(0, item.balance - giftUsed) } : item))
            : prev.giftCards,
          products: prev.products.map((product) => {
            const taken = input.items
              .filter((item) => item.productId === product.id)
              .reduce((sum, item) => sum + item.qty, 0)
            return taken ? { ...product, stock: Math.max(0, product.stock - taken) } : product
          }),
          appointments:
            input.completeAppointment && input.appointmentId
              ? prev.appointments.map((appt) =>
                  appt.id === input.appointmentId ? { ...appt, status: 'completed' } : appt,
                )
              : prev.appointments,
        }))
        return sale
      },
      setStaffPrices: (staffId, prices) =>
        update((prev) => ({
          ...prev,
          staffPrices: [...prev.staffPrices.filter((item) => item.staffId !== staffId), ...prices],
        })),
      issueGiftCard: (input) => {
        const value = Math.round(Math.max(0, input.value) * 100) / 100
        if (value <= 0) return null
        const code = (input.code.trim().toUpperCase() || freshId().slice(0, 6)).replace(/\s+/g, '')
        if (state.giftCards.some((card) => card.code.toUpperCase() === code)) return null
        const card: GiftCard = {
          id: freshId(),
          code,
          initial: value,
          balance: value,
          clientId: input.clientId,
          createdAt: nowStamp(),
        }
        const sale: Sale = {
          id: freshId(),
          appointmentId: null,
          clientId: input.clientId,
          clientName: input.clientName || 'Vale presente',
          staffId: input.staffId,
          items: [{ name: `Vale ${code}`, qty: 1, price: value, kind: 'gift' }],
          tip: 0,
          discount: 0,
          method: input.method,
          total: value,
          pointsUsed: 0,
          pointsEarned: 0,
          creditUsed: 0,
          giftCardId: card.id,
          giftUsed: 0,
          commission: 0,
          refundedAt: '',
          refundReason: '',
          createdAt: nowStamp(),
        }
        update((prev) => ({ ...prev, giftCards: [card, ...prev.giftCards], sales: [sale, ...prev.sales] }))
        return card
      },
      addCredit: (input) => {
        const amount = Math.round(Math.max(0, input.amount) * 100) / 100
        if (amount <= 0 || !input.clientId) return null
        const sale: Sale = {
          id: freshId(),
          appointmentId: null,
          clientId: input.clientId,
          clientName: input.clientName,
          staffId: input.staffId,
          items: [{ name: 'Crédito em conta', qty: 1, price: amount, kind: 'credit' }],
          tip: 0,
          discount: 0,
          method: input.method,
          total: amount,
          pointsUsed: 0,
          pointsEarned: 0,
          creditUsed: 0,
          giftCardId: null,
          giftUsed: 0,
          commission: 0,
          refundedAt: '',
          refundReason: '',
          createdAt: nowStamp(),
        }
        update((prev) => ({
          ...prev,
          sales: [sale, ...prev.sales],
          clients: prev.clients.map((client) =>
            client.id === input.clientId ? { ...client, credit: (client.credit || 0) + amount } : client,
          ),
        }))
        return sale
      },
      refundSale: (id, reason) =>
        update((prev) => {
          const sale = prev.sales.find((item) => item.id === id)
          if (!sale || sale.refundedAt) return prev
          const creditLoad = sale.items.filter((item) => item.kind === 'credit').reduce((sum, item) => sum + item.price * item.qty, 0)
          return {
            ...prev,
            sales: prev.sales.map((item) =>
              item.id === id ? { ...item, refundedAt: nowStamp(), refundReason: reason.trim() || 'Estorno' } : item,
            ),
            products: prev.products.map((product) => {
              const taken = sale.items.filter((item) => item.productId === product.id).reduce((sum, item) => sum + item.qty, 0)
              return taken ? { ...product, stock: product.stock + taken } : product
            }),
            clients: sale.clientId
              ? prev.clients.map((client) =>
                  client.id === sale.clientId
                    ? {
                        ...client,
                        points: Math.max(0, (client.points || 0) + (sale.pointsUsed || 0) - (sale.pointsEarned || 0)),
                        credit: Math.max(0, (client.credit || 0) + (sale.creditUsed || 0) - creditLoad),
                      }
                    : client,
                )
              : prev.clients,
            giftCards: prev.giftCards.map((card) => {
              if (card.id !== sale.giftCardId) return card
              if (sale.items.some((item) => item.kind === 'gift')) return { ...card, balance: 0 }
              return { ...card, balance: card.balance + (sale.giftUsed || 0) }
            }),
          }
        }),
      addTemplate: (input) => {
        const template: DocTemplate = { ...input, id: freshId() }
        update((prev) => ({ ...prev, templates: [...prev.templates, template] }))
        return template
      },
      updateTemplate: (id, patch) =>
        update((prev) => ({
          ...prev,
          templates: prev.templates.map((item) => (item.id === id ? { ...item, ...patch } : item)),
        })),
      deleteTemplate: (id) =>
        update((prev) => ({ ...prev, templates: prev.templates.filter((item) => item.id !== id) })),
      addDocument: (input) => {
        const stamp = nowStamp()
        const doc: SignedDoc = { ...input, id: freshId(), createdAt: stamp, signedAt: stamp }
        update((prev) => ({ ...prev, documents: [doc, ...prev.documents] }))
        return doc
      },
      updateDocument: (id, patch) =>
        update((prev) => ({
          ...prev,
          documents: prev.documents.map((doc) => (doc.id === id ? { ...doc, ...patch } : doc)),
        })),
      deleteDocument: (id) =>
        update((prev) => ({ ...prev, documents: prev.documents.filter((doc) => doc.id !== id) })),
      setCrm: (patch) => update((prev) => ({ ...prev, crm: { ...prev.crm, ...patch } })),
      setLoyalty: (patch) =>
        update((prev) => {
          const next = { ...prev.loyalty, ...patch }
          return {
            ...prev,
            loyalty: {
              ...next,
              spendPerPoint: Math.max(1, Math.round(next.spendPerPoint || 1)),
              pointsPerReal: Math.max(1, Math.round(next.pointsPerReal || 1)),
            },
          }
        }),
      addWait: (input) => {
        const row: WaitEntry = { ...input, id: freshId(), createdAt: nowStamp() }
        update((prev) => ({ ...prev, waitlist: [row, ...prev.waitlist] }))
        return row
      },
      removeWait: (id) => update((prev) => ({ ...prev, waitlist: prev.waitlist.filter((item) => item.id !== id) })),
      markReached: (input) => {
        const row: Outreach = { ...input, id: freshId(), at: nowStamp() }
        update((prev) =>
          prev.outreach.some((item) => item.ref === row.ref) ? prev : { ...prev, outreach: [row, ...prev.outreach] },
        )
      },
      restoreDemo: () => update((prev) => ({ ...seedState(), session: prev.session })),
      startBlank: () =>
        update((prev) => blankState(prev.session ?? { email: 'voce@studioevo.local', name: 'Você' })),
      usingSupabase,
      ready,
      syncError,
      supabaseUrl: supabaseConfig()?.url ?? null,
      mustSetPassword,
      signInWithPassword: (email, password) => signInWithPassword(email, password),
      readOnly: usingSupabase && !accessOf(state.business, true).canWrite,
      lab,
      noSalon,
      labWhatsapp,
      signUpWithPassword: (email, password, trialCode = '') => signUpWithPassword(email, password, trialCode),
      saveProfile: async (patch) => {
        if (usingSupabase && !accessOf(state.business, true).canWrite) return READ_ONLY_MESSAGE
        const message = await saveSalonProfile(patch)
        if (message) return message
        setState((prev) => {
          const next = { ...prev, business: { ...prev.business, ...patch, slug: patch.slug.trim().toLowerCase() } }
          if (supabaseConfig() && next.session) schedulePush(next)
          return next
        })
        return null
      },
      requestPasswordReset: (email) => requestPasswordReset(email),
      setPassword: async (password) => {
        const message = await updateOwnPassword(password)
        if (!message) setMustSetPassword(false)
        return message
      },
      changePassword: (current, next) => updateOwnPassword(next, current),
    }
  }, [state, checkout, update, usingSupabase, ready, syncError, mustSetPassword, lab, noSalon, labWhatsapp])

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>
}

export function useStore() {
  const value = useContext(Ctx)
  if (!value) throw new Error('Store ausente')
  return value
}
