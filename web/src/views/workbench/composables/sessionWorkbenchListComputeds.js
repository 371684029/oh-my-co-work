/** Session rail filter options and conversation list (FE-01). */
import { computed } from 'vue'
import { buildSessionKindFilterOptions, buildSessionListFilterOptions } from './sessionListFilterUi.js'
import { buildConversationItems } from './sessionListUi.js'

export function createSessionWorkbenchListComputeds({ sessions, members, listFilter, kindFilter }) {
  const filterOptions = computed(() => buildSessionListFilterOptions())
  const kindFilterOptions = computed(() => buildSessionKindFilterOptions())

  const startableMembers = computed(() =>
    (members.value || []).filter((m) => m.enabled !== false),
  )

  const conversationItems = computed(() =>
    buildConversationItems(sessions.value, listFilter.value, Date.now(), kindFilter?.value || 'all'),
  )

  return { filterOptions, kindFilterOptions, startableMembers, conversationItems }
}
