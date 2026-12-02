import { execAsync } from "ags/process"
import { createMemo, createState } from "gnim"
import Playerctl from "gi://Playerctl?version=2.0"
import GLib from "gi://GLib"

const DEFAULT_COLOR = "#ffa0a0"
const DEFAULT_BG_COLOR = "#1a1a24"
const [spotifyText, setSpotifyText] = createState("")
const [trackTitle, setTrackTitle] = createState("")
const [trackArtist, setTrackArtist] = createState("")
const [trackAlbum, setTrackAlbum] = createState("")
const [trackCover, setTrackCover] = createState("")
const [trackBgCover, setTrackBgCover] = createState("")
const [trackColor, setTrackColor] = createState(DEFAULT_COLOR)
const [trackBgColor, setTrackBgColor] = createState(DEFAULT_BG_COLOR)
const [isPlaying, setIsPlaying] = createState(false)
const [trackPositionSec, setTrackPositionSec] = createState(0)
const [trackLengthSec, setTrackLengthSec] = createState(0)
const [smoothProgress, setSmoothProgress] = createState(0)

let spotifyPlayer: any = null
let currentArtUrl = ""
let colorReqId = 0
let coverToggle = false
let lastSyncPos = 0
let lastSyncTime = Date.now()
let smoothAnimId: any = null

function stopSmoothProgress() {
  if (smoothAnimId) {
    GLib.source_remove(smoothAnimId)
    smoothAnimId = null
  }
}

function startSmoothProgress() {
  if (smoothAnimId) return
  smoothAnimId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 30, () => {
    if (!isPlaying()) {
      smoothAnimId = null
      return GLib.SOURCE_REMOVE
    }
    const len = trackLengthSec()
    if (len <= 0) {
      setSmoothProgress(0)
      smoothAnimId = null
      return GLib.SOURCE_REMOVE
    }
    const elapsed = (Date.now() - lastSyncTime) / 1000
    const estPos = lastSyncPos + elapsed
    const frac = Math.min(1, Math.max(0, estPos / len))
    setSmoothProgress(frac)
    return GLib.SOURCE_CONTINUE
  })
}

const ICON_PLAYING = ""
const ICON_PAUSED = ""

const ICONS_DIR = `${GLib.get_home_dir()}/.config/ags/assets/icons`

export const spotifyIcon = createMemo(() => isPlaying() ? ICON_PLAYING : ICON_PAUSED)
export const spotifyIconFile = createMemo(() =>
  isPlaying() ? `${ICONS_DIR}/spotify.svg` : `${ICONS_DIR}/spotify-pause.svg`
)

function isAdvertisement(player: any): boolean {
  try {
    const trackId = (player?.print_metadata_prop("mpris:trackid") || "").toLowerCase()
    if (trackId.includes("/ad/") || trackId.includes(":ad:")) return true

    const title = (player?.get_title() || "").trim().toLowerCase()
    if (title === "advertisement" || title === "spotify") return true

    const url = (player?.print_metadata_prop("xesam:url") || "").toLowerCase()
    if (url.includes("/ad/") || url.includes(":ad:")) return true

    return false
  } catch {
    return false
  }
}

const PREFIX_PLAYING = "      "
const PREFIX_PAUSED = "      "

function formatSpotifyText(player: any): string {
  try {
    const status = player.playback_status
    if (status === Playerctl.PlaybackStatus.STOPPED) return ""

    const playing = status === Playerctl.PlaybackStatus.PLAYING
    const icon = playing ? PREFIX_PLAYING : PREFIX_PAUSED

    if (isAdvertisement(player)) {
      return `${icon}Spotify`
    }

    const artist = (player.get_artist() || "").trim()
    const title = (player.get_title() || "").trim()

    if (artist && title) return `${icon}${artist} - ${title}`
    return title ? `${icon}${title}` : artist ? `${icon}${artist}` : `${icon}Spotify`
  } catch {
    return ""
  }
}

