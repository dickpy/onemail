import { useRef } from 'react'

export function RichPreviewFrame({
  srcDoc,
  title,
  className
}: {
  srcDoc: string
  title: string
  className?: string
}) {
  const frameRef = useRef<HTMLIFrameElement>(null)
  const fit = () => {
    const frame = frameRef.current
    const body = frame?.contentDocument?.body
    if (!frame || !body) return
    frame.style.height = `${Math.max(80, Math.ceil(body.getBoundingClientRect().height), body.scrollHeight) + 4}px`
  }
  return <iframe
    ref={frameRef}
    className={className}
    sandbox="allow-same-origin"
    srcDoc={srcDoc}
    title={title}
    onLoad={() => {
      fit()
      requestAnimationFrame(fit)
      for (const image of frameRef.current?.contentDocument?.images ?? []) {
        if (!image.complete) image.addEventListener('load', fit, { once: true })
      }
    }}
  />
}
