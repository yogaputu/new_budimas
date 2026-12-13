import { defineComponent, h } from 'vue';
import FinanceWorkspace from './components/FinanceWorkspace.vue';

// Keep established URLs and page services; the module frame only changes presentation.
export const financeWorkspacePage = loader => async () => {
  const { default: Page } = await loader();
  return defineComponent({
    name: 'FinanceWorkspacePage',
    setup(_, { attrs }) { return () => h(FinanceWorkspace, null, {default: () => h(Page, attrs)}); }
  });
};
