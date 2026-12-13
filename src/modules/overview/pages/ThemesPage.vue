<script setup>
import { computed, nextTick } from 'vue';
import { useAppStore } from '@/app/stores/app';
import PageHeader from '@/shared/components/PageHeader.vue';
import { brandLogo, companyBrandForName } from '@/shared/utils/companyBranding';

const app = useAppStore();
const modes = [
  { id: 'system', label: 'Ikuti Sistem' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' }
];
const themes = [
  {
    id: 'classic',
    name: 'Klasik',
    description: 'Tampilan ERP sebelumnya, dengan sidebar penuh dan warna berbeda untuk tiap kelompok menu.'
  },
  {
    id: 'graphite',
    name: 'Grafit',
    description: 'Panel grafit dan aksen merah, dengan sidebar mengambang yang bisa dilipat di desktop.'
  },
  {
    id: 'gold',
    name: 'Emas Budimas',
    description: 'Warna emas dari logo Budimas, dengan panel krem di mode terang dan nuansa hangat di mode gelap.'
  },
  {
    id: 'tmp',
    brand: 'TMP',
    name: 'Biru Emas TMP',
    description: 'Biru dan emas dari logo TMP, dengan panel biru muda di mode terang dan biru tua di mode gelap.'
  },
  {
    id: 'orbit',
    name: 'Orbit',
    description: 'Panel biru dengan aksen sian dan indigo dari layar pemuatan.'
  },
  {
    id: 'obsidian',
    name: 'Obsidian Prestige',
    description: 'Hitam obsidian bertekstur dengan aksen emas prestige — tampilan berkelas internasional, elegan di mode terang maupun gelap.'
  }
];
const activeName = computed(() => themes.find((theme) => theme.id === app.uiTheme).name);

async function activateTheme(theme, event) {
  const heading = event.currentTarget.closest('article')?.querySelector('h2');
  app.setUiTheme(theme.id);
  await nextTick();
  heading?.focus();
}
</script>

<template>
  <div class="themes-page" :class="{ 'themes-dark': app.isDark }">
    <PageHeader title="Tema Tampilan">
      <fieldset class="flex flex-wrap gap-2">
        <legend class="mb-2 text-sm font-medium text-slate-600 dark:text-slate-300">Mode warna</legend>
        <button
          v-for="mode in modes"
          :key="mode.id"
          type="button"
          :aria-pressed="app.theme === mode.id"
          :class="app.theme === mode.id ? 'btn-primary' : 'btn-secondary'"
          @click="app.setTheme(mode.id)"
        >
          {{ mode.label }}
        </button>
      </fieldset>
    </PageHeader>

    <div class="themes-gallery" aria-label="Pilihan tema">
      <article
        v-for="theme in themes"
        :key="theme.id"
        class="theme-card"
        :class="{ 'theme-card-active': app.uiTheme === theme.id }"
        :aria-labelledby="`theme-name-${theme.id}`"
      >
        <div class="theme-preview" :class="[`theme-preview-${theme.id}`, { 'theme-preview-modern': theme.id !== 'classic' }]" aria-hidden="true">
          <div class="preview-sidebar">
            <div class="preview-brand">
              <img :src="brandLogo(companyBrandForName(theme.brand || 'BMM'))" alt="" width="512" height="382" />
              {{ theme.brand || 'Budimas' }} ERP
            </div>
            <div class="preview-search">Cari menu…</div>
            <div class="preview-nav">
              <span class="preview-current">Dashboard</span>
              <span>Master Data</span>
              <span>Purchasing</span>
              <span>Finance</span>
            </div>
          </div>
          <div class="preview-main">
            <div class="preview-toolbar">Overview <span></span></div>
            <div class="preview-workspace">
              <div class="preview-hero">
                <span>Dashboard Operasional</span>
                <i></i>
              </div>
              <div class="preview-stats">
                <i></i><i></i><i></i>
              </div>
              <div class="preview-trends">
                <span>Tren Operasional</span>
                <div><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>
              </div>
            </div>
          </div>
        </div>

        <div class="theme-details">
          <div class="theme-details-heading">
            <h2 :id="`theme-name-${theme.id}`" tabindex="-1">{{ theme.name }}</h2>
            <span v-if="app.uiTheme === theme.id" class="theme-active-badge">Tema aktif</span>
          </div>
          <p>{{ theme.description }}</p>
          <button
            v-if="app.uiTheme !== theme.id"
            type="button"
            class="theme-activate btn-primary"
            @click="activateTheme(theme, $event)"
          >
            Aktifkan {{ theme.name }}
          </button>
        </div>
      </article>
    </div>
    <p class="theme-storage-note" role="status">{{ activeName }} aktif. Pilihan ini tersimpan di browser ini.</p>
  </div>
</template>

<style scoped src="./themes.css"></style>
