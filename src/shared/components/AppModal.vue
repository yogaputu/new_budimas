<script setup>
import { computed, onUnmounted, onActivated, onDeactivated, watch, inject, provide, ref, nextTick, useId } from 'vue';
import { setModalLock } from '../utils/modalLock';
import { useAppStore } from '@/app/stores/app';

const props = defineProps({
  open: {
    type: Boolean,
    default: false
  },
  title: {
    type: String,
    default: ''
  },
  description: {
    type: String,
    default: ''
  },
  eyebrow: {
    type: String,
    default: 'Budimas ERP'
  },
  size: {
    type: String,
    default: 'lg'
  },
  panelClass: {
    type: String,
    default: ''
  },
  closeOnBackdrop: {
    type: Boolean,
    default: true
  },
  hideClose: {
    type: Boolean,
    default: false
  }
});

const emit = defineEmits(['close']);
const app = useAppStore();
// A cached page keeps its props and draft, but its teleported dialog must not
// cover another route or keep that route's scrolling locked.
const active=ref(true);
const visible=computed(()=>props.open&&active.value);
onActivated(()=>{active.value=true;});
onDeactivated(()=>{active.value=false;});
const financeWorkspace=inject('financeWorkspace',false);
provide('appModal',true);
const panel=ref(null),titleId=useId(),lockKey=Symbol('modal');let previousFocus=null;
function focusable(){return [...(panel.value?.querySelectorAll('button:not(:disabled),a[href],input:not(:disabled):not([tabindex="-1"]),select:not(:disabled):not([tabindex="-1"]),textarea:not(:disabled),[tabindex="0"]')||[])].filter(e=>e.getClientRects().length);}
function onKeydown(event){if(!visible.value||event.defaultPrevented||[...document.querySelectorAll('[data-app-modal-panel]')].at(-1)!==panel.value)return;if(event.key==='Escape'&&!props.hideClose){event.preventDefault();close();}if(event.key==='Tab'){const controls=focusable(),first=controls[0],last=controls.at(-1);if(!first){event.preventDefault();panel.value?.focus();}else if(event.shiftKey&&(document.activeElement===first||!panel.value?.contains(document.activeElement))){event.preventDefault();last.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}}}

const sizeClass = computed(() => {
  const map = {
    sm: 'max-w-md',
    md: 'max-w-lg',
    lg: 'max-w-2xl',
    xl: 'max-w-4xl',
    '2xl': 'max-w-5xl',
    '4xl': 'max-w-6xl',
    '6xl': 'max-w-7xl',
    '7xl': 'max-w-[96rem]',
    full: 'max-w-[calc(100vw-2rem)] h-[calc(100vh-2rem)]'
  };

  return props.panelClass || map[props.size] || map.lg;
});

function close() {
  emit('close');
}

function onBackdropClick() {
  if (props.closeOnBackdrop) {
    close();
  }
}

watch(visible,async value=>{
 if(typeof document==='undefined')return;
 setModalLock(lockKey,value);
 if(value){previousFocus=document.activeElement;document.addEventListener('keydown',onKeydown);await nextTick();(focusable()[0]||panel.value)?.focus();}
 else{document.removeEventListener('keydown',onKeydown);if(previousFocus?.isConnected)previousFocus.focus();}
},{immediate:true});
onUnmounted(()=>{setModalLock(lockKey,false);if(typeof document!=='undefined')document.removeEventListener('keydown',onKeydown);});
</script>

<template>
  <Teleport to="body">
    <Transition
      enter-active-class="transition duration-200 ease-out"
      enter-from-class="opacity-0"
      enter-to-class="opacity-100"
      leave-active-class="transition duration-150 ease-in"
      leave-from-class="opacity-100"
      leave-to-class="opacity-0"
    >
      <div
        v-if="visible"
        :class="[
          'fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto p-4 backdrop-blur-sm',
          app.isDark ? 'bg-slate-950/80' : 'bg-slate-950/45'
        ]"
        @mousedown.self="onBackdropClick"
      >
        <Transition
          enter-active-class="transition duration-200 ease-out"
          enter-from-class="translate-y-4 scale-95 opacity-0"
          enter-to-class="translate-y-0 scale-100 opacity-100"
          leave-active-class="transition duration-150 ease-in"
          leave-from-class="translate-y-0 scale-100 opacity-100"
          leave-to-class="translate-y-4 scale-95 opacity-0"
        >
          <section ref="panel" role="dialog" aria-modal="true" :aria-labelledby="titleId" tabindex="-1" data-app-modal-panel
            :class="[
              'flex max-h-[92vh] w-full flex-col overflow-hidden rounded-[28px] shadow-2xl',
              app.isDark
                ? 'border border-slate-800 bg-slate-900 text-slate-100'
                : 'border border-slate-200 bg-white text-slate-900',
              sizeClass, financeWorkspace ? (app.isDark ? 'finance-workspace canvas-ui finance-workspace-dark' : 'finance-workspace canvas-ui') : ''
            ]"
          >
            <header
              :class="[
                'flex items-start justify-between gap-4 border-b px-6 py-5',
                app.isDark
                  ? 'border-slate-800 bg-slate-950'
                  : 'border-slate-200 bg-slate-50'
              ]"
            >
              <div>
                <p class="text-xs font-bold uppercase tracking-[0.25em] text-brand-600 dark:text-brand-300">
                  {{ eyebrow }}
                </p>

                <h3 :id="titleId"
                  :class="[
                    'mt-1 text-xl font-bold',
                    app.isDark ? 'text-white' : 'text-slate-950'
                  ]"
                >
                  {{ title }}
                </h3>

                <p
                  v-if="description"
                  :class="[
                    'mt-1 text-sm',
                    app.isDark ? 'text-slate-400' : 'text-slate-500'
                  ]"
                >
                  {{ description }}
                </p>
              </div>

              <button
                v-if="!hideClose"
                :class="[
                  'rounded-2xl border px-3 py-2 text-sm font-bold transition-colors',
                  app.isDark
                    ? 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white'
                    : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-100 hover:text-slate-900'
                ]"
                @click="close"
              >
                ✕
              </button>
            </header>

            <main class="flex-1 overflow-y-auto px-6 py-5">
              <slot />
            </main>

            <footer
              v-if="$slots.footer"
              :class="[
                'border-t px-6 py-4',
                app.isDark
                  ? 'border-slate-800 bg-slate-950'
                  : 'border-slate-200 bg-slate-50'
              ]"
            >
              <slot name="footer" />
            </footer>
          </section>
        </Transition>
      </div>
    </Transition>
  </Teleport>
</template>
