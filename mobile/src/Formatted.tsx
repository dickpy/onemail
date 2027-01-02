import { lazy, Suspense } from 'react'
const Body = lazy(() => import('./Answer'))
export function Formatted({ text }: { text: string }) {
  return (
    <Suspense fallback={<span>{text}</span>}>
      <Body text={text} />
    </Suspense>
  )
}
