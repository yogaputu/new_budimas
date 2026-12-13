<script setup>
import { computed, onMounted, onBeforeUnmount, onDeactivated, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useAuthStore } from '@/stores/auth';
import { useAppStore } from '@/app/stores/app';
import { ownProfileApi, updateOwnProfileApi, changeOwnPasswordApi, uploadOwnPhotoApi, removeOwnPhotoApi } from '@/api/auth';
import { normalizeError, unwrapResponse } from '@/utils/api';
import PageHeader from '@/shared/components/PageHeader.vue';
import UserAvatar from '@/shared/components/UserAvatar.vue';
import '../profile.css';

const auth = useAuthStore(), app = useAppStore(), router = useRouter();
const profile = ref(null), loading = ref(false), saving = ref(false), photoBusy = ref(false), passwordBusy = ref(false);
const error = ref(''), success = ref(''), photoError = ref(''), passwordError = ref('');
const form = reactive({ nama:'', telepon:'', alamat:'', tanggal_lahir:'' });
const password = reactive({ current_password:'', new_password:'', confirm_password:'' });
const showPasswords = ref(false), photoInput = ref(null), photo = ref(null), preview = ref('');
const fields = ['nama','telepon','alamat','tanggal_lahir'];
const dirty = computed(() => !!profile.value && fields.some(key => String(form[key] || '') !== String(profile.value[key] || '')));
const busy = computed(() => loading.value || saving.value || photoBusy.value || passwordBusy.value);
const accountRows = computed(() => [
  ['Email login',profile.value?.email||auth.user?.email||'—'],['Username',profile.value?.username||'—'],
  ['Jabatan',auth.roleLabel],['Cabang',auth.branchName],['Perusahaan',auth.user?.nama_perusahaan||'—']
]);
function applyProfile(value, resetForm = true) {
  profile.value = value;
  auth.applyOwnProfile(value);
  if (resetForm) for (const key of fields) form[key] = value[key] || '';
}
async function refresh() {
  loading.value = true; error.value = ''; success.value = '';
  try { applyProfile(unwrapResponse(await ownProfileApi())); await auth.loadAvatar(true); }
  catch (err) { error.value = normalizeError(err,'Profil belum bisa dimuat.'); }
  finally { loading.value = false; }
}
async function saveProfile() {
  saving.value = true; error.value = ''; success.value = '';
  try { applyProfile(unwrapResponse(await updateOwnProfileApi({ ...form }))); success.value = 'Profil berhasil disimpan.'; }
  catch (err) { error.value = normalizeError(err,'Profil belum bisa disimpan.'); }
  finally { saving.value = false; }
}
function resetForm() { if (profile.value) for (const key of fields) form[key] = profile.value[key] || ''; }
function clearPhoto() {
  if (preview.value) URL.revokeObjectURL(preview.value);
  preview.value = ''; photo.value = null;
  if (photoInput.value) photoInput.value.value = '';
}
function choosePhoto(event) {
  const file = event.target.files?.[0]; clearPhoto(); photoError.value = ''; success.value = '';
  if (!file) return;
  if (!['image/jpeg','image/png','image/webp'].includes(file.type)) { photoError.value = 'Gunakan foto JPEG, PNG, atau WebP.'; return; }
  if (file.size > 2 * 1024 * 1024) { photoError.value = 'Ukuran foto maksimal 2 MB.'; return; }
  photo.value = file; preview.value = URL.createObjectURL(file);
}
async function savePhoto() {
  if (!photo.value) return;
  photoBusy.value = true; photoError.value = ''; success.value = '';
  try { applyProfile(unwrapResponse(await uploadOwnPhotoApi(photo.value)),false); await auth.loadAvatar(true); clearPhoto(); success.value = 'Foto profil berhasil diperbarui.'; }
  catch (err) { photoError.value = normalizeError(err,'Foto belum bisa disimpan.'); }
  finally { photoBusy.value = false; }
}
async function removePhoto() {
  photoBusy.value = true; photoError.value = ''; success.value = '';
  try { applyProfile(unwrapResponse(await removeOwnPhotoApi()),false); await auth.loadAvatar(true); clearPhoto(); success.value = 'Foto profil berhasil dihapus.'; }
  catch (err) { photoError.value = normalizeError(err,'Foto belum bisa dihapus.'); }
  finally { photoBusy.value = false; }
}
function clearPassword() {
  Object.assign(password,{current_password:'',new_password:'',confirm_password:''});
  showPasswords.value = false; passwordError.value = '';
}
async function changePassword() {
  passwordError.value = '';
  if (password.new_password !== password.confirm_password) { passwordError.value = 'Konfirmasi password baru belum sama.'; return; }
  passwordBusy.value = true;
  try {
    await changeOwnPasswordApi({ ...password });
    clearPassword(); auth.resetState();
    await router.replace({ path:'/login', query:{passwordChanged:'1'} });
  } catch (err) { passwordError.value = normalizeError(err,'Password belum bisa diubah.'); }
  finally { passwordBusy.value = false; }
}
onMounted(refresh);
onDeactivated(() => { clearPassword(); clearPhoto(); });
onBeforeUnmount(() => { clearPassword(); clearPhoto(); });
</script>

