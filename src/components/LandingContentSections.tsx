import {ArrowUpRight, ChevronDown} from 'lucide-react';
import {useState} from 'react';

interface LandingContentSectionsProps {
  onSelectAuthMode: (mode: 'login' | 'register') => void;
}

interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

const FAQ_ITEMS: FaqItem[] = [
  {
    id: 'what-is-bossx',
    question: 'Apa itu BossX Master Access?',
    answer:
      'BossX Master Access adalah platform validasi node dan manajemen aset digital BossX dalam satu kokpit terpadu. Pengguna mengaktifkan kontrak validasi berdurasi 40.000.000 detik menggunakan Access Key unik untuk memperoleh distribusi reward otomatis setiap 60 detik.',
  },
  {
    id: 'purchase-and-fee',
    question: 'Berapa minimal pembelian Access Key dan batas maksimal per akun?',
    answer:
      'Minimal pembelian 1 Access Key adalah 10 BossX dengan biaya pembuatan sebesar 1 BossX. Setiap akun dapat memiliki maksimal hingga 5 Access Key dengan nilai stake dan masa kontrak 40.000.000 detik masing-masing (tanpa pengembalian pokok setelah kontrak selesai).',
  },
  {
    id: 'daily-schedule',
    question: 'Bagaimana aturan jadwal validasi harian dan Auto-Stop pukul 06:00:00?',
    answer:
      'Node validasi berhenti otomatis setiap hari pukul 06:00:00 untuk sinkronisasi harian. Validator cukup menekan tombol Power ON 1 kali mulai pukul 06:00:01 untuk menjalankan kembali seluruh slot Access Key yang kontraknya masih aktif.',
  },
  {
    id: 'claim-and-withdraw',
    question: 'Kapan reward validasi dapat dicairkan ke wallet?',
    answer:
      'Reward yang masuk ke saldo Reward Validasi setiap 60 detik dapat diklaim ke My Wallet Balance kapan saja tanpa syarat nominal minimal. Saldo BossX atau USDT kemudian dapat ditransaksikan di Internal Market, ditransfer via P2P @uid, maupun ditarik melalui menu Withdrawal.',
  },
  {
    id: 'referral-bonus',
    question: 'Bagaimana cara kerja program Referral 5%?',
    answer:
      'Setiap validator memiliki kode dan tautan referral unik berbasis @uid. Setiap kali validator yang Anda undang membeli Access Key ke-1 hingga ke-5, Anda berhak mengklaim bonus sebesar 5% dari nilai pembelian Access Key tersebut.',
  },
];

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Daftar Akun Validator',
    description:
      'Buat akun menggunakan Google, Username, atau Email untuk mendapatkan identitas @uid serta dompet internal USDT dan BOSSX.',
  },
  {
    step: '02',
    title: 'Siapkan Saldo & Generate Access Key',
    description:
      'Lakukan deposit atau konversi saldo BossX, lalu beli Access Key 25 karakter pada menu AccessKey dengan minimal pembelian 10 BossX (fee 1 BossX).',
  },
  {
    step: '03',
    title: 'Redeem Key & Aktifkan Power ON',
    description:
      'Tukarkan kode Access Key pada Dashboard untuk mengunci kontrak 40.000.000 detik, kemudian tekan tombol Power ON agar validasi mulai berjalan.',
  },
  {
    step: '04',
    title: 'Pantau Auto-Claim & Kelola Aset',
    description:
      'Reward masuk otomatis setiap 60 detik ke saldo validator dan dapat diklaim ke wallet kapan saja untuk ditukar di Internal Market atau ditransfer via P2P.',
  },
] as const;

