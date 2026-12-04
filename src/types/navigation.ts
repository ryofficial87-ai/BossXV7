export type NavMenuId =
  | 'dashboard'
  | 'accesskey'
  | 'deposit'
  | 'withdrawal'
  | 'p2p'
  | 'market'
  | 'square'
  | 'chatroom'
  | 'referral'
  | 'setting';

export interface NavMenuItem {
  id: NavMenuId;
  label: string;
  description: string;
}

export const NAV_MENUS: NavMenuItem[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    description: 'Ringkasan utama ekosistem master access BossX',
  },
  {
    id: 'accesskey',
    label: 'AccessKey',
    description: 'Pengelolaan kunci akses dan otorisasi node',
  },
  {
    id: 'deposit',
    label: 'Deposit',
    description: 'Isi saldo BossX atau USDT ke dompet validator',
  },
  {
    id: 'withdrawal',
    label: 'Withdrawal',
    description: 'Tarik saldo BossX atau USDT ke dompet eksternal',
  },
  {
    id: 'p2p',
    label: 'Peer to Peer',
    description: 'Transfer BossX antar akun validator menggunakan @uid',
  },
  {
    id: 'market',
    label: 'Internal Market',
    description: 'Jual beli BossX & USDT internal serta pantau pasar BTC/USDT live dari Binance',
  },
  {
    id: 'square',
    label: 'BossX News',
    description: 'Feed berita resmi Binance, pasar kripto real-time, dan diskusi validator BossX',
  },
  {
    id: 'chatroom',
    label: 'Chat Room',
    description: 'Ruang diskusi real-time antar validator BossX lintas topik',
  },
  {
    id: 'referral',
    label: 'Referral',
    description: 'Undang validator baru menggunakan kode referral @uid dan klaim bonus BossX',
  },
  {
    id: 'setting',
    label: 'Setting',
    description: 'Pengaturan tampilan dan preferensi akun BossX',
  },
];
