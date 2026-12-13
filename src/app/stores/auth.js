import { defineStore } from 'pinia';
import { loginApi, logoutApi, meApi, ownPhotoApi } from '@/api/auth';
import { clearAuthSession, getAuthSession, setAuthSession } from '@/utils/session';
import { unwrapResponse } from '@/utils/api';
import { navigationSections } from '@/shared/constants/navigation';
import { hasExplicitPermission } from '@/utils/permissionAccess';
import { paymentPermission } from '@/utils/paymentPermissions';
import { erpBrandForUser } from '@/shared/utils/companyBranding';

function normalizeLoginData(payload) {
  return {
    access_token: payload?.access_token || payload?.token || payload?.accessToken || null,
    token_type: payload?.token_type || 'Bearer',
    expires_in: payload?.expires_in || null,
    user: payload?.user || payload?.data_user || payload?.detail_user || null,
    permissions: payload?.permissions || payload?.fitur || [],
    menus: payload?.menus || payload?.menu || []
  };
}

function normalizeProfile(payload) {
  if (!payload) {
    return { user: null, permissions: [], menus: [] };
  }

  if (payload.user || payload.permissions || payload.menus) {
    return {
      user: payload.user || payload.detail_user || payload,
      permissions: payload.permissions || payload.fitur || [],
      menus: payload.menus || payload.menu || []
    };
  }

  return {
    user: payload.detail_user || payload,
    permissions: payload.fitur || [],
    menus: payload.menu || []
  };
}