async function updateTrackDetails(player: any): Promise<void> {
  if (!player) return

  try {
    const status = player.playback_status
    const playing = status === Playerctl.PlaybackStatus.PLAYING
    setIsPlaying(playing)

    if (isAdvertisement(player)) {
      setTrackTitle("Spotify")
      setTrackArtist("Advertisement")
      setTrackAlbum("")
      setTrackCover("")
      setTrackBgCover("")
      setTrackColor(DEFAULT_COLOR)
      setTrackBgColor(DEFAULT_BG_COLOR)
      return
    }

    setTrackTitle(player.get_title() || "")
    setTrackArtist(player.get_artist() || "")
    setTrackAlbum(player.print_metadata_prop("xesam:album") || "")

    const lenStr = player.print_metadata_prop("mpris:length") || "0"
    const lenUsec = parseInt(lenStr, 10)
    const lenSec = isNaN(lenUsec) || lenUsec <= 0 ? 0 : lenUsec / 1_000_000
    setTrackLengthSec(lenSec)

    const artUrl = player.print_metadata_prop("mpris:artUrl") || ""
    if (!artUrl) {
      if (currentArtUrl) {
        currentArtUrl = ""
        setTrackCover("")
        setTrackBgCover("")
        setTrackColor(DEFAULT_COLOR)
        setTrackBgColor(DEFAULT_BG_COLOR)
      }
      return
    }

    if (artUrl === currentArtUrl) return
    currentArtUrl = artUrl
    const reqId = ++colorReqId

    // Clear stale cover immediately so the previous track art doesn't linger
    setTrackCover("")

    if (artUrl.startsWith("file://")) {
      const localPath = decodeURIComponent(artUrl.slice(7))
      if (reqId === colorReqId) {
        setTrackCover(localPath)
      }
      return
    }

    const tmpFile = `/tmp/ags_spotify_cover_dl_${reqId}.img`
    try {
      await execAsync([
        "curl",
        "-fsSL",
        "--connect-timeout",
        "4",
        "--max-time",
        "8",
        "-o",
        tmpFile,
        artUrl,
      ])
    } catch {
      execAsync(["rm", "-f", tmpFile]).catch(() => {})
      if (reqId === colorReqId) {
        currentArtUrl = ""
      }
      return
    }

    if (reqId !== colorReqId) {
      execAsync(["rm", "-f", tmpFile]).catch(() => {})
      return
    }

    coverToggle = !coverToggle
    const cacheFile = `/tmp/ags_spotify_cover_${coverToggle ? "1" : "2"}.img`
    try {
      await execAsync(["mv", "-f", tmpFile, cacheFile])
    } catch {
      execAsync(["rm", "-f", tmpFile]).catch(() => {})
      if (reqId === colorReqId) {
        currentArtUrl = ""
      }
      return
    }

    if (reqId !== colorReqId) return
    setTrackCover(cacheFile)
  } catch {
    setTrackColor(DEFAULT_COLOR)
    setTrackBgColor(DEFAULT_BG_COLOR)
  }
}

function updatePlaybackPosition(player: any): void {
  if (!player) return
  try {
    const posUsec = player.get_position()
    if (typeof posUsec === "number" && posUsec >= 0) {
      const posSec = posUsec / 1_000_000
      setTrackPositionSec(posSec)
      lastSyncPos = posSec
      lastSyncTime = Date.now()
      const len = trackLengthSec()
      if (len > 0) {
        setSmoothProgress(Math.min(1, Math.max(0, posSec / len)))
      }
      if (isPlaying()) {
        startSmoothProgress()
      }
    }
  } catch {}
}

function connectSpotify() {
  try {
    const p = new Playerctl.Player({ player_name: "spotify" })
    const title = p.get_title()
    const status = p.playback_status
    if (!title && status === Playerctl.PlaybackStatus.STOPPED) return null

    p.connect("playback-status", () => {
      setSpotifyText(formatSpotifyText(p))
      const playing = p.playback_status === Playerctl.PlaybackStatus.PLAYING
      setIsPlaying(playing)
      if (playing) {
        try {
          GLib.spawn_command_line_async("bash -c 'pactl list sink-inputs | awk \"/Sink Input #/{id=\\$3} /application.name = \\\"Spotify\\\"/{sub(\\\"#\\\",\\\"\\\",id); system(\\\"pactl move-sink-input \\\" id \\\" SpotifySink\\\")}\"'");
        } catch {}
        lastSyncTime = Date.now()
        startSmoothProgress()
      } else {
        stopSmoothProgress()
      }
    })
    p.connect("metadata", () => {
      setSpotifyText(formatSpotifyText(p))
      updateTrackDetails(p)
    })
    p.connect("exit", () => {
      spotifyPlayer = null
      currentArtUrl = ""
      setSpotifyText("")
      setTrackTitle("")
      setTrackArtist("")
      setTrackAlbum("")
      setTrackCover("")
      setTrackBgCover("")
      setTrackColor(DEFAULT_COLOR)
      setTrackBgColor(DEFAULT_BG_COLOR)
      setIsPlaying(false)
      setTrackPositionSec(0)
      setTrackLengthSec(0)
      setSmoothProgress(0)
      stopSmoothProgress()
    })

    spotifyPlayer = p
    setSpotifyText(formatSpotifyText(p))
    updateTrackDetails(p)
    return p
  } catch {
    return null
  }
}

connectSpotify()

setInterval(() => {
  if (!spotifyPlayer) {
    connectSpotify()
  } else {
    try {
      const title = spotifyPlayer.get_title()
      if (!title && spotifyPlayer.playback_status === Playerctl.PlaybackStatus.STOPPED) {
        spotifyPlayer = null
        currentArtUrl = ""
        setSpotifyText("")
        setTrackTitle("")
        setTrackArtist("")
        setTrackAlbum("")
        setTrackCover("")
      setTrackBgCover("")
        setTrackColor(DEFAULT_COLOR)
        setIsPlaying(false)
        setTrackPositionSec(0)
        setTrackLengthSec(0)
        setSmoothProgress(0)
        stopSmoothProgress()
      } else {
        updatePlaybackPosition(spotifyPlayer)
      }
    } catch {
      spotifyPlayer = null
      currentArtUrl = ""
      setSpotifyText("")
      setIsPlaying(false)
      setSmoothProgress(0)
      stopSmoothProgress()
    }
  }
}, 500)

