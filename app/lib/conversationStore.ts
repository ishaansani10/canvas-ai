export type StoredMessage = {
  role: 'user' | 'assistant'
  content: string
  timestamp: string
}

export type Conversation = {
  id: string
  title: string
  createdAt: string
  updatedAt: string
  messages: StoredMessage[]
}

type Store = Record<string, Conversation[]>

const KEY = 'canvas_amigo_chats'
const OLD_KEY = 'canvas_ai_chats'
const MAX_PER_COURSE = 30
const MAX_MESSAGES = 50

function load(): Store {
  try {
    // One-time migration from old key
    const old = localStorage.getItem(OLD_KEY)
    if (old && !localStorage.getItem(KEY)) {
      localStorage.setItem(KEY, old)
      localStorage.removeItem(OLD_KEY)
    }
    const raw = localStorage.getItem(KEY)
    return raw ? (JSON.parse(raw) as Store) : {}
  } catch {
    return {}
  }
}

function persist(store: Store): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(store))
  } catch (e) {
    if (e instanceof DOMException && e.name === 'QuotaExceededError') {
      const entries = Object.entries(store)
      if (!entries.length) return
      const [heaviestKey] = [...entries].sort((a, b) => b[1].length - a[1].length)[0]
      const sorted = [...store[heaviestKey]].sort(
        (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
      )
      store[heaviestKey] = sorted.slice(0, Math.max(sorted.length - 5, 1))
      try {
        localStorage.setItem(KEY, JSON.stringify(store))
      } catch { /* give up */ }
    }
  }
}

export function getConversations(courseKey: string): Conversation[] {
  const store = load()
  return [...(store[courseKey] ?? [])].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  )
}

export function createConversation(courseKey: string): Conversation {
  const store = load()
  const conv: Conversation = {
    id: crypto.randomUUID(),
    title: 'New conversation',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    messages: [],
  }
  const existing = [...(store[courseKey] ?? [])].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  )
  store[courseKey] = [conv, ...existing.slice(0, MAX_PER_COURSE - 1)]
  persist(store)
  return conv
}

export function storeMessages(courseKey: string, convId: string, messages: StoredMessage[]): void {
  const store = load()
  const convs = store[courseKey] ?? []
  const idx = convs.findIndex((c) => c.id === convId)
  if (idx === -1) return
  let trimmed = [...messages]
  if (trimmed.length > MAX_MESSAGES) {
    trimmed = [trimmed[0], ...trimmed.slice(-(MAX_MESSAGES - 1))]
  }
  convs[idx] = { ...convs[idx], messages: trimmed, updatedAt: new Date().toISOString() }
  store[courseKey] = convs
  persist(store)
}

export function renameConversation(courseKey: string, convId: string, title: string): void {
  const store = load()
  const convs = store[courseKey] ?? []
  const idx = convs.findIndex((c) => c.id === convId)
  if (idx === -1) return
  convs[idx] = { ...convs[idx], title }
  store[courseKey] = convs
  persist(store)
}

export function deleteConversation(courseKey: string, convId: string): void {
  const store = load()
  const convs = store[courseKey] ?? []
  store[courseKey] = convs.filter((c) => c.id !== convId)
  persist(store)
}