<template>
  <div class="profile-ui space-y-6" :class="{'profile-ui-dark':app.isDark}">
    <PageHeader title="Profil Saya" description="Kelola informasi pribadi, foto profil, dan keamanan akun Anda.">
      <button class="btn-secondary" :disabled="busy" @click="refresh">{{loading?'Memuat…':'Muat ulang'}}</button>
    </PageHeader>
    <p v-if="error" role="alert" class="profile-alert profile-alert-error">{{error}}</p>
    <p v-if="success" role="status" class="profile-alert profile-alert-success">{{success}}</p>

    <section class="panel p-5 sm:p-6" aria-label="Foto profil">
      <div class="flex flex-col gap-5 sm:flex-row sm:items-center">
        <img v-if="preview" :src="preview" alt="Pratinjau foto profil" class="h-24 w-24 shrink-0 rounded-full object-cover">
        <UserAvatar v-else class="h-24 w-24 text-3xl" />
        <div class="min-w-0 flex-1"><h2 class="break-words text-xl font-semibold">{{profile?.nama||auth.userName}}</h2><p class="mt-1 text-sm text-slate-500 dark:text-slate-400">{{auth.roleLabel}} · {{auth.branchName}}</p><p class="mt-2 text-sm text-slate-500 dark:text-slate-400">JPEG, PNG, atau WebP · maksimal 2 MB</p>
          <input ref="photoInput" type="file" accept="image/jpeg,image/png,image/webp" aria-label="Pilih foto profil" class="sr-only" :disabled="busy" @change="choosePhoto">
          <div class="mt-4 flex flex-wrap gap-2">
            <button class="btn-secondary" :disabled="busy" @click="photoInput?.click()">Pilih Foto</button>
            <template v-if="photo"><button class="btn-primary" :disabled="busy" @click="savePhoto">{{photoBusy?'Menyimpan…':'Simpan Foto'}}</button><button class="btn-secondary" :disabled="busy" @click="clearPhoto">Batal</button></template>
            <button v-else-if="profile?.has_photo" class="btn-secondary" :disabled="busy" @click="removePhoto">Hapus Foto</button>
          </div>
        </div>
      </div>
      <p v-if="photoError" role="alert" class="profile-alert profile-alert-error mt-4">{{photoError}}</p>
    </section>

    <div class="grid items-start gap-6 xl:grid-cols-[1.25fr_1fr]">
      <form class="panel p-5 sm:p-6" aria-label="Informasi pribadi" @submit.prevent="saveProfile">
        <h2 class="text-lg font-semibold">Informasi Pribadi</h2><p class="mt-1 text-sm text-slate-500 dark:text-slate-400">Perbarui nama dan kontak yang digunakan pada akun ERP.</p>
        <fieldset :disabled="busy||!profile" class="mt-5 grid gap-4 sm:grid-cols-2">
          <label class="block sm:col-span-2"><span class="field-label">Nama Lengkap</span><input v-model="form.nama" required maxlength="40" autocomplete="name" class="field-control"></label>
          <label class="block"><span class="field-label">Nomor HP</span><input v-model="form.telepon" type="tel" maxlength="20" autocomplete="tel" placeholder="Contoh: 081234567890" class="field-control"></label>
          <label class="block"><span class="field-label">Tanggal Lahir</span><input v-model="form.tanggal_lahir" type="date" autocomplete="bday" class="field-control"></label>
          <label class="block sm:col-span-2"><span class="field-label">Alamat</span><textarea v-model="form.alamat" rows="3" maxlength="100" autocomplete="street-address" class="field-control" /></label>
        </fieldset>
        <div class="mt-5 flex flex-wrap gap-2"><button type="submit" class="btn-primary" :disabled="busy||!dirty">{{saving?'Menyimpan…':'Simpan Profil'}}</button><button type="button" class="btn-secondary" :disabled="busy||!dirty" @click="resetForm">Batal Perubahan</button></div>
      </form>

      <section class="panel p-5 sm:p-6" aria-label="Informasi akun">
        <h2 class="text-lg font-semibold">Informasi Akun</h2><p class="mt-1 text-sm text-slate-500 dark:text-slate-400">Email login, username, jabatan, dan penempatan dikelola oleh admin.</p>
        <dl class="mt-5 divide-y divide-slate-200 dark:divide-slate-800"><div v-for="[label,value] in accountRows" :key="label" class="py-3 first:pt-0"><dt class="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">{{label}}</dt><dd class="mt-1 break-words text-sm font-medium">{{value}}</dd></div></dl>
      </section>
    </div>

    <form class="panel p-5 sm:p-6" aria-label="Ganti password" @submit.prevent="changePassword">
      <h2 class="text-lg font-semibold">Ganti Password</h2><p class="mt-1 text-sm text-slate-500 dark:text-slate-400">Gunakan minimal 8 karakter. Setelah password diubah, Anda perlu login kembali di semua perangkat.</p>
      <p v-if="passwordError" role="alert" class="profile-alert profile-alert-error mt-4">{{passwordError}}</p>
      <fieldset :disabled="busy||!profile" class="mt-5 grid gap-4 lg:grid-cols-3">
        <label class="block"><span class="field-label">Password Lama</span><input v-model="password.current_password" :type="showPasswords?'text':'password'" required autocomplete="current-password" class="field-control"></label>
        <label class="block"><span class="field-label">Password Baru</span><input v-model="password.new_password" :type="showPasswords?'text':'password'" required minlength="8" maxlength="64" autocomplete="new-password" class="field-control"></label>
        <label class="block"><span class="field-label">Konfirmasi Password Baru</span><input v-model="password.confirm_password" :type="showPasswords?'text':'password'" required minlength="8" maxlength="64" autocomplete="new-password" class="field-control"></label>
      </fieldset>
      <label class="mt-4 flex items-center gap-2 text-sm"><input v-model="showPasswords" type="checkbox" :disabled="busy" class="h-4 w-4 accent-blue-600">Tampilkan password</label>
      <button type="submit" class="btn-primary mt-5" :disabled="busy||!profile">{{passwordBusy?'Memproses…':'Ubah Password'}}</button>
    </form>
  </div>
</template>
