import { Gdk } from "ags/gtk4"
import { createPoll } from "ags/time"
import { toggleControlCenter } from "../controlcenter/ControlCenter"

export default function Clock() {
  const clock = createPoll("", 1000, "date '+%I:%M %p'")
  const pointerCursor = Gdk.Cursor.new_from_name("pointer", null)

  return (
    <button
      name="clock-btn"
      class="clock-btn"
      cursor={pointerCursor}
      onClicked={toggleControlCenter}
    >
      <label name="clock" label={clock} />
    </button>
  )
}
