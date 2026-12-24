import { splitMiddleFilename } from '../lib/format'

interface Props {
  text: string
  className?: string
  tailKeep?: number
}

export function MiddleTruncate({ text, className = '', tailKeep = 12 }: Props) {
  const { head, tail } = splitMiddleFilename(text, tailKeep)
  return (
    <span
      title={text}
      className={`inline-flex max-w-full min-w-0 items-baseline overflow-hidden align-bottom ${className}`}
    >
      <span className="min-w-0 truncate">{head}</span>
      {tail && <span className="shrink-0 whitespace-pre">{tail}</span>}
    </span>
  )
}
