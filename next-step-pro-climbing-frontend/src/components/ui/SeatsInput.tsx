import { useState } from 'react'

interface SeatsInputProps {
  id: string
  value: number
  onChange: (seats: number) => void
  disabled?: boolean
  className?: string
}

/**
 * The seat count of a slot or an event. `onChange` only ever gets a real number: a field emptied to
 * type another one used to hand its form "not a number", which reached the server as a missing value.
 * While it is empty the form keeps the last count, and leaving the field shows that count again.
 */
export function SeatsInput({ id, value, onChange, disabled, className }: SeatsInputProps) {
  // What is being typed; null = show the form's own number.
  const [typed, setTyped] = useState<string | null>(null)

  return (
    <input
      id={id}
      type="number"
      required
      min={0}
      max={100}
      disabled={disabled}
      value={typed ?? value}
      onChange={(e) => {
        setTyped(e.target.value)
        const seats = parseInt(e.target.value, 10)
        if (!Number.isNaN(seats)) onChange(seats)
      }}
      onBlur={() => setTyped(null)}
      className={className}
    />
  )
}
