import {
  BriefcaseBusiness,
  Building2,
  FolderKanban,
  Layers3,
  Rocket,
  Sparkles,
  Star,
  UserRound,
  UsersRound
} from 'lucide-react'
import type { Workspace } from '../../../shared/types'

export const workspaceIconOptions = [
  { id: 'briefcase', label: '公文包', Icon: BriefcaseBusiness },
  { id: 'user', label: '个人', Icon: UserRound },
  { id: 'users', label: '团队', Icon: UsersRound },
  { id: 'building', label: '公司', Icon: Building2 },
  { id: 'folder', label: '项目', Icon: FolderKanban },
  { id: 'rocket', label: '启动', Icon: Rocket },
  { id: 'layers', label: '组合', Icon: Layers3 },
  { id: 'star', label: '重点', Icon: Star },
  { id: 'sparkles', label: '灵感', Icon: Sparkles }
] as const

export function workspaceIcon(id?: string) {
  return workspaceIconOptions.find(item => item.id === id) ?? workspaceIconOptions[0]
}

export function WorkspaceLogo({ workspace, size = 34 }: { workspace: Workspace; size?: number }) {
  const option = workspaceIcon(workspace.icon)
  const Icon = option.Icon
  return (
    <span
      className="workspace-logo"
      style={{
        width: size,
        height: size,
        borderRadius: Math.max(8, Math.round(size * 0.3)),
        background: workspace.image ? 'var(--card-bg)' : workspace.color
      }}
      aria-hidden="true"
    >
      {workspace.image
        ? <img src={workspace.image} alt="" draggable={false} />
        : <Icon size={Math.max(15, Math.round(size * 0.48))} />}
    </span>
  )
}
