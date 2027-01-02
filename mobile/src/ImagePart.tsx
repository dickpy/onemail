import { useRef, useState, useEffect } from 'react'
import { Image as Picture, ImageOff } from 'lucide-react'
import { native } from './data'

export function ImagePart({
  url,
  alt,
  width,
  height,
}: {
  url: string
  alt: string
  width: number
  height: number
}) {
  const [src, setSrc] = useState('')
  const [attempt, retry] = useState(0)
  const [state, setState] = useState<'pending' | 'ready' | 'failed'>('pending')
  const node = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    let active = true
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting || !active) return
        observer.disconnect()
        void native<string>('mailImage', { url })
          .then((data) => {
            if (!active) return
            if (/^data:image\/(png|jpeg|webp|gif);base64,/i.test(data)) setSrc(data)
            else setState('failed')
          })
          .catch(() => {
            if (active) setState('failed')
          })
      },
      { root: node.current?.closest('.scroll'), rootMargin: '180px' },
    )
    if (node.current) observer.observe(node.current)
    return () => {
      active = false
      observer.disconnect()
    }
  }, [url, attempt])
  const sized = width > 2 && height > 2 && width / height >= 0.33 && width / height <= 12
  const box = {
    width: width > 2 ? Math.min(width, 4096) : undefined,
    aspectRatio: sized ? width + '/' + height : undefined,
  }
  if (state === 'failed')
    return (
      <span className="mail-picture unavailable" style={box}>
        <button
          type="button"
          className="photo-retry"
          aria-label={'重试加载图片 ' + alt}
          onKeyDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.preventDefault()
            e.stopPropagation()
            setSrc('')
            setState('pending')
            retry((n) => n + 1)
          }}
        >
          <ImageOff size={15} />
          <span>{alt || '图片未加载'}</span>
          <b>重试</b>
        </button>
      </span>
    )
  return (
    <span
      ref={node}
      className={'mail-picture ' + state + (sized ? ' sized' : '')}
      style={box}
      aria-busy={state === 'pending'}
    >
      {state === 'pending' && <Picture aria-hidden="true" />}
      {src && (
        <img
          decoding="async"
          src={src}
          alt={alt}
          onLoad={() => setState('ready')}
          onError={() => setState('failed')}
        />
      )}
    </span>
  )
}
