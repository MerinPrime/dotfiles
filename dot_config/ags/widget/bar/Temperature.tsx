import { temperature } from "../../services/temperature"

export default function Temperature() {
  return <label name="temperature" label={temperature} />
}
