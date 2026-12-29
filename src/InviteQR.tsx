import { useMemo } from 'react'
import { create } from 'qrcode'

const margin = 4

export default function InviteQR({ value }: { value: string }) {
  const { size, path } = useMemo(() => {
    const { modules } = create(value, { errorCorrectionLevel: 'Q' })
    const size = modules.size + 2 * margin
    // Draw the library's matrix locally. No invitation URL in an image request.
    let path = ''
    for (let row = 0; row < modules.size; row++) {
      for (let col = 0; col < modules.size; col++) {
        if (modules.get(row, col)) path += `M${col + margin} ${row + margin}h1v1h-1z`
      }
    }
    return { size, path }
  }, [value])

  return (
    <svg
      role="img"
      aria-label="QR-код приглашения в общее меню. Откройте камеру на другом телефоне."
      viewBox={`0 0 ${size} ${size}`}
      width={264}
      height={264}
      shapeRendering="crispEdges"
      className="mx-auto block h-auto max-w-full"
    >
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  )
}
