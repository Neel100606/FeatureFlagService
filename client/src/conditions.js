// Helpers for condition editing: conversion between the editor's text fields and the API's types.
// The UI keeps values as text while typing; toApi() turns them into the types the server expects.

export const OPERATORS = [
  { value: 'eq', label: 'is' },
  { value: 'neq', label: 'is not' },
  { value: 'in', label: 'is one of' },
  { value: 'notIn', label: 'is not one of' },
  { value: 'contains', label: 'contains' },
  { value: 'endsWith', label: 'ends with' },
  { value: 'gt', label: 'is greater than' },
  { value: 'gte', label: 'is at least' },
  { value: 'lt', label: 'is less than' },
  { value: 'lte', label: 'is at most' },
]

const NUMERIC = ['gt', 'gte', 'lt', 'lte']
const LIST = ['in', 'notIn']

export function isListOperator(operator) {
  return LIST.includes(operator)
}

export function newCondition(kind = 'attribute') {
  return kind === 'segment'
    ? { kind: 'segment', segment: '', negate: false }
    : { kind: 'attribute', attribute: '', operator: 'eq', valueText: '' }
}

// API shape into editor state.
export function fromApi(condition) {
  if (condition.segment !== undefined) {
    return { kind: 'segment', segment: condition.segment, negate: Boolean(condition.negate) }
  }
  const value = Array.isArray(condition.value) ? condition.value.join(', ') : String(condition.value)
  return { kind: 'attribute', attribute: condition.attribute, operator: condition.operator, valueText: value }
}

// Editor state into the shape the API expects. Throws a readable error for an empty or bad value.
export function toApi(condition) {
  if (condition.kind === 'segment') {
    if (!condition.segment) throw new Error('Choose a segment for every segment condition')
    return condition.negate ? { segment: condition.segment, negate: true } : { segment: condition.segment }
  }
  if (!condition.attribute.trim()) throw new Error('Enter an attribute name, for example plan or country')
  const text = condition.valueText.trim()
  if (!text) throw new Error(`Enter a value for "${condition.attribute}"`)

  if (isListOperator(condition.operator)) {
    const items = text.split(',').map((s) => s.trim()).filter(Boolean)
    return { attribute: condition.attribute.trim(), operator: condition.operator, value: items.map(parseScalar) }
  }
  if (NUMERIC.includes(condition.operator)) {
    const n = Number(text)
    if (Number.isNaN(n)) throw new Error(`"${text}" is not a number`)
    return { attribute: condition.attribute.trim(), operator: condition.operator, value: n }
  }
  if (condition.operator === 'contains' || condition.operator === 'endsWith') {
    return { attribute: condition.attribute.trim(), operator: condition.operator, value: text }
  }
  return { attribute: condition.attribute.trim(), operator: condition.operator, value: parseScalar(text) }
}

// "true" and "false" become booleans, numbers become numbers, everything else stays text.
function parseScalar(text) {
  if (text === 'true') return true
  if (text === 'false') return false
  if (text !== '' && !Number.isNaN(Number(text))) return Number(text)
  return text
}
