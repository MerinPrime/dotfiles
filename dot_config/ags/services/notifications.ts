import AstalNotifd from "gi://AstalNotifd"
import GLib from "gi://GLib"
import { createState } from "gnim"

export interface PopupNotification {
  id: number
  notif: AstalNotifd.Notification
  value: number | null
  syncTag: string | null
  timeoutMs: number
  remainingMs: number
  timerSourceId?: number
}

const notifd = AstalNotifd.get_default()
notifd.ignore_timeout = true
const [popupList, setPopupList] = createState<PopupNotification[]>([])
const [topExpireProgress, setTopExpireProgress] = createState(1)
const [pillHovered, setPillHovered] = createState(false)
const [cardHovered, setCardHovered] = createState(false)
const [notifSwapping, setNotifSwapping] = createState(false)
const [notifAnchor, setNotifAnchorState] = createState<{
  rightMargin: number
  connector: string | null
}>({ rightMargin: 24, connector: null })

let enterTimer: number | null = null
let leaveTimer: number | null = null
let swapTimer: number | null = null
let rawPillHovered = false
let rawCardHovered = false

export const notifications = popupList
export const notifExpireProgress = topExpireProgress
export const isNotifSwapping = notifSwapping
export const getNotifAnchor = notifAnchor

export function setNotifAnchor(rightMargin: number, connector: string | null) {
  setNotifAnchorState({ rightMargin, connector })
}

export const isNotifPillExpanded = () =>
  popupList().length > 0 && (pillHovered() || cardHovered())

export const topHasPanel = () => {
  const top = popupList()[0]
  if (!top) return false
  return top.value !== null
}

export const isNotifDropdownOpen = () =>
  topHasPanel() && (pillHovered() || cardHovered())

function clearHoverTimers() {
  if (enterTimer !== null) {
    try {
      GLib.source_remove(enterTimer)
    } catch {}
    enterTimer = null
  }
  if (leaveTimer !== null) {
    try {
      GLib.source_remove(leaveTimer)
    } catch {}
    leaveTimer = null
  }
}

export function resetNotifHover() {
  clearHoverTimers()
  rawPillHovered = false
  rawCardHovered = false
  setPillHovered(false)
  setCardHovered(false)
}

const LEAVE_COLLAPSE_DELAY_MS = 450

export function setNotifPillHovered(val: boolean) {
  rawPillHovered = val
  clearHoverTimers()
  if (val) {
    if (!pillHovered() && popupList().length > 0) {
      setPillHovered(true)
    }
  } else {
    leaveTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, LEAVE_COLLAPSE_DELAY_MS, () => {
      leaveTimer = null
      if (!rawPillHovered && !rawCardHovered) {
        setPillHovered(false)
        setCardHovered(false)
      }
      return GLib.SOURCE_REMOVE
    })
  }
}

export function setNotifCardHovered(val: boolean) {
  rawCardHovered = val
  clearHoverTimers()
  if (val) {
    if (!cardHovered()) setCardHovered(true)
  } else {
    leaveTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, LEAVE_COLLAPSE_DELAY_MS, () => {
      leaveTimer = null
      if (!rawPillHovered && !rawCardHovered) {
        setPillHovered(false)
        setCardHovered(false)
      }
      return GLib.SOURCE_REMOVE
    })
  }
}

/**
 * Smoothly handles dismissing/invoking a notification:
 * - If another notification is queued behind it, crossfades the pill content cleanly.
 * - If it is the last notification, collapses the pill + action buttons together in one motion.
 */
export function runNotifTransition(fn: () => void, willClearAll = false) {
  if (swapTimer !== null) {
    try {
      GLib.source_remove(swapTimer)
    } catch {}
    swapTimer = null
  }

  const remainingAfter = willClearAll ? 0 : Math.max(0, popupList().length - 1)
  if (remainingAfter === 0) {
    // Collapse actions and pill together in one fluid motion (no empty pill shell)
    resetNotifHover()
    fn()
    return
  }

  // Smooth swap to the next notification in queue
  setNotifSwapping(true)
  swapTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 140, () => {
    swapTimer = null
    fn()
    setNotifSwapping(false)
    return GLib.SOURCE_REMOVE
  })
}

export function dismissAllPopups() {
  for (const item of popupList()) {
    if (item.timerSourceId) {
      try {
        GLib.source_remove(item.timerSourceId)
      } catch {}
    }
  }
  setPopupList([])
  resetNotifHover()
}

function dismissPopup(id: number) {
  const current = popupList()
  const item = current.find((n) => n.id === id)
  if (item?.timerSourceId) {
    try {
      GLib.source_remove(item.timerSourceId)
    } catch {}
  }
  const next = current.filter((n) => n.id !== id)
  setPopupList(next)
  if (next.length === 0) {
    setTopExpireProgress(0)
    resetNotifHover()
  } else {
    const head = next[0]
    setTopExpireProgress(
      head.timeoutMs > 0 ? Math.max(0, Math.min(1, head.remainingMs / head.timeoutMs)) : 0,
    )
  }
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

  const popupItem: PopupNotification = {
    id,
    notif,
    value,
    syncTag,
    timeoutMs,
    remainingMs: timeoutMs,
  }

  let lastCheck = Date.now()
  popupItem.timerSourceId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 33, () => {
    const now = Date.now()
    const dt = now - lastCheck
    lastCheck = now

    // Only count down the currently visible top notification; queued ones wait their turn
    if (
      popupList()[0]?.id !== id ||
      rawPillHovered ||
      rawCardHovered ||
      pillHovered() ||
      cardHovered()
    ) {
      return true
    }

    popupItem.remainingMs = Math.max(0, popupItem.remainingMs - dt)
    setTopExpireProgress(
      popupItem.timeoutMs > 0 ? popupItem.remainingMs / popupItem.timeoutMs : 0,
    )
    if (popupItem.remainingMs <= 0) {
      dismissPopup(id)
      return false
    }
    return true
  })

  if (existingIdx >= 0) {
    const updated = [...current]
    updated[existingIdx] = popupItem
    setPopupList(updated)
  } else {
    const nextList = [popupItem, ...current].slice(0, 5)
    setPopupList(nextList)
  }
  if (popupList()[0]?.id === id) {
    setTopExpireProgress(1)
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
