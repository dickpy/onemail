import { useEffect, useState } from 'react'
import { useApp } from './store'

type Slot = 'letter' | 'sidebar' | 'empty'
type Scene = 'sky' | 'tabby' | 'nightline'

function sceneOf(id?: string): Scene | undefined {
  if (id === 'theme-sky') return 'sky'
  if (id === 'theme-tabby') return 'tabby'
  if (id === 'theme-nightline') return 'nightline'
}

// Start in the illustrated palette. The appearance picker can still switch variants.
export function postThemeSelection(themePluginId: string) {
  const scene = sceneOf(themePluginId)
  if (!scene) return { themePluginId }
  return { themePluginId, theme: scene === 'nightline' ? 'dark' as const : 'light' as const }
}

function Flight() {
  const [flight, setFlight] = useState(0)
  useEffect(() => {
    const launch = () => setFlight(n => n + 1)
    window.addEventListener('onemail:outgoing', launch)
    return () => window.removeEventListener('onemail:outgoing', launch)
  }, [])
  return <>
    <i className="post-cloud" />
    <svg key={flight} onAnimationEnd={() => setFlight(0)} className={flight ? 'post-plane launch' : 'post-plane'} viewBox="0 0 52 30">
      <path fill="#fafcff" stroke="#6694d0" d="M1 8 51 1 18 29 15 16Z"/>
      <path fill="#8cb4e9" d="M15 16 51 1 21 20 18 29Z"/>
      <path fill="#dfecff" stroke="#6694d0" d="M21 20 51 1 32 27Z"/>
    </svg>
  </>
}

function CatBag({ src }: { src:string }) {
  const [arrival, setArrival] = useState(0)
  useEffect(() => useApp.subscribe((next, prev) => {
    if (next.unreadByAccount === prev.unreadByAccount) return
    const increased = Object.entries(next.unreadByAccount).some(([key, value]) =>
      value > (prev.unreadByAccount[key] ?? 0))
    if (increased) setArrival(n => n + 1)
  }), [])
  return <div key={arrival} className={arrival ? 'post-bag peek' : 'post-bag'}>
    <img src={src} alt="" draggable={false} />
    {arrival > 0 && <i>!</i>}
  </div>
}

function NightTrain() {
  return <>
    <div className="post-tracks"><div className="post-train"><i/><i/><i/><i/></div></div>
    <i className="post-meteor" />
    <i className="post-spark" /><i className="post-spark" /><i className="post-spark" />
  </>
}

export function PostScene({ id, slot }: { id?:string; slot:Slot }) {
  const scene = sceneOf(id)
  if (!scene) return null
  const side = slot === 'sidebar'
  const file = side && scene !== 'nightline' ? 'sidebar' : 'scene'
  const src = `onemail-plugin://${id}/assets/${file}.png`
  return <div className={`post-scene post-${slot} post-${scene}`} aria-hidden="true">
    <div className="post-art">
      {side && scene === 'tabby' ? <CatBag src={src}/> : <img src={src} alt="" draggable={false}/>}
      {scene === 'sky' && <Flight/>}
      {scene === 'tabby' && !side && <div className="post-nap"><i>z</i><i>z</i><i>Z</i></div>}
      {scene === 'nightline' && <NightTrain/>}
    </div>
  </div>
}
