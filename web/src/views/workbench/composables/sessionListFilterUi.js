/** Session rail list filter options (FE-01 / DSK-08). */
import { t } from '../../../i18n/index.js'

export function buildSessionListFilterOptions() {
  return [
    { label: t('workbench.listFilter.all'), value: 'all' },
    { label: t('workbench.listFilter.active'), value: 'active' },
    { label: t('workbench.listFilter.archived'), value: 'archived' },
  ]
}

export function buildSessionKindFilterOptions() {
  return [
    { label: t('workbench.listFilter.kindAll'), value: 'all' },
    { label: t('workbench.listFilter.kindGroup'), value: 'group' },
    { label: t('workbench.listFilter.kindMember'), value: 'member' },
  ]
}