export const useAuthStore = defineStore('auth', {
  state: () => ({
    user: null,
    token: null,
    permissions: [],
    menus: [],
    isAuthenticated: false,
    loading: false,
    avatarUrl: '',
    avatarOwner: '',
    avatarRequest: 0
  }),
  getters: {
    userName: (state) => state.user?.nama || state.user?.username || 'User',
    erpBrand: (state) => erpBrandForUser(state.user),
    branchName: (state) => state.user?.cabang?.nama || state.user?.nama_cabang || '-',
    roleLabel: (state) =>
      state.user?.jabatan?.nama || state.user?.nama_jabatan || state.user?.role_code || '-',
    roleScope: (state) => state.user?.jabatan?.scope || state.user?.role_code || 'general',
    homeRoute() {
      const requestedHome = this.user?.home_route;

      if (requestedHome && this.canAccessRoute(requestedHome)) {
        return requestedHome;
      }

      const firstAllowed = this.getFirstAllowedRoute();
      return firstAllowed || '/login';
    },
    focusPoints: (state) => state.user?.focus_points || [],
    moduleAccess: (state) => state.user?.module_access || []
  },
  actions: {
    getFirstAllowedRoute() {
      const firstAllowed = navigationSections
        .flatMap((section) => section.items)
        .find((item) => this.hasMenuAccess(item));

      return firstAllowed?.to || '';
    },

    canAccessRoute(path) {
      const item = navigationSections
        .flatMap((section) => section.items)
        .find((entry) => entry.to === path);

      if (!item) {
        return path === '/';
      }

      return this.hasMenuAccess(item);
    },

    async login(payload) {
      this.loading = true;

      try {
        const response = await loginApi(payload);
        const data = normalizeLoginData(unwrapResponse(response));

        this.user = data.user;
        this.token = data.access_token;
        this.permissions = Array.isArray(data.permissions) ? data.permissions : [];
        this.menus = Array.isArray(data.menus) ? data.menus : [];
        this.isAuthenticated = Boolean(data.access_token);

        if (!this.token) {
          this.resetState();
          throw new Error('Login berhasil, tetapi token user tidak tersedia dari API lama.');
        }

        setAuthSession(data);
        return data;
      } finally {
        this.loading = false;
      }
    },

    restoreSession() {
      const session = getAuthSession();

      if (!session?.access_token) {
        this.resetState();
        return false;
      }

      this.user = session.user || null;
      this.token = session.access_token;
      this.permissions = session.permissions || [];
      this.menus = session.menus || [];
      this.isAuthenticated = true;
      return true;
    },

    async fetchMe() {
      const activeToken = this.token || getAuthSession()?.access_token;

      if (!activeToken) {
        throw new Error('Token login tidak tersedia untuk mengambil profil user.');
      }

      const response = await meApi(activeToken);
      const payload = normalizeProfile(unwrapResponse(response));

      this.user = payload.user;
      this.token = activeToken;
      this.permissions = Array.isArray(payload.permissions) ? payload.permissions : this.permissions;
      this.menus = Array.isArray(payload.menus) ? payload.menus : this.menus;

      setAuthSession({
        access_token: this.token,
        token_type: 'Bearer',
        user: this.user,
        permissions: this.permissions,
        menus: this.menus
      });

      return this.user;
    },

    applyOwnProfile(profile) {
      const id = this.user?.id || this.user?.id_user;
      if (!profile || String(profile.id) !== String(id)) throw new Error('Identitas profil berbeda dari akun login.');
      const safe = {};
      for (const key of ['nama', 'email', 'username', 'telepon', 'alamat', 'tanggal_lahir', 'has_photo', 'avatar_revision', 'password_changed_at']) {
        if (Object.hasOwn(profile, key)) safe[key] = profile[key];
      }
      this.user = { ...this.user, ...safe };
      setAuthSession({ access_token: this.token, token_type: 'Bearer', user: this.user, permissions: this.permissions, menus: this.menus });
    },

    async loadAvatar(force = false) {
      const owner = String(this.user?.id || this.user?.id_user || '');
      if (!this.isAuthenticated || !owner || (this.avatarOwner === owner && !force)) return;
      this.avatarOwner = owner;
      const request = ++this.avatarRequest;
      try {
        const response = await ownPhotoApi();
        if (response.data?.type !== 'image/jpeg' || !response.data.size || response.data.size > 524288) throw new Error('Invalid avatar response');
        if (request !== this.avatarRequest || !this.isAuthenticated || this.avatarOwner !== owner) return;
        if (this.avatarUrl) URL.revokeObjectURL(this.avatarUrl);
        this.avatarUrl = URL.createObjectURL(response.data);
      } catch {
        if (request === this.avatarRequest) {
          if (this.avatarUrl) URL.revokeObjectURL(this.avatarUrl);
          this.avatarUrl = '';
        }
      }
    },

    hasPermission(permission) {
      if (!permission) {
        return true;
      }
      const paymentAccess = paymentPermission(this.permissions || [], permission);
      if (paymentAccess !== null) return paymentAccess;

      return hasExplicitPermission(this.permissions, permission);
    },

    hasMenuAccess(item) {
      if (!item) {
        return false;
      }

      if (item.menuPermission) {
        const usesMenuPermissions = this.permissions?.some((permission) => permission === '*' || String(permission).startsWith('m.'));
        if (usesMenuPermissions) return this.hasPermission(item.menuPermission);
      }

      return this.hasPermission(item.permission)
        || (Array.isArray(item.permissionAliases) && item.permissionAliases.some((permission) => this.hasPermission(permission)));
    },

    hasAction(resource, action = 'view') {
      if (!resource) {
        return true;
      }

      return this.hasPermission(`${resource}.${action}`);
    },

    canView(resource) {
      return this.hasAction(resource, 'view');
    },

    canCreate(resource) {
      return this.hasAction(resource, 'create');
    },

    canUpdate(resource) {
      return this.hasAction(resource, 'update');
    },

    canDelete(resource) {
      return this.hasAction(resource, 'delete');
    },

    canApprove(resource) {
      return this.hasAction(resource, 'approve');
    },

    canPrint(resource) {
      return this.hasAction(resource, 'print');
    },

    canExport(resource) {
      return this.hasAction(resource, 'export');
    },

    hasAnyPermission(list = []) {
      if (!Array.isArray(list) || !list.length) {
        return true;
      }

      return list.some((permission) => this.hasPermission(permission));
    },

    async logout() {
      try {
        await logoutApi();
      } finally {
        this.resetState();
      }
    },

    resetState() {
      this.avatarRequest += 1;
      if (this.avatarUrl) URL.revokeObjectURL(this.avatarUrl);
      this.avatarUrl = '';
      this.avatarOwner = '';
      this.user = null;
      this.token = null;
      this.permissions = [];
      this.menus = [];
      this.isAuthenticated = false;
      clearAuthSession();
    }
  }
});