export function LandingContentSections({
  onSelectAuthMode,
}: LandingContentSectionsProps) {
  const [openFaqId, setOpenFaqId] = useState<string>(FAQ_ITEMS[0].id);

  return (
    <div className="mt-16 w-full space-y-20 border-t border-slate-200/80 pt-14 dark:border-white/[0.08] lg:mt-20 lg:pt-16">
      {/* 1. Tentang BossX (Proposition + Key Parameters) */}
      <section
        id="tentang-bossx"
        aria-labelledby="tentang-bossx-heading"
        className="scroll-mt-24 grid grid-cols-1 items-start gap-8 lg:grid-cols-12 lg:gap-12"
      >
        <div className="lg:col-span-6">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#9A7426] dark:text-[#E8C76A]">
            Tentang BossX
          </p>
          <h2
            id="tentang-bossx-heading"
            className="mt-2.5 max-w-xl font-display text-2xl font-extrabold leading-tight tracking-tight text-slate-900 text-balance dark:text-slate-100 sm:text-3xl"
          >
            Platform validasi Master Access dengan perhitungan transparan dan kontrol aset penuh.
          </h2>
          <p className="mt-4 max-w-xl text-sm leading-relaxed text-slate-600 dark:text-slate-300 sm:text-[15px]">
            BossX dirancang untuk memudahkan calon validator mengelola kontrak node harian tanpa konfigurasi server yang rumit. Mulai dari pembelian Access Key, pemantauan reward per detik, hingga transaksi antar pengguna tersedia langsung di satu tempat.
          </p>
          <p className="mt-3 max-w-xl text-sm leading-relaxed text-slate-600 dark:text-slate-300 sm:text-[15px]">
            Setiap aktivitas tercatat secara otomatis dalam log sistem dan diawasi oleh riwayat aktivasi harian, sehingga pemilik akun selalu mengetahui status kontrak, skor kedisiplinan, serta posisi saldo secara langsung.
          </p>
        </div>

        {/* Clean Hairline Specification Grid */}
        <div className="lg:col-span-6">
          <div className="grid grid-cols-2 border-y border-slate-200/85 dark:border-white/[0.08]">
            <div className="py-5 pr-4 sm:pr-6">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Durasi Kontrak
              </p>
              <p className="mt-1.5 font-mono text-xl font-bold text-slate-900 tabular-nums dark:text-slate-100 sm:text-2xl">
                40.000.000 dtk
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Setara sekitar 462 hari aktif
              </p>
            </div>

            <div className="border-l border-slate-200/85 py-5 pl-4 dark:border-white/[0.08] sm:pl-6">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Minimal Pembelian
              </p>
              <p className="mt-1.5 font-mono text-xl font-bold text-[#9A7426] tabular-nums dark:text-[#E8C76A] sm:text-2xl">
                10 BossX
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Fee pembuatan key 1 BossX
              </p>
            </div>

            <div className="border-t border-slate-200/85 py-5 pr-4 dark:border-white/[0.08] sm:pr-6">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Siklus Auto-Claim
              </p>
              <p className="mt-1.5 font-mono text-xl font-bold text-emerald-600 tabular-nums dark:text-[#22C55E] sm:text-2xl">
                60 Detik
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Reward masuk otomatis ke saldo validasi
              </p>
            </div>

            <div className="border-t border-l border-slate-200/85 py-5 pl-4 dark:border-white/[0.08] sm:pl-6">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Sinkron Harian
              </p>
              <p className="mt-1.5 font-mono text-xl font-bold text-cyan-700 tabular-nums dark:text-[#22D3EE] sm:text-2xl">
                06:00:00
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Aktivasi ulang mulai 06:00:01
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Ekosistem & Kapabilitas Utama (Asymmetric Bento Grid) */}
      <section
        id="ekosistem"
        aria-labelledby="ekosistem-heading"
        className="scroll-mt-24 space-y-8"
      >
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#9A7426] dark:text-[#E8C76A]">
            Ekosistem BossX
          </p>
          <h2
            id="ekosistem-heading"
            className="mt-2 font-display text-2xl font-extrabold tracking-tight text-slate-900 text-balance dark:text-slate-100 sm:text-3xl"
          >
            Semua fitur validator dan transaksi dalam satu dashboard terintegrasi.
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Primary Asymmetric Feature Block */}
          <article className="bossx-surface-gold flex flex-col justify-between rounded-2xl p-6 sm:p-7 lg:col-span-7">
            <div>
              <p className="font-mono text-xs font-semibold text-[#9A7426] dark:text-[#E8C76A]">
                01. Validasi Master Access & Auto-Claim
              </p>
              <h3 className="mt-2 font-display text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                Mesin validasi real-time dengan pencairan reward fleksibel
              </h3>
              <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                Setelah Access Key 25 karakter di-redeem, dial validasi mencatat perolehan BossX setiap detik secara langsung. Setiap 60 detik reward dipindahkan otomatis ke saldo Reward Validasi dan dapat dicairkan ke My Wallet Balance tanpa batas minimal penarikan.
              </p>
            </div>

            <div className="mt-6 grid grid-cols-1 gap-3.5 border-t border-slate-200/80 pt-5 dark:border-white/[0.08] sm:grid-cols-3 sm:gap-4">
              <div>
                <p className="font-mono text-sm font-bold text-slate-900 tabular-nums dark:text-slate-100">
                  1 Akun · Maks 5 Key
                </p>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Kontrak independen per key
                </p>
              </div>
              <div>
                <p className="font-mono text-sm font-bold text-emerald-600 tabular-nums dark:text-[#22C55E]">
                  60 Detik
                </p>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Interval Auto-Claim
                </p>
              </div>
              <div>
                <p className="font-mono text-sm font-bold text-cyan-700 tabular-nums dark:text-[#22D3EE]">
                  0 Minimum
                </p>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Klaim ke wallet kapan saja
                </p>
              </div>
            </div>
          </article>

          {/* Secondary Asymmetric Feature Block */}
          <article className="bossx-surface flex flex-col justify-between rounded-2xl p-6 sm:p-7 lg:col-span-5">
            <div>
              <p className="font-mono text-xs font-semibold text-cyan-700 dark:text-[#22D3EE]">
                02. Internal Market & Harga Pasar Live
              </p>
              <h3 className="mt-2 font-display text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                Pertukaran BossX / USDT serta data spot real-time
              </h3>
              <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                Tukar saldo USDT menjadi BossX untuk kebutuhan pembelian Access Key maupun sebaliknya di pasar internal. Pantau pula grafik pergerakan pasar kripto utama (BTC, ETH, BNB, SOL, TRX) langsung dari dashboard.
              </p>
            </div>

            <p className="mt-6 border-t border-slate-200/80 pt-4 text-xs text-slate-500 dark:border-white/[0.08] dark:text-slate-400">
              Mendukung jaringan deposit & penarikan USDT TRC20 serta BEP20.
            </p>
          </article>

          {/* Bottom Row Split */}
          <article className="bossx-surface rounded-2xl p-6 lg:col-span-4">
            <p className="font-mono text-xs font-semibold text-[#9A7426] dark:text-[#E8C76A]">
              03. Transfer Peer to Peer (@uid)
            </p>
            <h3 className="mt-2 font-display text-base font-bold text-slate-900 dark:text-slate-100">
              Kirim saldo antar validator secara instan
            </h3>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              Setiap akun memiliki ID unik @uid untuk mengirim dan menerima BossX secara langsung antar sesama pengguna dengan verifikasi penerima otomatis.
            </p>
          </article>

          <article className="bossx-surface rounded-2xl p-6 lg:col-span-4">
            <p className="font-mono text-xs font-semibold text-emerald-600 dark:text-[#22C55E]">
              04. Referral Validator Bonus 5%
            </p>
            <h3 className="mt-2 font-display text-base font-bold text-slate-900 dark:text-slate-100">
              Bagikan tautan @uid dan klaim komisi Access Key
            </h3>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              Setiap kali rekan yang Anda undang membeli Access Key ke-1 sampai ke-5, bonus 5% dari nilai pembelian langsung tersedia untuk diklaim ke saldo BossX Anda.
            </p>
          </article>

          <article className="bossx-surface rounded-2xl p-6 lg:col-span-4">
            <p className="font-mono text-xs font-semibold text-cyan-700 dark:text-[#22D3EE]">
              05. BossX News & Log Audit Real-Time
            </p>
            <h3 className="mt-2 font-display text-base font-bold text-slate-900 dark:text-slate-100">
              Informasi pasar dan pengawasan kontrak harian
            </h3>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              Ikuti pembaruan berita kripto harian serta catatan terminal engine untuk memantau setiap siklus aktivasi, redeem Access Key, dan riwayat klaim.
            </p>
          </article>
        </div>
      </section>

      {/* 3. Alur Mulai (4-Step Mechanism) */}
      <section
        id="cara-kerja"
        aria-labelledby="cara-kerja-heading"
        className="scroll-mt-24 space-y-8"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#9A7426] dark:text-[#E8C76A]">
              Cara Kerja
            </p>
            <h2
              id="cara-kerja-heading"
              className="mt-2 font-display text-2xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100 sm:text-3xl"
            >
              Empat langkah memulai validasi BossX.
            </h2>
          </div>

          <button
            type="button"
            onClick={() => onSelectAuthMode('register')}
            className="inline-flex h-10 shrink-0 items-center gap-1.5 self-start rounded-xl border border-[#C9A24D]/45 bg-[#C9A24D]/10 px-4 font-display text-xs font-semibold text-[#8A691E] hover:bg-[#C9A24D]/18 dark:border-[#E2BC5E]/40 dark:bg-[#E2BC5E]/12 dark:text-[#F3D78B] dark:hover:bg-[#E2BC5E]/20 transition-colors whitespace-nowrap sm:self-auto"
          >
            <span>Buat Akun Validator</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <ol className="grid grid-cols-1 border-y border-slate-200/85 dark:border-white/[0.08] md:grid-cols-2 lg:grid-cols-4">
          {WORKFLOW_STEPS.map((item, idx) => (
            <li
              key={item.step}
              className={`py-6 ${
                idx > 0
                  ? 'border-t border-slate-200/85 dark:border-white/[0.08] md:border-t-0'
                  : ''
              } ${
                idx % 2 === 1
                  ? 'md:border-l md:border-slate-200/85 md:pl-6 dark:md:border-white/[0.08]'
                  : 'md:pr-6'
              } ${
                idx >= 2
                  ? 'md:border-t md:border-slate-200/85 dark:md:border-white/[0.08] lg:border-t-0'
                  : ''
              } ${
                idx > 0
                  ? 'lg:border-l lg:border-slate-200/85 lg:px-6 dark:lg:border-white/[0.08]'
                  : 'lg:pr-6'
              } ${idx === WORKFLOW_STEPS.length - 1 ? 'lg:pr-0' : ''}`}
            >
              <span className="font-mono text-xs font-bold text-[#9A7426] dark:text-[#E8C76A]">
                {item.step}.
              </span>
              <h3 className="mt-2 font-display text-base font-bold text-slate-900 dark:text-slate-100">
                {item.title}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {item.description}
              </p>
            </li>
          ))}
        </ol>
      </section>

      {/* 4. Pertanyaan Umum (FAQ) */}
      <section
        id="faq"
        aria-labelledby="faq-heading"
        className="scroll-mt-24 grid grid-cols-1 gap-8 lg:grid-cols-12 lg:gap-12"
      >
        <div className="lg:col-span-5">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#9A7426] dark:text-[#E8C76A]">
            Pertanyaan Umum
          </p>
          <h2
            id="faq-heading"
            className="mt-2 font-display text-2xl font-extrabold tracking-tight text-slate-900 text-balance dark:text-slate-100 sm:text-3xl"
          >
            Hal penting sebelum Anda bergabung sebagai validator.
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            Pelajari aturan dasar kontrak, ketentuan pembelian Access Key, serta jadwal sinkronisasi harian agar Anda siap sejak hari pertama.
          </p>
        </div>

        <div className="divide-y divide-slate-200/85 border-y border-slate-200/85 dark:divide-white/[0.08] dark:border-white/[0.08] lg:col-span-7">
          {FAQ_ITEMS.map((item) => {
            const isOpen = openFaqId === item.id;
            return (
              <div key={item.id}>
                <button
                  type="button"
                  onClick={() => setOpenFaqId(isOpen ? '' : item.id)}
                  aria-expanded={isOpen}
                  className="flex min-h-[48px] w-full items-center justify-between gap-4 py-4 text-left transition-colors hover:text-[#9A7426] dark:hover:text-[#E8C76A]"
                >
                  <span className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 sm:text-base">
                    {item.question}
                  </span>
                  <ChevronDown
                    aria-hidden="true"
                    className={`h-4 w-4 shrink-0 text-slate-400 transition-transform duration-200 ${
                      isOpen ? 'rotate-180 text-[#9A7426] dark:text-[#E8C76A]' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <p className="pb-4 pr-8 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                    {item.answer}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* 5. Closing Conversion Strip */}
      <section
        aria-label="Ajakan Bergabung Validator BossX"
        className="bossx-surface-gold flex flex-col items-start justify-between gap-6 rounded-2xl p-6 sm:flex-row sm:items-center sm:p-8"
      >
        <div className="max-w-xl">
          <h2 className="font-display text-xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100 sm:text-2xl">
            Siap mengaktifkan akun validator BossX Master Access Anda?
          </h2>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
            Masuk dengan akun Google, Username, atau Email untuk langsung mengakses dashboard validator.
          </p>
        </div>

        <div className="flex w-full flex-col items-stretch gap-3 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center shrink-0">
          <button
            type="button"
            onClick={() => onSelectAuthMode('register')}
            className="bossx-btn-gold inline-flex h-11 items-center justify-center rounded-xl px-5 font-display text-xs font-bold transition-all whitespace-nowrap"
          >
            Daftar Akun Validator
          </button>
          <button
            type="button"
            onClick={() => onSelectAuthMode('login')}
            className="inline-flex h-11 items-center justify-center rounded-xl border border-slate-300/90 bg-white px-5 font-display text-xs font-semibold text-slate-800 hover:border-[#C9A24D]/50 dark:border-white/[0.12] dark:bg-[#0D1322] dark:text-slate-100 dark:hover:border-[#E2BC5E]/45 transition-colors whitespace-nowrap"
          >
            Masuk ke Akun
          </button>
        </div>
      </section>
    </div>
  );
}
