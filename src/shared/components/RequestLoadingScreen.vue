<script setup>
import { onUnmounted, ref, watch } from 'vue';
import { activeRequestCount, activeRequestStep, isApplyingFilter } from '@/api/requestActivity';

const visible = ref(false);
const importSteps = ['Preview file', 'Validasi ulang', 'Impor nota'];
let delay;

watch(() => activeRequestCount.value > 0, pending => {
  clearTimeout(delay);
  if (!pending) {
    visible.value = false;
  } else {
    delay = setTimeout(() => { visible.value = true; }, 180);
  }
}, { immediate: true });

onUnmounted(() => clearTimeout(delay));
</script>

<template>
  <Teleport to="body">
    <div v-if="visible || isApplyingFilter" class="loading-screen">
      <section class="loading-card" role="status" aria-atomic="true">
        <div class="loading-orbit" aria-hidden="true">
          <span class="loading-ring"></span>
          <span class="loading-ring loading-ring-inner"></span>
          <span class="loading-core"></span>
        </div>
        <p class="loading-title">{{ activeRequestStep ? activeRequestStep + ' sedang berjalan' : 'Memuat data…' }}</p>
        <ol v-if="activeRequestStep" class="loading-steps">
          <li v-for="step in importSteps" :key="step" :aria-current="step === activeRequestStep ? 'step' : undefined">
            {{ step }}
          </li>
        </ol>
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.loading-screen {
  position: fixed;
  inset: 0;
  z-index: 1200;
  display: grid;
  place-items: center;
  padding: 1rem;
  pointer-events: none;
  background: rgb(4 10 24 / 52%);
  backdrop-filter: blur(3px);
}
.loading-card {
  width: min(100%, 25rem);
  padding: 1.75rem 1.25rem;
  border: 1px solid rgb(83 211 241 / 40%);
  border-radius: 1.25rem;
  background: radial-gradient(ellipse at 50% 0%, #193653, #0c152a 68%);
  box-shadow: 0 24px 72px rgb(0 0 0 / 50%), inset 0 1px 0 rgb(115 233 255 / 20%);
  color: #f0f8ff;
  text-align: center;
}
.loading-orbit {
  position: relative;
  display: grid;
  place-items: center;
  width: 76px;
  height: 76px;
  margin: 0 auto 1rem;
}
.loading-ring {
  position: absolute;
  inset: 0;
  border: 2px solid rgb(94 223 247 / 18%);
  border-top-color: #67e8f9;
  border-right-color: #67e8f9;
  border-radius: 50%;
  animation: orbit .95s linear infinite;
}
.loading-ring-inner {
  inset: 11px;
  border-top-color: #a5b4fc;
  border-right-color: transparent;
  animation: orbit 1.45s linear infinite reverse;
}
.loading-core {
  width: 18px;
  height: 18px;
  border-radius: 5px;
  background: #a5f3fc;
  box-shadow: 0 0 22px #22d3ee;
  transform: rotate(45deg);
}
.loading-title { font-weight: 650; }
.loading-steps {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.35rem;
  margin-top: 1rem;
  font-size: 0.75rem;
}
.loading-steps li {
  padding: 0.5rem 0.15rem;
  border: 1px solid transparent;
  border-radius: 0.5rem;
  color: #c0cce1;
}
.loading-steps li[aria-current='step'] {
  border-color: rgb(103 232 249 / 36%);
  background: rgb(34 211 238 / 12%);
  color: #a5f3fc;
  font-weight: 650;
}
@keyframes orbit { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) {
  .loading-ring { animation: none; }
}
</style>
