import { Minus, Square, X } from 'lucide-react'
import { BrandMark, PRODUCT_NAME } from './Brand'

export function TitleBar({ overlay = false }: { overlay?: boolean }) {
  const controls = (
    <div className="window-controls">
      <button onClick={() => window.onemail.minimize()} aria-label="最小化">
        <Minus size={14} />
      </button>
      <button onClick={() => window.onemail.maximize()} aria-label="最大化">
        <Square size={12} />
      </button>
      <button className="close" onClick={() => window.onemail.close()} aria-label="关闭">
        <X size={15} />
      </button>
    </div>
  )

  if (overlay) {
    return (
      <div className="titlebar overlay">
        <div className="traffic-lights">
          <button className="traffic close" title="关闭" onClick={() => window.onemail.close()} />
          <button className="traffic minimize" title="最小化" onClick={() => window.onemail.minimize()} />
          <button className="traffic maximize" title="最大化" onClick={() => window.onemail.maximize()} />
        </div>
      </div>
    )
  }

  return (
    <div className="titlebar">
      <div className="titlebar-title">
        <BrandMark size={18} />
        <span>{PRODUCT_NAME}</span>
      </div>
      {controls}
    </div>
  )
}
