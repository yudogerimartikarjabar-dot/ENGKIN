import { MasterRHK, ShiftKerja } from '../types/ekinerja';

export type AsramaCategory =
  | 'Disiplin & Tata Tertib'
  | 'Kesehatan, Gizi & Kebersihan'
  | 'Pengasuhan & Psikososial'
  | 'Belajar & Kerohanian'
  | 'Kepemimpinan & Ekstrakurikuler';

export interface AsramaActivityRecommendation {
  id: string;
  category: AsramaCategory;
  judul: string;
  shift: ShiftKerja;
  durasiMenit: number;
  deskripsi: string;
  tags: string[];
}

export const ASRAMA_CATEGORIES: AsramaCategory[] = [
  'Disiplin & Tata Tertib',
  'Kesehatan, Gizi & Kebersihan',
  'Pengasuhan & Psikososial',
  'Belajar & Kerohanian',
  'Kepemimpinan & Ekstrakurikuler',
];

export const ASRAMA_ACTIVITY_RECOMMENDATIONS: AsramaActivityRecommendation[] = [
  // 1. Disiplin & Tata Tertib
  {
    id: 'REC-01',
    category: 'Disiplin & Tata Tertib',
    judul: 'Apel Pagi, Doa Bersama, dan Pengecekan Kelengkapan Siswa Asrama',
    shift: 'Pagi',
    durasiMenit: 45,
    deskripsi:
      'Melaksanakan apel pagi terpadu bersama peserta didik di halaman asrama Sekolah Rakyat, mengecek kehadiran, kerapian seragam sekolah, serta memberikan pengarahan kedisiplinan sebelum memulai aktivitas pembelajaran.',
    tags: ['apel', 'pagi', 'disiplin', 'tata tertib', 'seragam', 'asrama'],
  },
  {
    id: 'REC-02',
    category: 'Disiplin & Tata Tertib',
    judul: 'Inspeksi Kerapian Kamar Tidur, Loker Pribadi, dan Tempat Tidur Siswa',
    shift: 'Pagi',
    durasiMenit: 60,
    deskripsi:
      'Melakukan inspeksi rutin terhadap kerapian tempat tidur, penataan lemari/loker pakaian, serta kebersihan lantai kamar asrama guna membiasakan kemandirian dan tanggung jawab peserta didik.',
    tags: ['inspeksi', 'kebersihan', 'kamar', 'disiplin', 'tata tertib', 'loker'],
  },
  {
    id: 'REC-03',
    category: 'Disiplin & Tata Tertib',
    judul: 'Penertiban, Pengumpulan, dan Pencatatan Perangkat Gawai/HP Siswa',
    shift: 'Malam',
    durasiMenit: 45,
    deskripsi:
      'Melaksanakan pengumpulan dan pencatatan serah terima perangkat telepon genggam peserta didik ke lemari penyimpanan wali asrama sesuai jadwal tata tertib penggunaan gawai di lingkungan asrama Sekolah Rakyat.',
    tags: ['telepon', 'hp', 'gawai', 'elektronik', 'serah terima', 'tata tertib'],
  },
  {
    id: 'REC-04',
    category: 'Disiplin & Tata Tertib',
    judul: 'Verifikasi Izin Keluar-Masuk Asrama dan Penjemputan Orang Tua/Wali',
    shift: 'Siang',
    durasiMenit: 60,
    deskripsi:
      'Melaksanakan pencatatan buku mutasi izin keluar-masuk lingkungan asrama serta memverifikasi identitas orang tua atau wali penjemput peserta didik secara tertib dan akuntabel.',
    tags: ['izin', 'wali', 'serah terima', 'keluar', 'keamanan', 'mutasi'],
  },
  {
    id: 'REC-05',
    category: 'Disiplin & Tata Tertib',
    judul: 'Patroli Pengawasan Jam Malam dan Ketenangan Barak Asrama',
    shift: 'Malam',
    durasiMenit: 90,
    deskripsi:
      'Melakukan patroli keliling blok asrama pada waktu istirahat malam untuk memastikan seluruh peserta didik telah berada di kamar masing-masing, lampu utama dipadamkan tepat waktu, dan situasi asrama kondusif.',
    tags: ['malam', 'patroli', 'pengawasan', 'ketertiban', 'istirahat', 'keamanan'],
  },
  {
    id: 'REC-06',
    category: 'Disiplin & Tata Tertib',
    judul: 'Pembinaan Ketepatan Waktu Masuk Kelas dan Transisi Asrama-Sekolah',
    shift: 'Pagi',
    durasiMenit: 30,
    deskripsi:
      'Mengarahkan dan mendampingi pergerakan peserta didik dari gedung asrama menuju ruang kelas sebelum bel masuk berbunyi untuk memastikan kepatuhan jadwal dan nol keterlambatan.',
    tags: ['transisi', 'kelas', 'disiplin', 'pagi', 'ketertiban'],
  },

  // 2. Kesehatan, Gizi & Kebersihan
  {
    id: 'REC-07',
    category: 'Kesehatan, Gizi & Kebersihan',
    judul: 'Pendampingan Makan Bergizi dan Pembiasaan Adab Makan Siswa',
    shift: 'Siang',
    durasiMenit: 60,
    deskripsi:
      'Mendampingi peserta didik pada jadwal makan bersama di ruang makan asrama Sekolah Rakyat, memastikan kecukupan porsi gizi seimbang, ketertiban antrean, serta pembiasaan doa dan adab makan yang santun.',
    tags: ['makan', 'gizi', 'kesehatan', 'kesejahteraan', 'ruang makan', 'pendampingan'],
  },
  {
    id: 'REC-08',
    category: 'Kesehatan, Gizi & Kebersihan',
    judul: 'Pendampingan Makan Sore dan Evaluasi Kebersihan Peralatan Makan',
    shift: 'Siang',
    durasiMenit: 60,
    deskripsi:
      'Melaksanakan pengawasan dan pendampingan kegiatan makan sore peserta didik di ruang makan asrama serta memastikan seluruh siswa membiasakan mencuci dan merapikan peralatan makan secara mandiri.',
    tags: ['makan sore', 'gizi', 'kebersihan', 'kesehatan', 'asrama'],
  },
  {
    id: 'REC-09',
    category: 'Kesehatan, Gizi & Kebersihan',
    judul: 'Pemantauan Kondisi Kesehatan Harian dan Pengukuran Suhu Tubuh Siswa',
    shift: 'Pagi',
    durasiMenit: 60,
    deskripsi:
      'Melakukan skrining kesehatan harian terhadap keluhan fisik peserta didik, memeriksa suhu tubuh siswa yang berisiko, dan mencatat rekap kondisi kesehatan dalam buku pemantauan asrama.',
    tags: ['kesehatan', 'suhu', 'pemantauan', 'uks', 'kesejahteraan'],
  },
  {
    id: 'REC-10',
    category: 'Kesehatan, Gizi & Kebersihan',
    judul: 'Pendampingan Siswa Sakit ke UKS atau Fasilitas Kesehatan Terdekat',
    shift: 'Siang',
    durasiMenit: 90,
    deskripsi:
      'Mendampingi peserta didik yang mengalami gangguan kesehatan menuju Unit Kesehatan Sekolah (UKS) atau puskesmas rujukan, mengawasi pemberian obat sesuai resep, serta menginformasikan kondisi siswa kepada orang tua.',
    tags: ['uks', 'sakit', 'kesehatan', 'puskesmas', 'obat', 'wali'],
  },
  {
    id: 'REC-11',
    category: 'Kesehatan, Gizi & Kebersihan',
    judul: 'Pemeriksaan Sanitasi Kamar Mandi, Saluran Air, dan Pengelolaan Sampah',
    shift: 'Pagi',
    durasiMenit: 45,
    deskripsi:
      'Melaksanakan pemeriksaan menyeluruh kebersihan kamar mandi, ketersediaan air bersih, pemilahan tempat sampah asrama, dan edukasi Perilaku Hidup Bersih dan Sehat (PHBS) kepada penghuni asrama.',
    tags: ['sanitasi', 'kebersihan', 'phbs', 'kesehatan', 'sampah'],
  },
  {
    id: 'REC-12',
    category: 'Kesehatan, Gizi & Kebersihan',
    judul: 'Senam Kebugaran Pagi dan Latihan Fisik Ringan Bersama Siswa Asrama',
    shift: 'Pagi',
    durasiMenit: 45,
    deskripsi:
      'Memimpin kegiatan senam kesegaran jasmani pagi bersama peserta didik asrama Sekolah Rakyat guna menjaga imunitas, vitalitas fisik, dan kesiapan mental sebelum kegiatan belajar mengajar.',
    tags: ['senam', 'olahraga', 'kesehatan', 'kebugaran', 'pagi'],
  },

  // 3. Pengasuhan & Psikososial
  {
    id: 'REC-13',
    category: 'Pengasuhan & Psikososial',
    judul: 'Sesi Konseling Individu dan Pendampingan Adaptasi Siswa Baru Asrama',
    shift: 'Siang',
    durasiMenit: 60,
    deskripsi:
      'Melaksanakan sesi konseling tatap muka secara empatik bagi peserta didik yang mengalami kerinduan keluarga (homesick) atau kendala adaptasi sosial di asrama Sekolah Rakyat serta menyusun catatan tindak lanjut pengasuhan.',
    tags: ['konseling', 'psikososial', 'pengasuhan', 'adaptasi', 'kesehatan'],
  },
  {
    id: 'REC-14',
    category: 'Pengasuhan & Psikososial',
    judul: 'Lingkar Pengasuhan (Sharing Session) Pencegahan Perundungan & Kekerasan',
    shift: 'Malam',
    durasiMenit: 60,
    deskripsi:
      'Memfasilitasi forum dialog pengasuhan kamar asrama tentang budaya saling menghargai, komunikasi asertif, dan komitmen anti-perundungan guna menciptakan iklim asrama Sekolah Rakyat yang aman dan inklusif.',
    tags: ['pengasuhan', 'psikososial', 'bullying', 'karakter', 'konseling'],
  },
  {
    id: 'REC-15',
    category: 'Pengasuhan & Psikososial',
    judul: 'Komunikasi Berkala dan Laporan Perkembangan Siswa kepada Orang Tua/Wali',
    shift: 'Siang',
    durasiMenit: 60,
    deskripsi:
      'Menyampaikan laporan perkembangan perilaku, kesehatan, kemandirian, dan keterlibatan belajar peserta didik secara berkala kepada orang tua atau wali murid sebagai bentuk transparansi pengasuhan asrama.',
    tags: ['orang tua', 'wali', 'pengasuhan', 'komunikasi', 'perkembangan'],
  },
  {
    id: 'REC-16',
    category: 'Pengasuhan & Psikososial',
    judul: 'Mediasi Konflik Antarpenghuni Kamar dan Pembinaan Empati Sosial',
    shift: 'Siang',
    durasiMenit: 45,
    deskripsi:
      'Melaksanakan mediasi restoratif terhadap perselisihan ringan antarpeserta didik di asrama, membimbing kesepakatan damai, dan memperkuat nilai persaudaraan serta toleransi antarsiswa.',
    tags: ['mediasi', 'pengasuhan', 'psikososial', 'karakter', 'disiplin'],
  },
  {
    id: 'REC-17',
    category: 'Pengasuhan & Psikososial',
    judul: 'Pembinaan Kemandirian Mencuci, Menyetrika, dan Manajemen Uang Saku',
    shift: 'Siang',
    durasiMenit: 60,
    deskripsi:
      'Membimbing peserta didik dalam keterampilan hidup dasar (life skills) meliputi tata cara mencuci seragam, menyetrika pakaian secara aman, serta mencatat penggunaan uang saku secara hemat dan tertib.',
    tags: ['kemandirian', 'pengasuhan', 'life skill', 'kesejahteraan', 'asrama'],
  },
  {
    id: 'REC-18',
    category: 'Pengasuhan & Psikososial',
    judul: 'Pendampingan Kunjungan Akhir Pekan Keluarga di Ruang Tamu Asrama',
    shift: 'Siang',
    durasiMenit: 90,
    deskripsi:
      'Mengatur dan mendampingi pelaksanaan jadwal sambang atau kunjungan keluarga di ruang tamu asrama Sekolah Rakyat sekaligus melakukan dialog singkat mengenai perkembangan psikososial peserta didik.',
    tags: ['kunjungan', 'wali', 'pengasuhan', 'keluarga', 'asrama'],
  },

  // 4. Belajar & Kerohanian
  {
    id: 'REC-19',
    category: 'Belajar & Kerohanian',
    judul: 'Pendampingan Belajar Malam Terstruktur dan Penyelesaian Tugas Sekolah',
    shift: 'Malam',
    durasiMenit: 90,
    deskripsi:
      'Mendampingi peserta didik pada sesi belajar mandiri malam di ruang belajar asrama, memantau ketertiban pengerjaan tugas sekolah/PR, serta memberikan bimbingan kesulitan belajar dasar.',
    tags: ['belajar malam', 'akademik', 'pr', 'pendampingan', 'malam'],
  },
  {
    id: 'REC-20',
    category: 'Belajar & Kerohanian',
    judul: 'Pendampingan Ibadah Berjamaah, Kultum, dan Pembinaan Akhlak Mulia',
    shift: 'Malam',
    durasiMenit: 60,
    deskripsi:
      'Mengoordinasikan pelaksanaan ibadah berjamaah bersama siswa asrama sesuai keyakinan masing-masing dilanjutkan kegiatan kuliah tujuh menit (kultum) dan refleksi nilai akhlak mulia.',
    tags: ['ibadah', 'rohani', 'akhlak', 'karakter', 'malam', 'pengasuhan'],
  },
  {
    id: 'REC-21',
    category: 'Belajar & Kerohanian',
    judul: 'Kegiatan Pojok Literasi Asrama dan Diskusi Ulasan Buku Mingguan',
    shift: 'Siang',
    durasiMenit: 60,
    deskripsi:
      'Memfasilitasi program membaca senyap selama 30 menit dan diskusi ringkasan bacaan di perpustakaan mini asrama guna menumbuhkan budaya literasi serta kemampuan berbicara di depan umum.',
    tags: ['literasi', 'buku', 'belajar', 'karakter', 'diskusi'],
  },
  {
    id: 'REC-22',
    category: 'Belajar & Kerohanian',
    judul: 'Reviu Jurnal Harian Pengasuhan dan Pemutakhiran Buku Catatan Siswa',
    shift: 'Malam',
    durasiMenit: 45,
    deskripsi:
      'Menyusun dan memutakhirkan jurnal harian pengasuhan yang mencatat perilaku positif, perkembangan belajar, dan catatan pendampingan individu siswa untuk bahan koordinasi bersama guru kelas.',
    tags: ['jurnal', 'evaluasi', 'laporan', 'pengasuhan', 'koordinasi'],
  },

  // 5. Kepemimpinan & Ekstrakurikuler
  {
    id: 'REC-23',
    category: 'Kepemimpinan & Ekstrakurikuler',
    judul: 'Latihan Peraturan Baris-Berbaris (PBB) dan Persiapan Upacara Bendera',
    shift: 'Siang',
    durasiMenit: 90,
    deskripsi:
      'Melatih peserta didik dalam Peraturan Baris-Berbaris (PBB), kekompakan regu, serta tata upacara bendera untuk menanamkan jiwa kepemimpinan, cinta tanah air, dan kedisiplinan karakter kebangsaan.',
    tags: ['pbb', 'upacara', 'kepemimpinan', 'kebangsaan', 'ekstrakurikuler', 'karakter'],
  },
  {
    id: 'REC-24',
    category: 'Kepemimpinan & Ekstrakurikuler',
    judul: 'Pembinaan Organisasi Pengurus Kamar dan Piket Kepemimpinan Siswa',
    shift: 'Siang',
    durasiMenit: 60,
    deskripsi:
      'Membina ketua kamar dan koordinator piket asrama dalam merancang jadwal tugas kebersihan, memimpin rekan sebaya secara demokratis, serta mengevaluasi pelaksanaan piket mingguan.',
    tags: ['kepemimpinan', 'organisasi', 'ketua kamar', 'piket', 'karakter'],
  },
  {
    id: 'REC-25',
    category: 'Kepemimpinan & Ekstrakurikuler',
    judul: 'Kerja Bakti Lingkungan Asrama, Tamanisasi, dan Kebun Gizi Sekolah Rakyat',
    shift: 'Pagi',
    durasiMenit: 90,
    deskripsi:
      'Menggerakkan kegiatan kerja bakti bersama membersihkan pekarangan asrama, merawat taman, serta mengelola kebun sayuran/hidroponik sederhana siswa sebagai wujud gotong royong dan kepedulian ekologis.',
    tags: ['kerja bakti', 'ekstrakurikuler', 'kebersihan', 'gotong royong', 'kebun'],
  },
  {
    id: 'REC-26',
    category: 'Kepemimpinan & Ekstrakurikuler',
    judul: 'Pembinaan Kepramukaan, Tali-Temali, dan Tanggap Bencana Asrama',
    shift: 'Siang',
    durasiMenit: 90,
    deskripsi:
      'Membimbing kegiatan ekstrakurikuler kepramukaan di halaman asrama meliputi keterampilan tali-temali, pertolongan pertama dasar, serta simulasi kesiapsiagaan evakuasi keselamatan asrama.',
    tags: ['pramuka', 'ekstrakurikuler', 'kepemimpinan', 'kebangsaan', 'keselamatan'],
  },
  {
    id: 'REC-27',
    category: 'Kepemimpinan & Ekstrakurikuler',
    judul: 'Latihan Paduan Suara Lagu Kebangsaan dan Ekspresi Seni Budaya Daerah',
    shift: 'Siang',
    durasiMenit: 60,
    deskripsi:
      'Mendampingi latihan paduan suara lagu wajib nasional dan pentas seni budaya daerah bagi peserta didik asrama untuk memperkuat rasa kebinekaan, percaya diri, dan apresiasi seni.',
    tags: ['seni', 'kebangsaan', 'ekstrakurikuler', 'paduan suara', 'karakter'],
  },
  {
    id: 'REC-28',
    category: 'Kepemimpinan & Ekstrakurikuler',
    judul: 'Turnamen Persahabatan Olahraga Sore dan Sportivitas Antar-Asrama',
    shift: 'Siang',
    durasiMenit: 90,
    deskripsi:
      'Menyelenggarakan dan mengawasi kegiatan olahraga sore seperti futsal, bulu tangkis, atau tenis meja antar-kamar asrama guna melatih sportivitas, kerja sama tim, dan kesehatan fisik siswa.',
    tags: ['olahraga', 'ekstrakurikuler', 'kepemimpinan', 'sportivitas', 'sore'],
  },
];

