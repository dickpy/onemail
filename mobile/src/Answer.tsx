import { memo, useMemo } from 'react'
import { Marked } from 'marked'
import { rich } from './MailBody'
const md = new Marked({ breaks: true, gfm: true, renderer: { html: () => '', image: () => '' } })
export default memo(function Answer({ text }: { text: string }) {
  const content = useMemo(() => {
    try {
      const html = md.parse(text, { async: false })
      return rich({ html })?.nodes ?? text
    } catch {
      return text
    }
  }, [text])
  return (
    <div className="reading answer">
      <div className="body rich">{content}</div>
    </div>
  )
})
