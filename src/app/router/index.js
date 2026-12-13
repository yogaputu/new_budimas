import { financeWorkspacePage } from '@/modules/finance/financeWorkspacePage';
import { createRouter, createWebHistory } from 'vue-router';
import { setupAuthGuard } from '@/app/guards/authGuard';

function resolvePromoLanding() {
  return '/promo/all-in';
}

const routes = [
  {
    path: '/wms/monitoring-picking',
    name: 'wms-picking-monitor',
    component: () => import('@/modules/wms/components/PickingWarehouseMonitor.vue'),
    props: { standalone: true },
    meta: {
      requiresAuth: true,
      permission: 'distribution.picking.view',
      permissionAliases: ['m.distribusi.pk.view', 'm.operasional.mn.view', 'wms.view'],
      pageTitle: 'Monitoring Picking Gudang'
    }
  },
  { path: '/principal-portal', name: 'principal-portal', component: () => import('@/modules/purchase/pages/PrincipalPortalPage.vue') },
  {
    path: '/login',
    component: () => import('@/app/layouts/AuthLayout.vue'),
    meta: { requiresGuest: true },
    children: [{ path: '', name: 'login', component: () => import('@/modules/auth/pages/LoginPage.vue') }]
  },
  {
    path: '/',
    component: () => import('@/app/layouts/MainLayout.vue'),
    meta: { requiresAuth: true },
    children: [
      { path: 'reports', name: 'report-center', component: () => import('@/modules/reports/pages/ReportCenterPage.vue'), meta: { permission: 'reports.view', pageTitle: 'Pusat Laporan', pageDescription: 'Laporan transaksi dan keuangan sesuai hak akses akun.' } },
      { path: 'reports/orders', name: 'report-orders', component: () => import('@/modules/reports/pages/OperationalReportPage.vue'), meta: { permission: 'distribution.orders.view', reportKind: 'orders', pageTitle: 'Laporan Order Penjualan', pageDescription: 'Ringkasan pesanan, nilai, dan status proses SO.' } },
      { path: 'reports/sales', name: 'report-sales', component: () => import('@/modules/reports/pages/OperationalReportPage.vue'), meta: { permission: 'distribution.invoices.view', reportKind: 'sales', pageTitle: 'Laporan Penjualan', pageDescription: 'Nilai faktur penjualan yang telah terkirim.' } },
      { path: 'reports/purchases', name: 'report-purchases', component: () => import('@/modules/reports/pages/OperationalReportPage.vue'), meta: { permission: 'purchase.orders.view', reportKind: 'purchases', pageTitle: 'Laporan Pembelian', pageDescription: 'Realisasi penerimaan pembelian yang sudah difinalisasi.' } },
      { path: '', name: 'dashboard', component: () => import('@/modules/dashboard/pages/DashboardPage.vue'), meta: { permission: 'dashboard.view' } },
      { path: 'overview/erp-settings', name: 'erp-settings', component: () => import('@/modules/master/pages/ErpSettingsPage.vue'),
        meta: { pageTitle: 'Pengaturan ERP', permission: 'supervisor-sales.callplan.view',
          permissionAliases: ['m.supervisor-sales.kc.view', 'm.master-data.pp.view', 'master.products.view', 'finance.closing.view'] } },
      { path: 'profile', name: 'profile', component: () => import('@/modules/profile/pages/ProfilePage.vue'), meta: { pageTitle: 'Profil Saya', pageDescription: 'Kelola informasi pribadi, foto, dan password akun Anda.' } },
      { path: 'overview/themes', name: 'overview-themes', component: () => import('@/modules/overview/pages/ThemesPage.vue'), meta: { pageTitle: 'Tema', pageDescription: 'Pilih tampilan ERP untuk browser ini.' } },
      { path: 'overview/printer-settings', name: 'overview-printer-settings', component: () => import('@/modules/overview/pages/PrinterSettingsPage.vue'), meta: { permission: 'dashboard.view', pageTitle: 'Setting Printer', pageDescription: 'Atur printer faktur untuk browser dan komputer ini.' } },
      { path: 'master/users', name: 'master-users', component: () => import('@/modules/master/pages/UsersPage.vue'), meta: { permission: 'master.users.view' } },
      { path: 'master/positions', name: 'master-positions', component: () => import('@/modules/master/pages/PositionsPage.vue'), meta: { permission: 'master.positions.view' } },
      { path: 'master/departments', name: 'master-departments', component: () => import('@/modules/master/pages/DepartmentsPage.vue'), meta: { permission: 'master.departments.view' } },
      { path: 'master/customer-types', name: 'master-customer-types', component: () => import('@/modules/master/pages/CustomerTypesPage.vue'), meta: { permission: 'master.customers.view' } },
      {
        path: 'master/price-types',
        name: 'master-price-types',
        component: () => import('@/modules/master/pages/PriceTypesPage.vue'),
        meta: {
          permission: 'master.customers.view',
          pageTitle: 'Master Tipe Harga',
          pageDescription: 'Kelola referensi tipe harga untuk customer, plafon, dan harga jual produk.'
        }
      },
      { path: 'master/sales-types', name: 'master-sales-types', component: () => import('@/modules/master/pages/SalesTypesPage.vue'), meta: { permission: 'master.sales-types.view' } },
      { path: 'master/sales', name: 'master-sales', component: () => import('@/modules/master/pages/SalesPage.vue'), meta: { permission: 'master.sales.view' } },
      { path: 'master/sales-supervisors', name: 'master-sales-supervisors', component: () => import('@/modules/master/pages/SalesSupervisorMapPage.vue'), meta: { permission: 'master.sales-supervisors.view' } },
      { path: 'master/customers', name: 'master-customers', component: () => import('@/modules/master/pages/CustomersPage.vue'), meta: { permission: 'master.customers.view' } },
      { path: 'master/report-templates', name: 'master-report-templates', component: () => import('@/modules/master/pages/ReportTemplatesPage.vue'), meta: { permission: 'm.master-data.pc.view', menuPermission: 'm.master-data.pc.view', pageTitle: 'Template Laporan' } },
      { path: 'master/principals', name: 'master-principals', component: () => import('@/modules/master/pages/PrincipalsPage.vue'), meta: { permission: 'master.products.view' } },
      { path: 'master/principal-rules', name: 'master-principal-rules', component: () => import('@/modules/master/pages/PrincipalRulesPage.vue'), meta: { permission: 'master.principal-rules.view' } },
      { path: 'master/customer-product-rules', name: 'master-customer-product-rules', component: () => import('@/modules/master/pages/CustomerProductRulesPage.vue'), meta: { permission: 'master.customer-product-rules.view' } },
      { path: 'master/regions', name: 'master-regions', component: () => import('@/modules/master/pages/RegionsPage.vue'), meta: { permission: 'master.branches.view' } },
      { path: 'master/companies', name: 'master-companies', component: () => import('@/modules/master/pages/CompaniesPage.vue'), meta: { permission: 'master.branches.view' } },
      { path: 'master/routes', name: 'master-routes', component: () => import('@/modules/master/pages/RoutesPage.vue'), meta: { permission: 'master.branches.view' } },
      { path: 'master/products', name: 'master-products', component: () => import('@/modules/master/pages/ProductsPage.vue'), meta: { permission: 'master.products.view' } },
      { path: 'master/subbrands', name: 'master-subbrands', component: () => import('@/modules/master/pages/SubbrandsPage.vue'), meta: { permission: 'master.products.view', pageTitle: 'Brand & Sub-brand' } },
      { path: 'master/taxes', alias: '/master/ppn', name: 'master-ppn', component: () => import('@/modules/master/pages/ProductPpnPage.vue'), meta: { permission: 'master.products.view', menuPermission: 'm.master-data.pp.view', pageTitle: 'Pajak', pageDescription: 'Tarif PPN, PPH, dan pajak lainnya beserta masa berlakunya.' } },
      { path: 'master/branches', name: 'master-branches', component: () => import('@/modules/master/pages/BranchesPage.vue'), meta: { permission: 'master.branches.view' } },
      { path: 'master/fleets', name: 'master-fleets', component: () => import('@/modules/master/pages/FleetsPage.vue'), meta: { permission: 'master.fleets.view' } },
      { path: 'master/drivers', name: 'master-drivers', component: () => import('@/modules/master/pages/DriversPage.vue'), meta: { permission: 'master.drivers.view' } },
      { path: 'master/helpers', name: 'master-helpers', component: () => import('@/modules/master/pages/HelpersPage.vue'), meta: { permission: 'master.drivers.view' } },
      { path: 'master/closed-periods', name: 'master-closed-periods', component: () => import('@/modules/master/pages/ClosedPeriodsPage.vue'), meta: { permission: 'finance.closing.view' } },
      { path: 'master/budgets', name: 'master-budgets', component: () => import('@/modules/master/pages/BudgetsPage.vue'), meta: { permission: 'master.products.view' } },
      { path: 'master/plafons', name: 'master-plafons', component: () => import('@/modules/master/pages/PlafonsPage.vue'), meta: { permission: 'master.plafons.view' } },
      { path: 'access/roles', name: 'access-roles', component: () => import('@/modules/master/pages/MasterRolePage.vue'), meta: { permission: 'master.roles.view' } },
      { path: 'access/user-features', name: 'access-user-features', component: () => import('@/modules/master/pages/UserFeaturesPage.vue'), meta: { permission: 'master.user-features.view', menuPermission: 'm.akses.fu.view' } },
      { path: 'access/position-features', name: 'access-position-features', component: () => import('@/modules/master/pages/PositionFeaturesPage.vue'), meta: { permission: 'master.position-features.view', menuPermission: 'm.akses.fj.view' } },
      { path: 'data-tools/import-download', name: 'data-tools-import-download', component: () => import('@/modules/data-tools/pages/ImportDownloadDataPage.vue'), meta: { permission: 'distribution.orders.view' } },
      { path: 'data-tools/sales-order-template', name: 'data-tools-sales-order-template', component: () => import('@/modules/data-tools/pages/SalesOrderTemplatePage.vue'), meta: { permission: 'distribution.orders.view', pageTitle: 'Template Order Sales' } },
      {
        path: 'data-tools/legacy-sync-monitor',
        name: 'data-tools-legacy-sync-monitor',
        component: () => import('@/modules/data-tools/pages/LegacySyncMonitorPage.vue'),
        meta: {
          permission: 'distribution.orders.view',
          pageTitle: 'Monitor Sync Legacy'
        }
      },
      {
        path: 'data-tools/import-akasha',
        name: 'data-tools-import-akasha',
        component: () => import('@/modules/data-tools/pages/AkashaSalesOrderImportPage.vue'),
        meta: {
          permission: 'distribution.orders.view',
          importSourceKey: 'tmp',
          importCompanyCode: 'TMP',
          importCompanyLabel: 'TMP',
          importSourceServer: '192.168.5.243',
          pageTitle: 'Import Sales Order Akasha'
        }
      },
      {
        path: 'data-tools/import-akasha-budimas',
        name: 'data-tools-import-akasha-budimas',
        component: () => import('@/modules/data-tools/pages/AkashaSalesOrderImportPage.vue'),
        meta: {
          permission: 'distribution.orders.view',
          importSourceKey: 'budimas',
          importCompanyCode: 'BMM',
          importCompanyLabel: 'Budimas',
          importSourceServer: '192.168.5.242',
          pageTitle: 'Import Sales Order Akasha'
        }
      },
      {
        path: 'data-tools/import-onesky-sosro',
        name: 'data-tools-import-onesky-sosro',
        component: () => import('@/modules/data-tools/pages/AkashaSalesOrderImportPage.vue'),
        meta: {
          permission: 'distribution.orders.view',
          importSourceKey: 'onesky-sosro',
          importSourceFormat: 'onesky_sosro_csv',
          importCompanyCode: 'BMM',
          importCompanyLabel: 'ONESKY : Sosro',
          importSourceServer: 'ONESKY CSV / XLS',
          importPrincipalCode: 'SOSRO',
          importPrincipalName: 'sosro',
          importFileLabel: 'File Faktur ONESKY Sosro (.csv/.xls)',
          importFileAccept: '.csv,.xls,text/csv,application/vnd.ms-excel',
          importUploadLabel: 'Upload File Faktur ONESKY Sosro',
          pageTitle: 'Import ONESKY : Sosro'
        }
      },
      {
        path: 'data-tools/import-godrej',
        name: 'data-tools-import-godrej',
        component: () => import('@/modules/data-tools/pages/AkashaSalesOrderImportPage.vue'),
        meta: {
          permission: 'distribution.orders.view',
          importSourceKey: 'godrej',
          importSourceFormat: 'godrej_rd_txt',
          importCompanyCode: 'BMM',
          importCompanyLabel: 'Godrej',
          importSourceServer: 'RD TXT',
          importPrincipalCode: 'GODREJ',
          importPrincipalName: 'godrej',
          importFileLabel: 'File RD Godrej (.txt/.csv)',
          importFileAccept: '.txt,.csv,text/plain,text/csv',
          importUploadLabel: 'Upload File RD Godrej',
          pageTitle: 'Import Godrej'
        }
      },
      {
        path: 'data-tools/import-bosnet-hidro',
        name: 'data-tools-import-bosnet-hidro',
        component: () => import('@/modules/data-tools/pages/AkashaSalesOrderImportPage.vue'),
        meta: {
          permission: 'distribution.orders.view',
          importSourceKey: 'bosnet-hidro',
          importSourceFormat: 'bosnet_hidro_csv',
          importCompanyCode: 'TMP',
          importCompanyLabel: 'Bosnet Hydro',
          importSourceServer: 'BOSNET CSV',
          importPrincipalCode: 'MFT',
          importPrincipalName: 'mix foodtmp',
          importFileLabel: 'File SI Header + SI Detail Bosnet Hydro (.csv)',
          importFileAccept: '.csv,text/csv',
          importMultipleFiles: true,
          importUploadLabel: 'Upload File Bosnet Hydro',
          pageTitle: 'Import Bosnet Hydro'
        }
      },
      {
        path: 'data-tools/import-dua-kelinci',
        name: 'data-tools-import-dua-kelinci',
        component: () => import('@/modules/data-tools/pages/DuaKelinciImportPage.vue'),
        meta: { permission: 'distribution.orders.view', pageTitle: 'Import Dua Kelinci', stableQueryState: true }
      },
      {
        path: 'purchase/import-dua-kelinci',
        name: 'purchase-import-dua-kelinci',
        component: () => import('@/modules/data-tools/pages/DuaKelinciPurchaseImportPage.vue'),
        meta: { permission: 'purchase.orders.view', pageTitle: 'Import PO Dua Kelinci', stableQueryState: true }
      },
      {
        path: 'data-tools/import-ufit',
        name: 'data-tools-import-ufit',
        component: () => import('@/modules/data-tools/pages/AkashaSalesOrderImportPage.vue'),
        meta: {
          permission: 'distribution.orders.view',
          importSourceKey: 'ufit',
          importSourceFormat: 'ufit_order_txt',
          importCompanyCode: 'BMM',
          importCompanyLabel: 'UFIT',
          importSourceServer: 'UFIT TXT',
          importPrincipalCode: 'UFIT',
          importPrincipalName: 'ufit',
          importFileLabel: 'File H_ORDER + D_ORDER UFIT (.txt)',
          importFileAccept: '.txt,.csv,text/plain,text/csv',
          importMultipleFiles: true,
          importUploadLabel: 'Upload File UFIT',
          pageTitle: 'Import UFIT'
        }
      },
      {
        path: 'data-tools/import-hatari',
        name: 'data-tools-import-hatari',
        component: () => import('@/modules/data-tools/pages/AkashaSalesOrderImportPage.vue'),
        meta: {
          permission: 'distribution.orders.view',
          menuPermission: 'm.data-tools.ht.view',
          importSourceKey: 'hatari',
          importSourceFormat: 'hatari_sfa_xlsx',
          importCompanyCode: 'TMP',
          importCompanyLabel: 'ASW',
          importSourceServer: 'ORDER SFA XLSX',
          importPrincipalCode: '25',
          importPrincipalName: 'asia sakti wahid foods',
          importFileLabel: 'File ORDER SFA ASW (.xlsx)',
          pageTitle: 'Import ASW'
        }
      },
      { path: 'data-tools/dms-import', redirect: { name: 'data-tools-dms-mondelez' } },
      {
        path: 'data-tools/dms-mondelez',
        name: 'data-tools-dms-mondelez',
        component: () => import('@/modules/data-tools/pages/AkashaSalesOrderImportPage.vue'),
        meta: {
          permission: 'distribution.orders.view',
          importSourceKey: 'mondelez',
          importSourceFormat: 'mondelez_dms',
          importCompanyCode: 'TMP',
          importCompanyLabel: 'Mondelez',
          importSourceServer: 'DMS CSV',
          importPrincipalCode: '28',
          importPrincipalName: 'mondelez',
          importFileLabel: 'INVOICE_HDR.csv + INVOICE_DTL.csv, atau satu ZIP',
          importFileAccept: '.csv,.zip',
          importMultipleFiles: true,
          importUploadLabel: 'Faktur DMS',
          pageTitle: 'DMS Mondelez'
        }
      },
      { path: 'ai/assistant', name: 'ai-assistant', component: () => import('@/modules/ai/pages/AiAssistantPage.vue'), meta: { permission: 'ai.assistant.view', pageTitle: 'Budimas Agent', pageDescription: 'Penelusuran dan analisis data ERP dengan akses baca saja.' } },
      {
        path: 'workflow/tasks',
        name: 'workflow-tasks',
        component: () => import('@/modules/workflow/pages/WorkflowCenterPage.vue'),
        meta: {
          permission: 'workflow.tasks.view',
          pageTitle: 'Workflow Center',
          pageDescription: 'Task, approval, PIC, deadline, dan audit lintas modul.'
        }
      },
      { path: 'distribution/orders/:id/edit', name: 'distribution-orders-edit', component: () => import('@/modules/sales-order/pages/SalesOrderCreatePage.vue'), meta: { permission: 'distribution.orders.update', menuPermission: 'm.distribusi.or.update', pageTitle: 'Edit Draf Order' } },
      { path: 'distribution/orders', name: 'distribution-orders', component: () => import('@/modules/distribution/pages/OrdersPage.vue'), meta: { permission: 'distribution.orders.view' } },
      {
        path: 'sales-order',
        name: 'sales-order-list',
        component: () => import('@/modules/sales-order/pages/SalesOrderListPage.vue'),
        meta: {
          permission: 'distribution.orders.view',
          pageTitle: 'Sales Order'
        }
      },
      { path: 'sales-order/create', name: 'sales-order-create', component: () => import('@/modules/sales-order/pages/SalesOrderCreatePage.vue'), meta: { permission: 'distribution.orders.view' } },
      { path: 'sales-order/edit/:id', name: 'sales-order-edit', component: () => import('@/modules/sales-order/pages/SalesOrderCreatePage.vue'), meta: { permission: 'distribution.orders.update', menuPermission: 'm.distribusi.os.update' } },
      { path: 'sales-order/retur', name: 'sales-order-retur', component: () => import('@/modules/sales-order/pages/SalesReturPage.vue'), meta: { permission: 'distribution.orders.view' } },
      { path: 'sales-order/retur-tracking', name: 'sales-order-retur-list', component: () => import('@/modules/sales-order/pages/SalesReturListPage.vue'), meta: { permission: 'distribution.orders.view' } },
      { path: 'sales-order/stock-opname-sales', name: 'sales-order-stock-opname-sales', component: () => import('@/modules/sales-order/pages/SalesStockOpnamePage.vue'), meta: { permission: 'distribution.orders.view', pageTitle: 'Stok Opname Sales', pageDescription: 'Pantau stok opname yang dikirim dari aplikasi Android sales.' } },
      { path: 'sales-order/invoices', name: 'sales-order-invoices', component: () => import('@/modules/sales-order/pages/SalesInvoiceListPage.vue'), meta: { permission: 'distribution.orders.view' } },
      { path: 'sales-canvas/requests', name: 'sales-canvas-requests', component: () => import('@/modules/sales-canvas/pages/CanvasRequestsPage.vue'), meta: { permission: 'distribution.orders.view' } },
      { path: 'sales-canvas/deposits', name: 'sales-canvas-deposits', component: () => import('@/modules/sales-canvas/pages/CanvasDepositsPage.vue'), meta: { permission: 'distribution.orders.view', pageTitle: 'Setoran Canvas', pageDescription: 'Pengajuan setoran dan konfirmasi penerimaan kas atau transfer.' } },
      { path: 'sales-canvas/orders', name: 'sales-canvas-orders', component: () => import('@/modules/sales-canvas/pages/CanvasOrdersPage.vue'), meta: { permission: 'distribution.orders.view' } },
      { path: 'sales-canvas/returns', name: 'sales-canvas-returns', component: () => import('@/modules/sales-canvas/pages/CanvasReturnsPage.vue'), meta: { permission: 'distribution.orders.view', pageTitle: 'Retur Canvas', pageDescription: 'Pengajuan retur, approval, dan pemeriksaan barang kembali.' } },
      {
        path: 'sales-canvas/vouchers',
        name: 'sales-canvas-vouchers',
        component: () => import('@/modules/sales-canvas/pages/CanvasVouchersPage.vue'),
        meta: {
          permission: 'distribution.orders.view',
          pageTitle: 'Voucher Canvas',
          pageDescription: 'Voucher yang berlaku untuk order Canvas beserta ketentuan diskonnya.'
        }
      },
      {
        path: 'sales-canvas/vouchers/manage',
        name: 'sales-canvas-vouchers-manage',
        component: () => import('@/modules/promo/pages/PromoVouchersPage.vue'),
        props: { managementScope: 'canvas' },
        meta: {
          permission: 'distribution.orders.view',
          menuPermission: 'm.sales-canvas.vc.view',
          pageTitle: 'Kelola Voucher Canvas',
          pageDescription: 'CRUD Voucher Canvas pada master voucher yang sama dengan Promo All-In.'
        }
      },
      { path: 'sales-canvas/payments', name: 'sales-canvas-payments', component: () => import('@/modules/sales-canvas/pages/CanvasPaymentsPage.vue'), meta: { permission: 'distribution.orders.view', pageTitle: 'Tagihan Canvas', pageDescription: 'Tagihan customer dan pencatatan pembayaran Order Canvas.' } },
      { path: 'sales-canvas/payment-recap', name: 'sales-canvas-payment-recap', component: () => import('@/modules/sales-canvas/pages/CanvasPaymentRecapPage.vue'), meta: { permission: 'distribution.orders.view', pageTitle: 'Riwayat Canvas', pageDescription: 'Riwayat aktivitas dan pembayaran Canvas.' } },
      { path: 'distribution/picking', name: 'distribution-picking', component: () => import('@/modules/distribution/pages/ShipmentPickingPage.vue'), meta: { permission: 'distribution.picking.view' } },
      { path: 'distribution/invoices', name: 'distribution-invoices', component: () => import('@/modules/distribution/pages/InvoiceDetailPage.vue'), meta: { permission: 'distribution.invoices.view', menuPermission: 'm.distribusi.fk.view' } },
      { path: 'distribution/invoice-revisions', name: 'distribution-invoice-revisions', component: () => import('@/modules/distribution/pages/InvoiceRevisionPage.vue'), meta: { permission: 'distribution.invoices.view' } },
      {
        path: 'distribution/cancel-realization',
        name: 'distribution-cancel-realization',
        component: () => import('@/modules/distribution/pages/CancelRealizationPage.vue'),
        meta: {
          permission: 'distribution.invoices.view',
          permissionAliases: [
            'distribution.cancel-realisasi.view',
            'distribution.cancel-realisasi.create',
            'distribution.cancel-realisasi.edit',
            'distribution.cancel-realisasi.approve',
            'distribution.cancel-realisasi.final-approve'
          ],
          pageTitle: 'Batal Realisasi',
          pageDescription: 'Request, approval, revisi faktur, dan finalisasi pembatalan realisasi secara terkendali.'
        }
      },
      { path: 'distribution/schedules', name: 'distribution-schedules', component: () => import('@/modules/distribution/pages/ScheduleFleetPage.vue'), meta: { permission: 'distribution.schedules.view' } },
      {
        path: 'distribution/helper-driver',
        name: 'distribution-helper-driver',
        redirect: { name: 'distribution-fleet-management' },
        meta: { permission: 'distribution.schedules.view' }
      },
      {
        path: 'distribution/fleet-management',
        name: 'distribution-fleet-management',
        component: () => import('@/modules/distribution/pages/FleetManagementPage.vue'),
        meta: {
          permission: 'distribution.schedules.view',
          pageTitle: 'Monitoring Armada',
          pageDescription: 'Pantau perjalanan, manifest, GPS armada, POD, dan jadwal maintenance.'
        }
      },
      { path: 'distribution/history', name: 'distribution-history', component: () => import('@/modules/distribution/pages/DistributionHistoryPage.vue'), meta: { permission: 'distribution.invoices.view' } },
      { path: 'distribution/driver-expenses', name: 'distribution-driver-expenses', component: () => import('@/modules/distribution/pages/DriverExpensesPage.vue'), meta: { permission: 'distribution.schedules.view' } },
      {path:'finance/accounting-settings',name:'finance-accounting-settings',component:financeWorkspacePage(()=>import('@/modules/finance/pages/AccountingSettingsPage.vue')),meta:{pageDescription:'Perusahaan, cabang, periode, dan pengaturan pembukuan.',permission:'finance.accounting-settings.view',pageTitle:'Pengaturan Accounting'}},
      { path: 'finance/trial-balance', name:'finance-trial-balance', component:financeWorkspacePage(()=>import('@/modules/finance/pages/AccountingReportPage.vue')),meta:{pageDescription:'Saldo akun dan total debit-kredit pada periode pilihan.',permission:'finance.trial-balance.view',pageTitle:'Neraca Saldo',accountingReport:'trial-balance'} },
      { path: 'finance/cash-flow', name:'finance-cash-flow', component:financeWorkspacePage(()=>import('@/modules/finance/pages/AccountingReportPage.vue')),meta:{pageDescription:'Penerimaan dan pengeluaran kas dari jurnal yang sudah dibukukan.',permission:'finance.cash-flow.view',pageTitle:'Arus Kas',accountingReport:'cash-flow'} },
      { path: 'finance/coa', name: 'finance-coa', component: financeWorkspacePage(() => import('@/modules/finance/pages/CoaPage.vue')), meta: {pageDescription:'Bagan akun, subakun principal, dan saldo berjalan.', pageTitle: 'Chart Of Account', permission: 'finance.recap.view' } },
      { path: 'finance/employee-advances', name: 'finance-employee-advances', component: () => import('@/modules/finance/pages/EmployeeAdvancePage.vue'), meta: { permission: 'finance.employee-advances.view' } },
      { path: 'finance/opening-balance', name: 'finance-opening-balance', component: financeWorkspacePage(() => import('@/modules/finance/pages/OpeningBalancePage.vue')), meta: { pageTitle: 'Saldo Awal', permission: 'finance.recap.view' } },
      { path: 'finance/inventaris', name: 'finance-inventaris', component: financeWorkspacePage(() => import('@/modules/finance/pages/InventoryAssetsPage.vue')), meta: { permission: 'finance.recap.view', pageTitle: "Aset Tetap", pageDescription: 'Kelola aset tetap dan jadwal penyusutan fiskal.' } },
      { path: 'finance/revision-configuration', name: 'finance-revision-configuration', component: financeWorkspacePage(() => import('@/modules/finance/pages/FinanceRevisionConfigurationPage.vue')), meta: { permission: 'finance.accounting-config.update',permissionAliases:['finance.journal-settings.update','m.finance.js.update'],pageTitle:'Pengaturan Jurnal Program & Aset' } },
      { path: 'finance/journal-review', redirect: { name: 'finance-journal' } },
      { path: 'finance/journal-settings', name: 'finance-journal-settings', component: financeWorkspacePage(() => import('@/modules/finance/pages/ManualJournalPage.vue')), meta: { permission: 'finance.recap.view' } },
      { path: 'finance/manual-journal', redirect: '/finance/journal-settings' },
      { path: 'finance/journal', name: 'finance-journal', component: financeWorkspacePage(() => import('@/modules/finance/pages/JournalPage.vue')), meta: {pageDescription:'Catatan transaksi, rincian akun, dan status pembukuan.', pageTitle: 'Jurnal', permission: 'finance.recap.view' } },
      { path: 'finance/company-bank-accounts', name: 'finance-company-bank-accounts', component: financeWorkspacePage(() => import('@/modules/finance/pages/CompanyBankAccountsPage.vue')), meta: { permission: 'finance.company-bank-accounts.view' } },
      { path: 'finance/credit-note', name: 'finance-credit-note', component: financeWorkspacePage(() => import('@/modules/finance/pages/CreditNotePage.vue')), meta: { permission: 'finance.recap.view' } },
      {path:"finance/bank-mutations",redirect:"/finance/bank-input"},
      { path: 'finance/profit-loss', name: 'finance-profit-loss', component: financeWorkspacePage(() => import('@/modules/finance/pages/ProfitLossPage.vue')), meta: {pageDescription:'Pendapatan, beban, dan laba usaha antarperiode.', pageTitle: 'Laba Rugi', permission: 'finance.recap.view' } },
      { path: 'finance/valued-stock-card', name: 'finance-valued-stock-card', component: financeWorkspacePage(() => import('@/modules/finance/pages/ValuedStockCardPage.vue')), meta: { pageTitle: 'Kartu Stok', permission: 'finance.recap.view' } },
      { path: 'finance/balance-sheet', name: 'finance-balance-sheet', component: financeWorkspacePage(() => import('@/modules/finance/pages/BalanceSheetPage.vue')), meta: {pageDescription:'Posisi aset, kewajiban, dan ekuitas antarperiode.', pageTitle: 'Neraca', permission: 'finance.recap.view' } },
      { path: 'finance/customer-receivable-balances', name: 'finance-customer-receivable-balances', component: () => import('@/modules/finance/pages/CustomerReceivableBalancePage.vue'), meta: { permission: 'finance.receivables.view', menuPermission: 'm.finance.sp.view', pageTitle: 'Kartu Piutang Customer' } },
      { path: 'finance/receivables', name: 'finance-receivables', component: () => import('@/modules/finance/pages/ReceivablesPage.vue'), meta: { permission: 'finance.receivables.view' } },
      { path: 'finance/receipt-workflow', name: 'finance-receipt-workflow', component: financeWorkspacePage(() => import('@/modules/finance/pages/ReceiptWorkflowPage.vue')), meta: {pageDescription:'Alokasi sumber dana dan pelunasan piutang customer.', permission: 'finance.receipts.view', workflowTab: 'receipts', pageTitle: "Pembayaran Piutang" } },
      { path: 'finance/receipt-cash', name: 'finance-receipt-cash', component: financeWorkspacePage(() => import('@/modules/finance/pages/ReceiptWorkflowPage.vue')), meta: {pageDescription:'Penerimaan setoran tunai dan persetujuan kasir.', permission: 'finance.funds.view', workflowTab: 'cash', pageTitle: "Penerimaan Kas" } },
      { path: 'finance/receipt-transfer', name: 'finance-receipt-transfer', component: financeWorkspacePage(() => import('@/modules/finance/pages/ReceiptWorkflowPage.vue')), meta: {pageDescription:'Penerimaan bank dan ketersediaan dana untuk pembayaran.', permission: 'finance.funds.view', workflowTab: 'transfer', pageTitle: "Penerimaan Bank" } },
      { path: 'finance/bank-input', name: 'finance-bank-input', component: financeWorkspacePage(() => import('@/modules/finance/pages/ReceiptWorkflowPage.vue')), meta: {pageDescription:'Pencatatan mutasi dan pencocokan penerimaan bank.', permission: 'finance.bank-input.view', workflowTab: 'bank-input', pageTitle: "Rekonsiliasi Bank" } },
      { path: 'finance/giro-deposits', name: 'finance-giro-deposits', component: financeWorkspacePage(() => import('@/modules/finance/pages/ReceiptWorkflowPage.vue')), meta: {pageDescription:'Penerimaan, pencairan, dan penolakan bilyet giro.', permission: 'finance.funds.view', workflowTab: 'giro', pageTitle: "Bilyet Giro" } },
      { path: 'finance/receipt-cancellation', name: 'finance-receipt-cancellation', component: financeWorkspacePage(() => import('@/modules/finance/pages/ReceiptWorkflowPage.vue')), meta: { permission: 'finance.receipts.view', workflowTab: 'cancel', pageTitle: "Pembatalan Pembayaran" } },
      { path: 'finance/payment-workflow-settings', name: 'finance-payment-workflow-settings', component: financeWorkspacePage(() => import('@/modules/finance/pages/ReceiptWorkflowPage.vue')), meta: { permission: 'finance.workflow.configure', workflowTab: 'settings', pageTitle: "Pengaturan Pembayaran" } },
      { path: 'finance/payment-fees', name: 'finance-payment-fees', component: financeWorkspacePage(() => import('@/modules/finance/pages/ReceiptWorkflowPage.vue')), meta: { permission: 'finance.fees.view', workflowTab: 'fees', pageTitle: 'Master Biaya Lain' } },
      { path: 'finance/payment-workflow-journals', redirect: '/finance/journal' },
      { path: 'sales-order/receipt-lph', redirect: '/finance/lph' },
      { path: 'finance/payments', redirect: '/finance/receipt-workflow' },
      {
        path: 'finance/canvas-receivables',
        name: 'finance-canvas-receivables',
        component: () => import('@/modules/finance/pages/CanvasReceivablesPage.vue'),
        meta: {
          permission: 'finance.recap.view',
          menuPermission: 'm.finance.kw.view',
          pageTitle: 'Piutang Canvas Finance',
          pageDescription: 'Rekap claim Canvas, catat bukti penerimaan, dan finalisasi tanpa memakai faktur Sales Order.'
        }
      },
      {
        path: 'finance/customer-advances',
        name: 'finance-customer-advances',
        component: financeWorkspacePage(() => import('@/modules/finance/pages/CustomerAdvancePage.vue')),
        meta: {
          permission: 'finance.recap.view',
          pageTitle: 'Uang Muka Customer',
          pageDescription: 'Saldo uang muka dari kelebihan kuitansi dan mutasi bank customer.'
        }
      },
      {path:"finance/recap",redirect:"/finance/receipt-workflow"},
      {path:"finance/payment-cancellation",redirect:"/finance/receipt-cancellation"},
      {path:"finance/cash-deposits",redirect:"/finance/receipt-cash"},
      {path:"finance/noncash-deposits",redirect:"/finance/receipt-transfer"},
      { path: 'finance/cashier-reports', name: 'finance-cashier-reports', component: () => import('@/modules/finance/pages/CashierReportPage.vue'), meta: { permission: 'finance.recap.view' } },
      { path: 'finance/cashier-expenses', name: 'finance-cashier-expenses', component: () => import('@/modules/finance/pages/CashierExpensePage.vue'), meta: { permission: 'finance.recap.view' } },
      { path: 'finance/accounting-transactions', name: 'finance-accounting-transactions', component: () => import('@/modules/finance/pages/AccountingTransactionPage.vue'), meta: { permission: 'finance.recap.view' } },
      { path: 'finance/sales-billing-letters', redirect: '/finance/receipt-workflow' },
      { path: 'finance/lph', name: 'finance-lph', component: financeWorkspacePage(() => import('@/modules/finance/pages/LphPage.vue')), meta: {pageDescription:'Penyerahan, pengembalian, dan rekonsiliasi nota penagihan.', pageTitle: 'Lembar Penagihan Harian', permission: 'finance.recap.view' } },
      { path: 'finance/general-ledger', name: 'finance-general-ledger', component: financeWorkspacePage(() => import('@/modules/finance/pages/GeneralLedgerPage.vue')), meta: {pageDescription:'Saldo awal, mutasi, dan saldo akhir setiap akun.', pageTitle: 'Buku Besar', permission: 'finance.recap.view' } },
      { path: 'finance/tax', name: 'finance-tax', component: () => import('@/modules/finance/pages/TaxPage.vue'), meta: { permission: 'finance.recap.view' } },
      {path:"finance/deposit-finalization",redirect:"/finance/receipt-cash"},
      { path: 'reports/route-customers', name: 'reports-route-customers', component: () => import('@/modules/reports/pages/RouteCustomerReportPage.vue'), meta: { permission: 'distribution.orders.view', pageTitle: 'Rute Customer', pageDescription: 'Daftar rute, customer, polyline map, dan estimasi perjalanan.' } },
      { path: 'purchase/principal-claims', name: 'principal-claims', component: () => import('@/modules/finance/components/FinanceProgramGateway.vue'), props:{kind:'claims',legacy:'claims'}, meta: { permission: 'purchase.principal-claims.view' } },
      { path: 'purchase/returns', name: 'principal-returns', component: () => import('@/modules/purchase/pages/PrincipalClaimsPage.vue'), meta: { permission: 'purchase.returns.view' } },
      { path: 'purchase/principal-accounts', name: 'principal-accounts', component: () => import('@/modules/purchase/pages/PrincipalClaimsPage.vue'), meta: { permission: 'purchase.principal-accounts.view' } },
      { path: 'purchase/orders', name: 'purchase-orders', component: () => import('@/modules/purchase/pages/PurchaseOrdersPage.vue'), meta: { permission: 'purchase.orders.view' } },
      { path: 'purchase/orders/create', name: 'purchase-orders-create', component: () => import('@/modules/purchase/pages/PurchaseOrderCreatePage.vue'), meta: { permission: 'purchase.orders.create' } },
      { path: 'purchase/orders/edit/:id', name: 'purchase-orders-edit', component: () => import('@/modules/purchase/pages/PurchaseOrderCreatePage.vue'), meta: { permission: 'purchase.orders.update' } },
      { path: 'purchase/order-reports', redirect: '/reports/purchases' },
      { path: 'purchase/branch-requests/create', redirect: '/purchase/orders/create' },
      { path: 'purchase/branch-requests', redirect: '/purchase/orders' },
      { path: 'purchase/order-confirmations', name: 'purchase-order-confirmations', component: () => import('@/modules/purchase/pages/PurchaseOrderConfirmationPage.vue'), meta: { permission: 'purchase.order-confirmations.approve' } },
      { path: 'purchase/receipts', name: 'purchase-receipts', component: () => import('@/modules/purchase/pages/PurchaseReceiptsPage.vue'), meta: { permission: 'purchase.receipts.view', menuPermission: 'm.purchase.pb.view' } },
      { path: 'purchase/receipts/create', name: 'purchase-receipts-create', component: () => import('@/modules/purchase/pages/PurchaseReceiptCreatePage.vue'), meta: { permission: 'purchase.receipts.create' } },
      { path: 'purchase/confirmations', name: 'purchase-confirmations', component: () => import('@/modules/purchase/pages/PurchaseConfirmationPage.vue'), meta: { permission: 'purchase.confirmations.approve' } },
      { path: 'purchase/bills', name: 'purchase-bills', component: () => import('@/modules/purchase/pages/PurchaseBillsPage.vue'), meta: { permission: 'purchase.bills.view' } },
      { path: 'promo', redirect: () => resolvePromoLanding() },
      { path: 'promo/all-in', name: 'promo-all-in', component: () => import('@/modules/promo/pages/UnifiedPromoPage.vue'), meta: { permission: 'distribution.orders.view' } },
      { path: 'promo/claim-categories', redirect: { name: 'promo-all-in' } },
      { path: 'promo/vouchers', name: 'promo-vouchers', component: () => import('@/modules/promo/pages/PromoVouchersPage.vue'), meta: { menuPermission: 'm.promo.pa.view', permission: 'distribution.orders.view' } },
      { path: 'promo/vouchers/monitoring', name: 'promo-vouchers-monitoring', component: () => import('@/modules/promo/pages/PromoVoucherMonitoringPage.vue'), meta: { menuPermission: 'm.promo.pa.view', permission: 'distribution.orders.view' } },
      { path: 'promo/vouchers/by-product', name: 'promo-vouchers-by-product', component: () => import('@/modules/promo/pages/PromoVoucherByProductPage.vue'), meta: { menuPermission: 'm.promo.pa.view', permission: 'distribution.orders.view' } },
      { path: 'promo/vouchers/approval', name: 'promo-vouchers-approval', component: () => import('@/modules/promo/pages/PromoVoucherApprovalPage.vue'), meta: { menuPermission: 'm.promo.pa.view', permission: 'distribution.orders.view' } },
      { path: 'promo/trade-cashback', redirect: { name: 'promo-all-in' } },
      { path: 'promo/claims', name: 'promo-claims', redirect: { name: 'promo-claims-create', query: { tab: 'pengajuan' } } },
      { path: 'promo/claims/approval', name: 'promo-claims-approval', component: () => import('@/modules/finance/components/FinanceProgramGateway.vue'), props:{kind:'promo',legacy:'promoApproval',viewMode:'approval'}, meta: { pageTitle: 'Approval Promo Klaim', pageDescription: 'Antrean pengajuan yang menunggu keputusan.', permission: 'distribution.orders.view', menuPermission: 'm.promo.ap.view' } },
      { path: 'promo/claims/create', name: 'promo-claims-create', component: () => import('@/modules/finance/components/FinanceProgramGateway.vue'), props:{kind:'promo',legacy:'promoCreate',viewMode:'submission'}, meta: { pageTitle: 'Ajukan Klaim Promo', pageDescription: 'Pengajuan dari realisasi Promo All-in yang sudah selesai.', permission: 'distribution.orders.view', menuPermission: 'm.promo.jk.view' } },
      { path: 'promo/kasbon', name: 'promo-kasbon', redirect: { name: 'promo-kasbon-create' } },
      { path: 'promo/kasbon/create', name: 'promo-kasbon-create', component: () => import('@/modules/finance/components/FinanceProgramGateway.vue'), props:{kind:'kasbon',legacy:'kasbonCreate',viewMode:'submission'}, meta: { pageTitle: 'Ajukan Kasbon Klaim', permission: 'distribution.orders.view', menuPermission: 'm.promo.ak.view' } },
      { path: 'wms', name: 'wms-dashboard', component: () => import('@/modules/wms/pages/WmsDashboardPage.vue'), meta: { permission: 'wms.view', wmsSection: 'monitoring', pageTitle: 'WMS Monitoring', pageDescription: 'Inventory rak, incoming, picking, loading, dropping, transfer rak, transaksi, dan alert gudang.' } },
      { path: 'wms/rak-3d', name: 'wms-rak-3d', component: () => import('@/modules/wms/pages/WmsRack3DPage.vue'), meta: { permission: 'wms.view', pageTitle: 'Rak 3D WMS', pageDescription: 'Visual lokasi rak, isi rak, status aktif, dan alur perpindahan palet gudang.' } },
      { path: 'wms/master-gudang', name: 'wms-master-gudang', component: () => import('@/modules/wms/pages/WarehouseMasterPage.vue'), meta: { permission: 'm.operasional.mg.view', pageTitle: 'Master Gudang' } },
      { path: 'wms/master-rak', name: 'wms-master-rak', component: () => import('@/modules/wms/pages/WmsDashboardPage.vue'), meta: { permission: 'm.operasional.mr.view', wmsSection: 'racks', pageTitle: 'Master Rak WMS', pageDescription: 'Kelola master rak gudang dan status aktif rak.' } },
      { path: 'wms/master-stok', name: 'wms-master-stok', component: () => import('@/modules/wms/pages/StockMasterPage.vue'), meta: { permission: 'wms.pallets.view', menuPermission: 'm.operasional.mp.view', pageTitle: 'Master Stok' } },
      { path: 'wms/master-pallet', name: 'wms-master-pallet', component: () => import('@/modules/wms/pages/WmsDashboardPage.vue'), meta: { permission: 'wms.pallets.view', wmsSection: 'pallets', pageTitle: 'Master Pallet WMS', pageDescription: 'Kelola pallet, batas berat, batas qty, dan status pemakaian pallet.' } },
      { path: 'wms/penyesuaian-stok', name: 'wms-penyesuaian-stok', component: () => import('@/modules/wms/pages/WmsDashboardPage.vue'), meta: { permission: 'wms.view', menuPermission: 'm.operasional.mn.view', wmsSection: 'transfer', pageTitle: 'Penyesuaian Stok' } },
      { path: 'wms/penempatan', name: 'wms-penempatan', component: () => import('@/modules/wms/pages/WmsDashboardPage.vue'), meta: { permission: 'wms.view', wmsSection: 'placements', pageTitle: 'Penempatan Barang WMS', pageDescription: 'Kelola penempatan barang di rak dan penyesuaian stok rak.' } },
      { path: 'stock-transfer', name: 'stock-transfer-list', component: () => import('@/modules/stock-transfer/pages/TransferListPage.vue'), meta: { permission: 'stock-transfer.view' } },
      { path: 'stock-transfer/create', name: 'stock-transfer-create', component: () => import('@/modules/stock-transfer/pages/TransferCreatePage.vue'), meta: { permission: 'stock-transfer.create' } },
      { path: 'stock-transfer/detail', name: 'stock-transfer-detail', component: () => import('@/modules/stock-transfer/pages/TransferDetailPage.vue'), meta: { permission: 'stock-transfer.view' } },
      { path: 'stock-transfer/confirmations', name: 'stock-transfer-confirmations', component: () => import('@/modules/stock-transfer/pages/TransferProcessPage.vue'), meta: { permission: 'stock-transfer.view', processMode: 'confirmation' } },
      { path: 'stock-transfer/shipments', name: 'stock-transfer-shipments', component: () => import('@/modules/stock-transfer/pages/TransferProcessPage.vue'), meta: { permission: 'stock-transfer.view', processMode: 'shipment' } },
      { path: 'stock-transfer/receipts', name: 'stock-transfer-receipts', component: () => import('@/modules/stock-transfer/pages/TransferProcessPage.vue'), meta: { permission: 'stock-transfer.view', processMode: 'receipt' } },
      { path: 'stock-transfer/shipment-status', name: 'stock-transfer-shipment-status', component: () => import('@/modules/stock-transfer/pages/TransferProcessPage.vue'), meta: { permission: 'stock-transfer.view', processMode: 'status' } },
      { path: 'stock-transfer/escalations', name: 'stock-transfer-escalations', component: () => import('@/modules/stock-transfer/pages/TransferProcessPage.vue'), meta: { permission: 'stock-transfer.view', processMode: 'escalation' } },
      { path: 'stock-opname', name: 'stock-opname-list', component: () => import('@/modules/stock-opname/pages/StockOpnameListPage.vue'), meta: { permission: 'stock-opname.view', pageTitle: 'Stok Opname', pageDescription: 'Daftar stok opname, detail produk, dan approval operasional.' } },
      { path: 'stock-opname/create', name: 'stock-opname-create', component: () => import('@/modules/stock-opname/pages/StockOpnameCreatePage.vue'), meta: { permission: 'stock-opname.create' } },
      { path: 'stock-opname/report', name: 'stock-opname-report', component: () => import('@/modules/stock-opname/pages/StockReportPage.vue'), meta: { permission: 'stock-opname.view' } },
      { path: 'stock-opname/escalations', name: 'stock-opname-escalations', component: () => import('@/modules/stock-opname/pages/StockOpnameEscalationPage.vue'), meta: { permission: 'stock-opname.view' } },
      { path: 'supervisor-sales/dashboard', name: 'supervisor-sales-dashboard', component: () => import('@/modules/supervisor-sales/pages/SupervisorDashboardPage.vue'), meta: { permission: 'supervisor-sales.dashboard.view' } },
      { path: 'supervisor-sales/visits', name: 'supervisor-sales-visits', component: () => import('@/modules/supervisor-sales/pages/SupervisorVisitSalesPage.vue'), meta: { permission: 'supervisor-sales.visits.view' } },
      { path: 'supervisor-sales/performance-checklist', name: 'supervisor-sales-performance-checklist', component: () => import('@/modules/supervisor-sales/pages/SupervisorPerformanceChecklistPage.vue'), meta: { permission: 'supervisor-sales.performance-checklist.view', pageTitle: 'Checklist Kinerja Sales' } },
      { path: 'supervisor-sales/customer-map', name: 'supervisor-sales-customer-map', component: () => import('@/modules/supervisor-sales/pages/SupervisorCustomerMapPage.vue'), meta: { permission: 'supervisor-sales.visits.view', pageTitle: 'Mapping Customer', pageDescription: 'Peta customer supervisor, histori order barang, frekuensi pembelian, dan status tidak order 30 hari.' } },
      { path: 'supervisor-sales/callplan-calendar', name: 'supervisor-sales-callplan-calendar', component: () => import('@/modules/supervisor-sales/pages/SupervisorCallplanCalendarPage.vue'), meta: { permission: 'supervisor-sales.callplan.view', pageTitle: 'Kalender Call Plan Sales', pageDescription: 'Supervisor melihat beban callplan sales per hari dalam bentuk kalender bulanan.' } },
      { path: 'supervisor-sales/callplan-settings', name: 'supervisor-sales-callplan-settings', component: () => import('@/modules/supervisor-sales/pages/SupervisorCallPlanSettingsPage.vue'), meta: { permission: 'supervisor-sales.callplan-settings.view', pageTitle: 'Pengaturan Call Plan', pageDescription: 'Kelola jadwal kunjungan sales dalam penugasan supervisor.' } },
      { path: 'supervisor-sales/stock-opname-monitor', name: 'supervisor-sales-stock-opname-monitor', component: () => import('@/modules/supervisor-sales/pages/SupervisorStockOpnameMonitorPage.vue'), meta: { permission: 'supervisor-sales.stock-opname-monitor.view', pageTitle: 'Monitoring Stok Opname', pageDescription: 'Area supervisor sales untuk memantau stok opname dari aktivitas kunjungan dan tindak lanjut tim sales.' } },
      { path: 'supervisor-sales/sales-target-settings', name: 'supervisor-sales-target-settings', component: () => import('@/modules/supervisor-sales/pages/SupervisorSalesTargetSettingsPage.vue'), meta: { permission: 'supervisor-sales.targets.update', pageTitle: 'Setting Target Sales', pageDescription: 'Halaman supervisor sales untuk menyusun target penjualan dan distribusi target ke tim sales.' } },
      { path: 'supervisor-sales/omset-target-monitor', name: 'supervisor-sales-omset-target-monitor', component: () => import('@/modules/supervisor-sales/pages/SupervisorOmsetTargetMonitorPage.vue'), meta: { permission: 'supervisor-sales.targets.view', pageTitle: 'Monitoring Target Omset', pageDescription: 'Halaman supervisor sales untuk memantau capaian omset terhadap target sales per periode.' } },
      { path: 'supervisor-sales/retur-approval', name: 'supervisor-sales-retur-approval', redirect: { name: 'sales-order-retur-list' }, meta: { permission: 'distribution.orders.view' } },
      { path: 'supervisor-sales/attendance', name: 'supervisor-sales-attendance', component: () => import('@/modules/supervisor-sales/pages/SupervisorSalesAttendancePage.vue'), meta: { permission: 'supervisor-sales.attendance.view', pageTitle: 'Absensi Sales', pageDescription: 'Ringkasan kehadiran, check-in, dan kedisiplinan lapangan untuk tim sales.' } },
      { path: 'supervisor-sales/kasbon', name: 'supervisor-sales-kasbon', component: () => import('@/modules/finance/components/FinanceProgramGateway.vue'), props: { kind: 'kasbon', legacy: 'kasbonApproval', viewMode: 'approval' }, meta: { permission: 'supervisor-sales.kasbon.approve', menuPermission: 'm.supervisor-sales.kb.view', permissionAliases: ['promo.kasbon.approve'], pageTitle: 'Approval Kasbon' } },
      { path: 'supervisor-sales/doi-analysis', name: 'supervisor-sales-doi-analysis', component: () => import('@/modules/supervisor-sales/pages/SupervisorDoiAnalysisPage.vue'), meta: { permission: 'supervisor-sales.doi.view', pageTitle: 'Analisa DOI', pageDescription: 'Analisa DOI untuk membantu supervisor sales membaca pergerakan stok dan kebutuhan follow-up.' } },
      { path: 'supervisor-sales/audit-log', name: 'supervisor-sales-audit-log', component: () => import('@/modules/supervisor-sales/pages/SupervisorAuditLogPage.vue'), meta: { permission: 'supervisor-sales.audit.view', pageTitle: 'Audit Log Supervisor', pageDescription: 'Jejak approval, perubahan target, callplan, stok opname, kasbon, dan analisa supervisor.' } }
    ]
  }
];

const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior(to, from, savedPosition) {
    if (savedPosition) return savedPosition;
    return { top: 0 };
  }
});

setupAuthGuard(router);

export default router;
