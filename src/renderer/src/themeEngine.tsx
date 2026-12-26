import { useEffect, useState, type CSSProperties } from 'react'
import type { ThemeAmbientSpec, ThemePackage, ThemeStickerSpec, ThemeVariantSpec } from '../../shared/types'
import './theme.css'

export type ThemeMode = 'light' | 'dark'

export function useThemePackage(themePluginId?: string) {
  const [pkg, setPkg] = useState<ThemePackage | null>(null)
  useEffect(() => {
    let cancelled = false
    if (!themePluginId) {
      setPkg(null)
      return
    }
    window.onemail.themeGet(themePluginId)
      .then(result => { if (!cancelled) setPkg(result) })
      .catch(() => { if (!cancelled) setPkg(null) })
    return () => { cancelled = true }
  }, [themePluginId])
  return pkg
}

function hexToRgba(color: string, alpha: number): string | undefined {
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim())
  if (!match) return undefined
  const hex = match[1].length === 3 ? match[1].split('').map(c => c + c).join('') : match[1]
  const value = Number.parseInt(hex, 16)
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`
}

function variantDeclarations(variant: ThemeVariantSpec): string[] {
  const tokens = variant.tokens ?? {}
  const decls: string[] = []
  for (const [key, value] of Object.entries(tokens)) decls.push(`${key}:${value};`)
  const surfaces = variant.surfaces
  const baseSurface = tokens['--surface']
  const rgba = surfaces?.cardOpacity !== undefined && baseSurface ? hexToRgba(baseSurface, surfaces.cardOpacity) : undefined
  const surface = rgba ?? baseSurface
  if (surface) decls.push(`--card-bg:${surface};--content-bg:${surface};--mail-paper:${surface};`)
  if (rgba) decls.push(`--surface:${rgba};`)
  if (surfaces?.radius !== undefined) decls.push(`--corner-base:${surfaces.radius}px;`)
  const border = surfaces?.borderColor ?? tokens['--hairline']
  if (border) decls.push(`--border:${border};--hairline:${border};`)
  const text = tokens['--text']
  if (text) decls.push(`--mail-text:${text};--chrome-text:${text};`)
  const muted = tokens['--muted']
  if (muted) decls.push(`--mail-muted:${muted};--chrome-muted:${muted};`)
  const tone = tokens['--tone']
  const link = tokens['--highlight'] ?? tone
  if (link) decls.push(`--link:${link};--selection:color-mix(in srgb, ${link} 15%, ${surface ?? 'var(--card-bg)'});`)
  if (tone) decls.push(`--content-soft:color-mix(in srgb, ${tone} 8%, ${surface ?? 'var(--card-bg)'});--chrome-active:${tone};`)
  return decls
}

export function buildThemeCss(pkg: ThemePackage): string {
  const rules: string[] = []
  for (const mode of ['light', 'dark'] as const) {
    const variant = pkg.variants?.[mode]
    if (!variant) continue
    const decls = variantDeclarations(variant)
    if (!decls.length) continue
    rules.push(`html[data-theme-plugin="${pkg.id}"][data-theme="${mode}"]{${decls.join('')}}`)
    rules.push(`html[data-theme-plugin="${pkg.id}"][data-theme="${mode}"] .app-shell{${decls.join('')}}`)
    if (variant.css) rules.push(variant.css)
  }
  const blur = Math.max(pkg.variants?.light?.surfaces?.blur ?? 0, pkg.variants?.dark?.surfaces?.blur ?? 0)
  if (blur > 0) {
    rules.push(`html[data-theme-plugin="${pkg.id}"] .workspace > .content,html[data-theme-plugin="${pkg.id}"] .today-home,html[data-theme-plugin="${pkg.id}"] .sidebar,html[data-theme-plugin="${pkg.id}"] .account-rail,html[data-theme-plugin="${pkg.id}"] .plugin-market{backdrop-filter:blur(${blur}px) saturate(1.25);}`)
  }
  rules.push(`html[data-theme-plugin="${pkg.id}"] .app-shell,html[data-theme-bg="1"] .app-shell{background:transparent!important;}`)
  return rules.join('\n')
}

export function applyThemeDocument(pkg: ThemePackage | null, hasBackground: boolean) {
  const root = document.documentElement
  let style = document.getElementById('onemail-theme-vars') as HTMLStyleElement | null
  if (pkg) {
    if (!style) {
      style = document.createElement('style')
      style.id = 'onemail-theme-vars'
      document.head.append(style)
    }
    style.textContent = buildThemeCss(pkg)
    root.dataset.themePlugin = pkg.id
  } else {
    if (style) style.textContent = ''
    delete root.dataset.themePlugin
  }
  if (hasBackground) root.dataset.themeBg = '1'
  else delete root.dataset.themeBg
}

function seed(index: number, salt: number) {
  const value = Math.sin(index * 127.1 + salt * 311.7) * 43758.5453
  return value - Math.floor(value)
}

function Ambient({ spec }: { spec: ThemeAmbientSpec }) {
  const effect = spec.effect ?? 'none'
  const count = Math.max(0, Math.min(80, spec.count ?? (effect === 'stars' ? 36 : effect === 'orbs' ? 6 : 18)))
  if (effect === 'none' || !count) return null
  const color = spec.color ?? (effect === 'snow' ? '#ffffff' : effect === 'petals' ? '#ffc2dd' : effect === 'stars' ? '#ffe9a8' : '#a9c9ff')
  const speed = spec.speed ?? 1
  const opacity = spec.opacity ?? 0.85
  return <div className={`theme-ambient effect-${effect}`} style={{ opacity, ['--ambient-color' as string]: color, ['--ambient-speed' as string]: String(speed) }}>
    {Array.from({ length: count }, (_, index) => {
      const x = seed(index, 1) * 100
      const size = effect === 'orbs' ? 180 + seed(index, 2) * 260 : effect === 'petals' ? 9 + seed(index, 2) * 10 : effect === 'snow' ? 3 + seed(index, 2) * 5 : 2 + seed(index, 2) * 3
      const duration = (effect === 'orbs' ? 26 + seed(index, 3) * 26 : 9 + seed(index, 3) * 14) / Math.max(0.3, speed)
      const delay = -(seed(index, 4) * duration)
      const drift = (seed(index, 5) - 0.5) * 260
      const style = {
        ['--x' as string]: `${x}%`,
        ['--y' as string]: `${seed(index, 8) * 92}%`,
        ['--size' as string]: `${size}px`,
        ['--dur' as string]: `${duration}s`,
        ['--delay' as string]: `${delay}s`,
        ['--drift' as string]: `${drift}px`,
        ['--rot' as string]: `${seed(index, 6) * 360}deg`,
        ['--alpha' as string]: String(0.45 + seed(index, 7) * 0.5)
      } as CSSProperties
      return <i key={index} className="theme-particle" style={style} />
    })}
  </div>
}

function stickerStyle(sticker: ThemeStickerSpec): CSSProperties {
  const style: CSSProperties = {
    width: sticker.width ?? 200,
    opacity: sticker.opacity ?? 0.9,
    transform: `rotate(${sticker.rotate ?? 0}deg)`
  }
  const x = sticker.offsetX ?? 0
  const y = sticker.offsetY ?? 0
  switch (sticker.anchor ?? 'bottom-right') {
    case 'top-left':
      style.left = 24 + x
      style.top = 52 + y
      break
    case 'top-right':
      style.right = 24 + x
      style.top = 52 + y
      break
    case 'bottom-left':
      style.left = 24 + x
      style.bottom = 24 + y
      break
    case 'center':
      style.left = '50%'
      style.top = '50%'
      style.marginLeft = -(sticker.width ?? 200) / 2 + x
      style.marginTop = -(sticker.width ?? 200) / 2 + y
      break
    default:
      style.right = 24 + x
      style.bottom = 24 + y
  }
  return style
}

export function ThemeLayer({ pkg, mode, backgroundImage }: { pkg: ThemePackage | null; mode: ThemeMode; backgroundImage?: string }) {
  const variant = pkg?.variants?.[mode] ?? pkg?.variants?.light ?? pkg?.variants?.dark
  const custom = backgroundImage ? `onemail-plugin://local/${encodeURIComponent(backgroundImage)}` : undefined
  if (!pkg && !custom) return null
  const backdrop = variant?.backdrop
  const image = custom ?? backdrop?.image
  const background = image ? `url("${image}")` : backdrop?.gradient ?? 'none'
  const blur = backdrop?.blur ?? 0
  const dim = backdrop?.dim ?? 0
  const overlay = backdrop?.overlay
  const backdropStyle: CSSProperties = {
    backgroundImage: background,
    backgroundSize: backdrop?.fit ?? 'cover',
    backgroundPosition: backdrop?.position ?? (custom ? 'center' : backdrop?.fit === 'contain' ? 'center bottom' : 'center'),
    backgroundRepeat: 'no-repeat',
    filter: blur > 0 ? `blur(${blur}px)` : undefined,
    transform: blur > 0 ? `scale(${1 + blur / 120})` : undefined
  }
  return <div className="theme-layer" aria-hidden="true">
    {(image || backdrop?.gradient) && <div className="theme-backdrop" style={backdropStyle} />}
    {dim > 0 && <div className="theme-dim" style={{ background: `rgba(8, 10, 18, ${dim})` }} />}
    {overlay && !dim ? <div className="theme-dim" style={{ background: overlay }} /> : null}
    {variant?.ambient?.effect && variant.ambient.effect !== 'none' && <Ambient spec={variant.ambient} />}
    {variant?.stickers?.map((sticker, index) => <img key={`${sticker.src}-${index}`} className={'theme-sticker' + (sticker.hover ? ' hover-float' : '')}
      src={sticker.src} alt="" draggable={false} style={stickerStyle(sticker)} />)}
  </div>
}