function formatTime(totalSec: number): string {
  const rounded = Math.floor(totalSec)
  if (rounded <= 0) return "0:00"
  const m = Math.floor(rounded / 60)
  const s = rounded % 60
  return `${m}:${s < 10 ? "0" : ""}${s}`
}

export function toggleSpotify(): void {
  const current = spotifyText()
  if (current.startsWith(PREFIX_PLAYING)) {
    setSpotifyText(PREFIX_PAUSED + current.slice(PREFIX_PLAYING.length))
    setIsPlaying(false)
    stopSmoothProgress()
  } else if (current.startsWith(PREFIX_PAUSED)) {
    setSpotifyText(PREFIX_PLAYING + current.slice(PREFIX_PAUSED.length))
    setIsPlaying(true)
    lastSyncTime = Date.now()
    startSmoothProgress()
  }

  if (spotifyPlayer) {
    try {
      spotifyPlayer.play_pause()
    } catch {
      execAsync("playerctl play-pause -p spotify").catch(() => {})
    }
  } else {
    execAsync("playerctl play-pause -p spotify").catch(() => {})
  }
}

export function spotifyNext(): void {
  if (spotifyPlayer) {
    try {
      spotifyPlayer.next()
    } catch {
      execAsync("playerctl next -p spotify").catch(() => {})
    }
  } else {
    execAsync("playerctl next -p spotify").catch(() => {})
  }
}

export function spotifyPrevious(): void {
  if (spotifyPlayer) {
    try {
      spotifyPlayer.previous()
    } catch {
      execAsync("playerctl previous -p spotify").catch(() => {})
    }
  } else {
    execAsync("playerctl previous -p spotify").catch(() => {})
  }
}

export function seekSpotify(fraction: number): void {
  const len = trackLengthSec()
  if (len <= 0) return
  const targetSec = Math.max(0, Math.min(1, fraction)) * len
  setTrackPositionSec(targetSec)
  lastSyncPos = targetSec
  lastSyncTime = Date.now()
  setSmoothProgress(fraction)
  if (isPlaying()) {
    startSmoothProgress()
  }

  if (spotifyPlayer) {
    try {
      spotifyPlayer.set_position(Math.floor(targetSec * 1_000_000))
    } catch {
      execAsync(["playerctl", "position", String(Math.floor(targetSec)), "-p", "spotify"]).catch(() => {})
    }
  } else {
    execAsync(["playerctl", "position", String(Math.floor(targetSec)), "-p", "spotify"]).catch(() => {})
  }
}

const PLACEHOLDER_FILE = "/tmp/music_placeholder"
const PLACEHOLDERS = [
  "sqwrtick",
  "ymeret' v odinochestve",
  ".mxxr1n priime",
]

function loadOrCreatePlaceholder(): string {
  try {
    const [ok, bytes] = GLib.file_get_contents(PLACEHOLDER_FILE)
    if (ok && bytes) {
      const text = new TextDecoder().decode(bytes).trim()
      if (text.length > 0) return text
    }
  } catch {}
  const picked = PLACEHOLDERS[Math.floor(Math.random() * PLACEHOLDERS.length)]
  try {
    GLib.file_set_contents(PLACEHOLDER_FILE, `${picked}\n`)
  } catch {}
  return picked
}

const initialPlaceholder = loadOrCreatePlaceholder()

export const hasSpotifyTrack = createMemo(() => spotifyText().trim().length > 0)

export const spotifyDisplayText = createMemo(() => {
  const text = spotifyText()
  if (text && text.trim().length > 0) {
    return text
  }
  return initialPlaceholder
})

export const spotifyStatus = spotifyDisplayText
export const isSpotifyVisible = createMemo(() => true)

export const spotifyTrackTitle = trackTitle
export const spotifyTrackArtist = trackArtist
export const spotifyTrackAlbum = trackAlbum
export const spotifyTrackCover = trackCover
export const spotifyTrackBgCover = trackBgCover
export const spotifyTrackColor = trackColor
export const spotifyTrackBgColor = trackBgColor
export const spotifyIsPlaying = isPlaying
export const spotifyPositionSec = trackPositionSec
export const spotifyLengthSec = trackLengthSec
export const spotifyPositionFormatted = createMemo(() => formatTime(trackPositionSec()))
export const spotifyLengthFormatted = createMemo(() => formatTime(trackLengthSec()))
export const spotifyProgress = createMemo(() => {
  const len = trackLengthSec()
  if (len <= 0) return 0
  return Math.min(1, Math.max(0, trackPositionSec() / len))
})
export const spotifySmoothProgress = smoothProgress