export function getRecommendationsForRhk(
  rhk: Pick<MasterRHK, 'Rencana_Hasil_Kerja' | 'Rencana_Aksi'>,
  limit = 6,
): AsramaActivityRecommendation[] {
  const haystack = `${rhk.Rencana_Hasil_Kerja} ${rhk.Rencana_Aksi || ''}`.toLowerCase();
  const tokens = haystack
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4);

  const scored = ASRAMA_ACTIVITY_RECOMMENDATIONS.map((rec) => {
    const recText = `${rec.judul} ${rec.category} ${rec.tags.join(' ')} ${rec.deskripsi}`.toLowerCase();
    let score = 0;
    for (const token of tokens) {
      if (recText.includes(token)) score += 2;
    }
    for (const tag of rec.tags) {
      if (haystack.includes(tag)) score += 3;
    }
    return { rec, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, Math.max(1, limit)).map((s) => s.rec);
}

export function filterAsramaRecommendations(
  category: AsramaCategory | 'ALL',
  searchQuery = '',
): AsramaActivityRecommendation[] {
  const q = searchQuery.trim().toLowerCase();
  return ASRAMA_ACTIVITY_RECOMMENDATIONS.filter((rec) => {
    if (category !== 'ALL' && rec.category !== category) return false;
    if (!q) return true;
    return (
      rec.judul.toLowerCase().includes(q) ||
      rec.deskripsi.toLowerCase().includes(q) ||
      rec.category.toLowerCase().includes(q) ||
      rec.tags.some((t) => t.toLowerCase().includes(q))
    );
  });
}
