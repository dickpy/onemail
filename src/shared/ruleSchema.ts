import { z } from 'zod'
import type { Rule, RuleCondition } from './types'

export const booleanFields = new Set(['hasAttachment', 'unread', 'starred'])
export const targets = new Set(['archive', 'move', 'spam', 'delete'])
export const ruleFields = [
  'from',
  'to',
  'subject',
  'body',
  'account',
  'hasAttachment',
  'label',
  'unread',
  'starred',
  'date'
] as const
export const ruleActions = [
  'label',
  'category',
  'saveInvoice',
  'markRead',
  'star',
  'pin',
  'notify',
  'archive',
  'move',
  'spam',
  'delete'
] as const
export const senderList = (value: string) => [
  ...new Set(
    value
      .trim()
      .toLowerCase()
      .split(/[\s,，;；]+/)
      .filter(Boolean)
  )
]
export const exactAddress = (value: string) => /^[^\s<>@,，;；]+@[^\s<>@,，;；]+\.[^\s<>@,，;；]+$/.test(value)

export function unverifiedSender(rule: Rule) {
  if (!rule.actions.some((step) => step.type === 'saveInvoice')) return false
  const senders = rule.conditions.filter((condition) => condition.field === 'from')
  if (!senders.length) return false
  return (
    (rule.match === 'any' && senders.length !== rule.conditions.length) ||
    senders.some(
      (condition) => condition.operator !== 'oneOf' && !(condition.operator === 'is' && exactAddress(condition.value))
    )
  )
}

export const manualRule = (rule: Rule) =>
  unverifiedSender(rule) || rule.actions.some((action) => ['spam', 'delete', 'move'].includes(action.type))

export function operators(field: RuleCondition['field']): RuleCondition['operator'][] {
  if (booleanFields.has(field)) return ['isTrue']
  if (field === 'date') return ['before', 'after']
  if (field === 'from') return ['contains', 'is', 'oneOf', 'notContains']
  return ['contains', 'is', 'notContains']
}

export const ruleSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().trim().min(1).max(120),
    enabled: z.boolean(),
    match: z.enum(['all', 'any']),
    accountIds: z.array(z.string().min(1)).min(1).optional(),
    conditions: z
      .array(
        z
          .object({
            field: z.enum(ruleFields),
            operator: z.enum(['contains', 'is', 'notContains', 'before', 'after', 'isTrue', 'oneOf']),
            value: z.string().trim().min(1).max(500)
          })
          .refine((condition) => {
            if (!operators(condition.field).includes(condition.operator)) return false
            if (condition.operator === 'oneOf')
              return senderList(condition.value).length > 0 && senderList(condition.value).every(exactAddress)
            if (booleanFields.has(condition.field)) return ['true', 'false'].includes(condition.value)
            if (condition.field === 'date') {
              const date = new Date(`${condition.value}T00:00:00Z`)
              return Number.isFinite(+date) && date.toISOString().slice(0, 10) === condition.value
            }
            return true
          })
      )
      .min(1)
      .max(20),
    actions: z
      .array(
        z
          .object({
            type: z.enum(ruleActions),
            value: z.string().trim().max(1024).optional(),
            groupByMonth: z.boolean().optional()
          })
          .refine((action) => !['move', 'label', 'category', 'saveInvoice'].includes(action.type) || !!action.value)
      )
      .min(1)
      .max(12)
  })
  .refine((rule) =>
    rule.actions.every((action, index) => !targets.has(action.type) || index === rule.actions.length - 1)
  )
  .refine((rule) => {
    const save = rule.actions.findIndex((action) => action.type === 'saveInvoice')
    return (
      save < 0 ||
      (rule.actions.filter((action) => action.type === 'saveInvoice').length === 1 &&
        !rule.actions.slice(0, save).some((action) => action.type === 'label'))
    )
  })

export function normalizeRule(rule: Rule): Rule {
  return {
    ...rule,
    conditions: rule.conditions.map((condition) => {
      if (!booleanFields.has(condition.field)) return condition
      return { ...condition, operator: 'isTrue', value: condition.value === 'false' ? 'false' : 'true' }
    })
  }
}
