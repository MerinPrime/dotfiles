import AstalNotifd from "gi://AstalNotifd"
import GLib from "gi://GLib"
import { createState } from "gnim"

export interface PopupNotification {
  id: number
  notif: AstalNotifd.Notification
  value: number | null
  syncTag: string | null
  timerSourceId?: number
}

const notifd = AstalNotifd.get_default()
const [popupList, setPopupList] = createState<PopupNotification[]>([])

export const notifications = popupList

function dismissPopup(id: number) {
  const current = popupList()
  const item = current.find((n) => n.id === id)
  if (item?.timerSourceId) {
    try {
      GLib.source_remove(item.timerSourceId)
    } catch {}
  }
  setPopupList(current.filter((n) => n.id !== id))
}

notifd.connect("notified", (_, id: number) => {
  const notif = notifd.get_notification(id)
  if (!notif) return

  let value: number | null = null
  try {
    const v = notif.get_hint("value")?.unpack()
    if (typeof v === "number") value = Math.max(0, Math.min(100, v))
  } catch {}

  let syncTag: string | null = null
  try {
    const s = notif.get_hint("x-canonical-private-synchronous")?.unpack()
    if (typeof s === "string") syncTag = s
  } catch {}

  const current = popupList()

  const existingIdx = current.findIndex(
    (n) => (syncTag && n.syncTag === syncTag) || n.id === id
  )

  if (existingIdx >= 0) {
    const old = current[existingIdx]
    if (old.timerSourceId) {
      try {
        GLib.source_remove(old.timerSourceId)
      } catch {}
    }
  }

  const timeoutMs =
    notif.expire_timeout > 0
      ? notif.expire_timeout
      : syncTag === "volume"
      ? 1500
      : 5000

  const timerSourceId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, timeoutMs, () => {
    dismissPopup(id)
    return false
  })

  const popupItem: PopupNotification = {
    id,
    notif,
    value,
    syncTag,
    timerSourceId,
  }

  if (existingIdx >= 0) {
    const updated = [...current]
    updated[existingIdx] = popupItem
    setPopupList(updated)
  } else {
    const nextList = [popupItem, ...current].slice(0, 5)
    setPopupList(nextList)
  }
})

notifd.connect("resolved", (_, id: number) => {
  dismissPopup(id)
})

export function dismissNotification(id: number) {
  dismissPopup(id)
  try {
    const notif = notifd.get_notification(id)
    notif?.dismiss()
  } catch {}
}

export function activateNotification(id: number) {
  try {
    const notif = notifd.get_notification(id)
    if (notif) {
      const actions = notif.get_actions?.() || []
      const hasDefault = actions.some((a: any) => a.id === "default")
      if (hasDefault) {
        notif.invoke("default")
      } else if (actions.length > 0) {
        notif.invoke(actions[0].id)
      } else {
        try {
          notif.invoke("default")
        } catch {}
      }
    }
  } catch {}
  dismissPopup(id)
}

export function invokeAction(id: number, actionId: string) {
  try {
    const notif = notifd.get_notification(id)
    notif?.invoke(actionId)
  } catch {}
  dismissPopup(id)
}
