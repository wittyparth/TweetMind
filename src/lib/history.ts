import { getStorageValue, setStorageValue } from './storage'

export type HistoryItemType = 'reply' | 'quote' | 'viral' | 'thread'

export type HistoryItem = {
  id: string
  type: HistoryItemType
  text: string
  angle: string
  sourceText: string
  createdAt: string
}

const HISTORY_KEY = 'generation_history'
const MAX_HISTORY = 50

export async function getHistory(): Promise<HistoryItem[]> {
  return getStorageValue<HistoryItem[]>(HISTORY_KEY, [])
}

export async function addHistoryItem(
  item: Omit<HistoryItem, 'id' | 'createdAt'>,
): Promise<void> {
  const current = await getHistory()
  const next: HistoryItem = {
    ...item,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: new Date().toISOString(),
  }
  // Prepend, keep only MAX_HISTORY
  const updated = [next, ...current].slice(0, MAX_HISTORY)
  await setStorageValue(HISTORY_KEY, updated)
}

export async function clearHistory(): Promise<void> {
  await setStorageValue(HISTORY_KEY, [])
}

export async function deleteHistoryItem(id: string): Promise<void> {
  const current = await getHistory()
  await setStorageValue(HISTORY_KEY, current.filter((item) => item.id !== id))
}

export function formatRelativeTime(isoString: string): string {
  const diff = Date.now() - new Date(isoString).getTime()
  const mins = Math.floor(diff / 60_000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  const days = Math.floor(hrs / 24)
  return `${days}d ago`
}
