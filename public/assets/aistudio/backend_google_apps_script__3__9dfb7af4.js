/**
 * APLIKASI E-KINERJA & SKP DIGITAL (PWA) - VERSI LENGKAP & FINAL
 * Backend Google Apps Script + Google Sheets + Google Drive + Gemini Multimodal AI
 */

const FOLDER_BUKTI_NAMA = "E-Kinerja_Bukti_Dukung";

function doGet(e) {
  const page = e && e.parameter ? e.parameter.p : null;

  // Endpoint Manifest PWA Dinamis
  if (page === 'manifest') {
    const svgIcon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="110" fill="#1E3A8A"/><path d="M150 110h150l72 72v220a24 24 0 0 1-24 24H150a24 24 0 0 1-24-24V134a24 24 0 0 1 24-24z" fill="#FFFFFF"/><path d="M300 110v72h72" fill="#93C5FD"/><rect x="168" y="225" width="110" height="18" rx="9" fill="#CBD5E1"/><rect x="168" y="265" width="150" height="18" rx="9" fill="#CBD5E1"/><circle cx="345" cy="355" r="78" fill="#10B981"/><path d="M312 355l22 22 46-46" stroke="#FFFFFF" stroke-width="18" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>`;
    const iconUri = "data:image/svg+xml;base64," + Utilities.base64Encode(svgIcon);

    const manifest = {
      name: "E-Kinerja & SKP Digital",
      short_name: "E-Kinerja",
      description: "Sistem Pelaporan Kinerja Harian, SKP Digital & Bukti Dukung Pegawai",
      start_url: ScriptApp.getService().getUrl(),
      display: "standalone",
      background_color: "#F4F7FB",
      theme_color: "#1E3A8A",
      orientation: "any",
      icons: [
        { src: iconUri, sizes: "192x192", type: "image/svg+xml", purpose: "any maskable" },
        { src: iconUri, sizes: "512x512", type: "image/svg+xml", purpose: "any maskable" }
      ]
    };
    return ContentService.createTextOutput(JSON.stringify(manifest))
      .setMimeType(ContentService.MimeType.JSON);
  }

  // Endpoint Service Worker Offline Cache
  if (page === 'sw') {
    const swCode = `
      const CACHE_NAME = 'ekinerja-pwa-v3';
      const URLS_TO_CACHE = ['./'];
      self.addEventListener('install', event => {
        self.skipWaiting();
        event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(URLS_TO_CACHE)));
      });
      self.addEventListener('activate', event => {
        event.waitUntil(clients.claim());
      });
      self.addEventListener('fetch', event => {
        if (event.request.method !== 'GET') return;
        event.respondWith(
          fetch(event.request)
            .then(response => {
              const resClone = response.clone();
              caches.open(CACHE_NAME).then(cache => cache.put(event.request, resClone));
              return response;
            })
            .catch(() => caches.match(event.request))
        );
      });
    `;
    return ContentService.createTextOutput(swCode)
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }

  // Render Halaman Utama PWA
  const template = HtmlService.createTemplateFromFile('Index');
  template.appUrl = ScriptApp.getService().getUrl();
  return template.evaluate()
    .setTitle('E-Kinerja & SKP Digital')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no');
}

/**
 * INISIALISASI DATABASE GOOGLE SHEETS (JALANKAN SEKALI DI AWAL)
 */
function setupDatabase() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  const schemas = {
    "Users": [
      "ID_User", "Username", "Password", "Nama_Lengkap", "NIP",
      "Jabatan", "Unit_Kerja", "Role", "Nama_Penilai", "NIP_Penilai", "Jabatan_Penilai"
    ],
    "Master_RHK": [
      "ID_RHK", "ID_User", "Periode_Tahun", "Jenis_RHK",
      "Rencana_Hasil_Kerja", "Rencana_Aksi", "Target_Kuantitas", "Satuan",
      "Analisis_Excel_JSON"
    ],
    "Realisasi_Kinerja": [
      "ID_Laporan", "ID_User", "ID_RHK", "Tanggal", "Judul_Kegiatan",
      "Deskripsi_AI", "Kuantitas_Realisasi", "Link_Bukti",
      "Foto_Base64_Atau_URL", "Status_Verifikasi", "Catatan_Penilai",
      "Jam_Kegiatan", "Shift_Kerja"
    ],
    "Pengaturan_Instansi": [
      "Kunci", "Nilai"
    ]
  };

  for (let sheetName in schemas) {
    let sheet = ss.getSheetByName(sheetName);
    if (!sheet) {
      sheet = ss.insertSheet(sheetName);
      sheet.appendRow(schemas[sheetName]);
      sheet.getRange(1, 1, 1, schemas[sheetName].length)
        .setFontWeight("bold")
        .setBackground("#1E3A8A")
        .setFontColor("#FFFFFF");
      sheet.setFrozenRows(1);
    }
  }

  // Seed Akun Default jika sheet Users masih kosong
  const userSheet = ss.getSheetByName("Users");
  if (userSheet.getLastRow() === 1) {
    userSheet.appendRow([
      "USR-001", "admin", "admin123", "Dr. H. Ahmad Fauzi, M.Si.", "197805122005011004",
      "Kepala Bagian Umum & Kepegawaian", "Sekretariat Daerah", "Admin",
      "Drs. Budi Santoso, M.M.", "197001011998031001", "Sekretaris Daerah"
    ]);
    userSheet.appendRow([
      "USR-002", "pegawai", "pegawai123", "YUDO GERI MARTIKAR", "198612152026221001",
      "Wali Asrama", "Sekolah Rakyat Terintegrasi 16 Bandung", "Pegawai",
      "Dr. H. Ahmad Fauzi, M.Si.", "197805122005011004", "Kepala Sekolah"
    ]);
  }

  // Seed Pengaturan Instansi Default (Mendukung Logo Kiri & Logo Kanan)
  const settingSheet = ss.getSheetByName("Pengaturan_Instansi");
  if (settingSheet.getLastRow() === 1) {
    const defaultSettings = [
      ["NAMA_INSTANSI", "KEMENTERIAN SOSIAL REPUBLIK INDONESIA\nSEKRETARIAT JENDERAL\nPUSDIKLATBANGPROFKESOS\nSEKOLAH RAKYAT TERINTEGRASI 16 BANDUNG"],
      ["ALAMAT_KOP", "NPSN SMP (70055492), NPSN SMA (70055493), Email: srt16bandung@gmail.com\nGedung KONI dan Wisma Atlet Komplek Stadion Si Jalak Harupat, Kabupaten Bandung"],
      ["JUDUL_LAPORAN", "LAPORAN HARIAN WALI ASRAMA"],
      ["LOGO_KIRI_BASE64", ""],
      ["LOGO_KANAN_BASE64", ""],
      ["TEMPAT_TTD", "Kabupaten Bandung"],
      ["GEMINI_API_KEY", ""]
    ];
    settingSheet.getRange(2, 1, defaultSettings.length, 2).setValues(defaultSettings);
  }

  return "Setup Database Berhasil!";
}

/**
 * HELPER KONVERSI SHEET KE ARRAY OF OBJECTS
 */
function getSheetData(sheetName) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    setupDatabase();
    sheet = ss.getSheetByName(sheetName);
  }
  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) return [];
  const headers = data[0];
  return data.slice(1).map((row, idx) => {
    let obj = { _rowIndex: idx + 2 };
    headers.forEach((h, i) => {
      obj[h] = row[i] instanceof Date ? Utilities.formatDate(row[i], "Asia/Jakarta", "yyyy-MM-dd") : row[i];
    });
    if (sheetName === "Master_RHK" && !obj.Rencana_Aksi && obj.Indikator_Kinerja) {
      obj.Rencana_Aksi = obj.Indikator_Kinerja;
    }
    return obj;
  });
}

/**
 * 1. AUTENTIKASI LOGIN CUSTOM
 */
function loginUser(username, password) {
  const users = getSheetData("Users");
  const found = users.find(u =>
    String(u.Username).trim().toLowerCase() === String(username).trim().toLowerCase() &&
    String(u.Password).trim() === String(password).trim()
  );
  if (!found) {
    return { success: false, message: "Username atau Password tidak valid." };
  }
  const safeUser = Object.assign({}, found);
  delete safeUser.Password;
  return { success: true, user: safeUser };
}

/**
 * 2. AMBIL SEMUA DATA APLIKASI SESUAI ROLE
 */
function getAppData(userId, role) {
  const users = getSheetData("Users").map(u => {
    const copy = Object.assign({}, u);
    delete copy.Password;
    return copy;
  });

  const allRhk = getSheetData("Master_RHK");
  const allRealisasi = getSheetData("Realisasi_Kinerja");
  const settingsRaw = getSheetData("Pengaturan_Instansi");

  const settings = {};
  settingsRaw.forEach(s => settings[s.Kunci] = s.Nilai);

  if (!settings.LOGO_KIRI_BASE64 && settings.LOGO_BASE64) {
    settings.LOGO_KIRI_BASE64 = settings.LOGO_BASE64;
  }

  const isAdmin = (role === "Admin");
  const rhkList = isAdmin ? allRhk : allRhk.filter(r => r.ID_User === userId);
  const realisasiList = isAdmin ? allRealisasi : allRealisasi.filter(l => l.ID_User === userId);

  return {
    success: true,
    users: isAdmin ? users : users.filter(u => u.ID_User === userId),
    rhk: rhkList,
    realisasi: realisasiList,
    settings: settings
  };
}

/**
 * 3. CRUD MASTER RHK, RENCANA AKSI & LAMPIRAN ANALISIS EXCEL
 */
function saveRHK(payload) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName("Master_RHK");
  const data = getSheetData("Master_RHK");
  const rencanaAksiVal = payload.Rencana_Aksi || payload.Indikator_Kinerja || "";
  const analisisJsonVal = payload.Analisis_Excel_JSON || "";

  if (payload.ID_RHK) {
    const existing = data.find(r => r.ID_RHK === payload.ID_RHK);
    if (existing) {
      const finalAnalisis = analisisJsonVal !== "" ? analisisJsonVal : (existing.Analisis_Excel_JSON || "");
      sheet.getRange(existing._rowIndex, 1, 1, 9).setValues([[
        payload.ID_RHK, payload.ID_User, payload.Periode_Tahun, payload.Jenis_RHK,
        payload.Rencana_Hasil_Kerja, rencanaAksiVal, Number(payload.Target_Kuantitas), payload.Satuan,
        finalAnalisis
      ]]);
      return { success: true, message: "RHK & Rencana Aksi berhasil diperbarui." };
    }
  }

  const newId = "RHK-" + new Date().getTime().toString().slice(-6);
  sheet.appendRow([
    newId, payload.ID_User, payload.Periode_Tahun, payload.Jenis_RHK,
    payload.Rencana_Hasil_Kerja, rencanaAksiVal, Number(payload.Target_Kuantitas), payload.Satuan,
    analisisJsonVal
  ]);
  return { success: true, message: "Target RHK & Rencana Aksi baru berhasil ditambahkan." };
}

function saveRhkExcelAnalysis(idRhk, analisisJson) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName("Master_RHK");
  const data = getSheetData("Master_RHK");
  const existing = data.find(r => r.ID_RHK === idRhk);
  if (!existing) return { success: false, message: "RHK tidak ditemukan." };

  sheet.getRange(existing._rowIndex, 9).setValue(analisisJson);
  return { success: true, message: "Hasil analisis Excel berhasil dilampirkan ke RHK!" };
}

function deleteRHK(idRhk) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName("Master_RHK");
  const data = getSheetData("Master_RHK");
  const existing = data.find(r => r.ID_RHK === idRhk);
  if (existing) {
    sheet.deleteRow(existing._rowIndex);
    return { success: true, message: "RHK dihapus." };
  }
  return { success: false, message: "Data tidak ditemukan." };
}

/**
 * 4. SIMPAN REALISASI KINERJA & UPLOAD BUKTI FOTO KE GOOGLE DRIVE
 */
function saveRealisasi(payload) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName("Realisasi_Kinerja");
  let fotoFinal = payload.Foto_Base64_Atau_URL || "";

  if (fotoFinal && fotoFinal.startsWith("data:image")) {
    try {
      const folders = DriveApp.getFoldersByName(FOLDER_BUKTI_NAMA);
      const folder = folders.hasNext() ? folders.next() : DriveApp.createFolder(FOLDER_BUKTI_NAMA);
      const splitData = fotoFinal.split(",");
      const mimeType = splitData[0].match(/:(.*?);/)[1];
      const bytes = Utilities.base64Decode(splitData[1]);
      const fileName = "BUKTI_" + payload.ID_User + "_" + new Date().getTime() + ".jpg";
      const file = folder.createFile(Utilities.newBlob(bytes, mimeType, fileName));
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      fotoFinal = "https://drive.google.com/thumbnail?id=" + file.getId() + "&sz=w800";
    } catch (err) {
      if (fotoFinal.length > 48000) fotoFinal = "";
    }
  }

  const newId = "LAP-" + new Date().getTime().toString().slice(-7);
  sheet.appendRow([
    newId,
    payload.ID_User,
    payload.ID_RHK,
    payload.Tanggal,
    payload.Judul_Kegiatan,
    payload.Deskripsi_AI,
    Number(payload.Kuantitas_Realisasi),
    payload.Link_Bukti || "",
    fotoFinal,
    "Menunggu Verifikasi",
    "",
    payload.Jam_Kegiatan || "",
    payload.Shift_Kerja || "Pagi"
  ]);

  return { success: true, message: "Laporan kinerja berhasil dikirim!" };
}

/**
 * 5. VERIFIKASI BUKTI DUKUNG (KHUSUS ADMIN / PIMPINAN)
 */
function verifikasiLaporan(idLaporan, status, catatan) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName("Realisasi_Kinerja");
  const data = getSheetData("Realisasi_Kinerja");
  const existing = data.find(l => l.ID_Laporan === idLaporan);
  if (!existing) return { success: false, message: "Laporan tidak ditemukan." };

  sheet.getRange(existing._rowIndex, 10, 1, 2).setValues([[status, catatan || ""]]);
  return { success: true, message: "Status laporan diperbarui menjadi: " + status };
}

/**
 * 6. MANAJEMEN USER & PROFIL
 */
function saveUserProfile(payload) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName("Users");
  const data = getSheetData("Users");

  if (payload.ID_User) {
    const existing = data.find(u => u.ID_User === payload.ID_User);
    if (existing) {
      const passToSave = payload.Password && payload.Password.trim() !== "" ? payload.Password : existing.Password;
      sheet.getRange(existing._rowIndex, 1, 1, 11).setValues([[
        payload.ID_User, payload.Username, passToSave, payload.Nama_Lengkap, payload.NIP,
        payload.Jabatan, payload.Unit_Kerja, payload.Role || existing.Role,
        payload.Nama_Penilai, payload.NIP_Penilai, payload.Jabatan_Penilai
      ]]);
      return { success: true, message: "Data profil pegawai berhasil diperbarui." };
    }
  }

  const newId = "USR-" + new Date().getTime().toString().slice(-5);
  sheet.appendRow([
    newId, payload.Username, payload.Password || "123456", payload.Nama_Lengkap, payload.NIP,
    payload.Jabatan, payload.Unit_Kerja, payload.Role || "Pegawai",
    payload.Nama_Penilai, payload.NIP_Penilai, payload.Jabatan_Penilai
  ]);
  return { success: true, message: "Akun pegawai baru berhasil ditambahkan." };
}

/**
 * 7. SIMPAN PENGATURAN INSTANSI (KOP SURAT LOGO KIRI & KANAN, API KEY GEMINI)
 */
function saveSettings(settingsObj) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName("Pengaturan_Instansi");
  sheet.clearContents();
  sheet.appendRow(["Kunci", "Nilai"]);
  const rows = Object.keys(settingsObj).map(k => [k, settingsObj[k]]);
  if (rows.length > 0) {
    sheet.getRange(2, 1, rows.length, 2).setValues(rows);
  }
  return { success: true, message: "Pengaturan instansi & kop surat berhasil disimpan." };
}

/**
 * 8A. ASISTEN AI PENYUSUN NARASI & AUTO-PILIH RHK BERDASARKAN KATA KUNCI + RHK + RENCANA AKSI
 */
function generateAiNarasi(keyword, rhkListJson) {
  const settingsRaw = getSheetData("Pengaturan_Instansi");
  let apiKey = "";
  settingsRaw.forEach(s => { if (s.Kunci === "GEMINI_API_KEY") apiKey = String(s.Nilai).trim(); });

  let rhkList = [];
  try {
    rhkList = typeof rhkListJson === "string" ? JSON.parse(rhkListJson) : (rhkListJson || []);
  } catch (e) {
    rhkList = [];
  }

  const matchBestRhkLocal = (text) => {
    if (!rhkList.length) return null;
    const words = String(text || "").toLowerCase().split(/\W+/).filter(w => w.length > 3);
    let best = rhkList[0];
    let maxScore = -1;
    rhkList.forEach(r => {
      const hay = `${r.Rencana_Hasil_Kerja} ${r.Rencana_Aksi || ""}`.toLowerCase();
      let score = 0;
      words.forEach(w => { if (hay.includes(w)) score++; });
      if (score > maxScore) { maxScore = score; best = r; }
    });
    return best;
  };

  if (!apiKey) {
    const matched = matchBestRhkLocal(keyword);
    const aksiInfo = matched && matched.Rencana_Aksi ? ` dengan mengacu pada rencana aksi ${matched.Rencana_Aksi}` : "";
    const deskripsi = `Melaksanakan ${keyword}${aksiInfo} secara tertib, terukur, dan sesuai ketentuan yang berlaku serta mendokumentasikan hasil pelaksanaannya.`;
    return {
      success: true,
      mode: "template",
      data: {
        id_rhk: matched ? matched.ID_RHK : "",
        judul: keyword,
        deskripsi: deskripsi
      }
    };
  }

  const daftarRhkText = rhkList.map((r, i) =>
    `- ID_RHK: "${r.ID_RHK}" | RHK ${i + 1}: "${r.Rencana_Hasil_Kerja}" | Rencana Aksi: "${r.Rencana_Aksi || '-'}"`
  ).join("\n");

  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`;
  const prompt = `Anda adalah Asisten Kepegawaian ASN/Profesional.
Kata Kunci Kegiatan: "${keyword}"

Daftar Master RHK & Rencana Aksi Pegawai:
${daftarRhkText || "- Belum ada daftar RHK"}

Tugas Anda:
1. Pilih SATU "id_rhk" dari daftar di atas yang paling relevan dengan kata kunci kegiatan tersebut.
2. Susun "deskripsi" kegiatan satu paragraf padat, formal, baku (EYD), diawali kata kerja aktif (contoh: "Melaksanakan...") yang memadukan kata kunci kegiatan, RHK terpilih, dan Rencana Aksi-nya tanpa tanda bintang markdown.

Kembalikan HANYA JSON murni:
{
  "id_rhk": "...",
  "judul": "${keyword}",
  "deskripsi": "..."
}`;

  try {
    const response = UrlFetchApp.fetch(url, {
      method: "post",
      contentType: "application/json",
      payload: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json" }
      }),
      muteHttpExceptions: true
    });

    const json = JSON.parse(response.getContentText());
    if (json.candidates && json.candidates[0].content) {
      const parsed = JSON.parse(json.candidates[0].content.parts[0].text.trim());
      return { success: true, data: parsed, mode: "gemini" };
    } else {
      throw new Error(json.error ? json.error.message : "Respon Gemini kosong");
    }
  } catch (e) {
    return { success: false, message: "Gagal memanggil Gemini AI: " + e.message };
  }
}

/**
 * 8B. AI VISION / OCR PEMBACA FOTO + KATA KUNCI -> OTOMATIS PILIH RHK, RENCANA AKSI, JAM, SHIFT & DESKRIPSI
 */
function analyzeEvidenceImage(base64DataUrl, keywordHint, rhkListJson) {
  const settingsRaw = getSheetData("Pengaturan_Instansi");
  let apiKey = "";
  settingsRaw.forEach(s => { if (s.Kunci === "GEMINI_API_KEY") apiKey = String(s.Nilai).trim(); });

  let rhkList = [];
  try {
    rhkList = typeof rhkListJson === "string" ? JSON.parse(rhkListJson) : (rhkListJson || []);
  } catch (e) {
    rhkList = [];
  }

  const matchBestRhkLocal = (text) => {
    if (!rhkList.length) return null;
    const words = String(text || "").toLowerCase().split(/\W+/).filter(w => w.length > 3);
    let best = rhkList[0];
    let maxScore = -1;
    rhkList.forEach(r => {
      const hay = `${r.Rencana_Hasil_Kerja} ${r.Rencana_Aksi || ""}`.toLowerCase();
      let score = 0;
      words.forEach(w => { if (hay.includes(w)) score++; });
      if (score > maxScore) { maxScore = score; best = r; }
    });
    return best;
  };

  if (!apiKey) {
    const matched = matchBestRhkLocal(keywordHint);
    const judulFinal = keywordHint || "Pelaksanaan Kegiatan & Dokumentasi Bukti Dukung";
    const aksiText = matched && matched.Rencana_Aksi ? ` sesuai rencana aksi ${matched.Rencana_Aksi}` : "";
    return {
      success: true,
      mode: "fallback",
      data: {
        id_rhk: matched ? matched.ID_RHK : "",
        judul: judulFinal,
        tanggal: "",
        jam: "08.00 s/d 08.30",
        shift: "Pagi",
        kuantitas: 1,
        deskripsi: `Melaksanakan ${judulFinal}${aksiText} dengan memastikan seluruh tahapan berlangsung tertib, sesuai ketentuan, dan terdokumentasi dengan baik.`
      }
    };
  }

  try {
    const splitData = base64DataUrl.split(",");
    const mimeType = splitData[0].match(/:(.*?);/)[1] || "image/jpeg";
    const base64Clean = splitData[1];

    const daftarRhkText = rhkList.map((r, i) =>
      `- ID_RHK: "${r.ID_RHK}" | RHK ${i + 1}: "${r.Rencana_Hasil_Kerja}" | Rencana Aksi: "${r.Rencana_Aksi || '-'}"`
    ).join("\n");

    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`;
    const prompt = `Analisis foto bukti dukung kegiatan pegawai ini (termasuk membaca watermark waktu/tanggal seperti Timemark/GPS Camera, suasana kegiatan, atau teks dokumen) DAN gabungkan dengan Kata Kunci dari pengguna (jika ada): "${keywordHint || 'Sesuai isi foto'}".

Daftar Master RHK & Rencana Aksi Pegawai:
${daftarRhkText || "- Belum ada daftar RHK"}

Tugas Anda:
1. Tentukan "id_rhk" dari daftar Master RHK di atas yang PALING SESUAI dengan isi foto dan kata kunci kegiatan.
2. Ekstrak tanggal pada foto/watermark dalam format YYYY-MM-DD (jika tidak terlihat jelas, isi "").
3. Ekstrak rentang jam kegiatan berdasarkan waktu di foto/watermark dalam format "HH.MM s/d HH.MM" (misal jika foto pukul 08.43, estimasi durasi 30 menit menjadi "08.43 s/d 09.13").
4. Tentukan Shift kerja berdasarkan jam tersebut ("Pagi" untuk 05.00-11.59, "Siang" untuk 12.00-17.59, atau "Malam" untuk 18.00-04.59).
5. Buat "judul" kegiatan singkat berdasarkan foto dan kata kunci.
6. Buat "deskripsi" kegiatan satu paragraf padat, formal, baku (EYD), diawali kata kerja aktif (contoh: "Melaksanakan pengembalian telepon genggam...") yang menyelaraskan isi foto, kata kunci, RHK terpilih, dan Rencana Aksi-nya tanpa tanda bintang markdown.

Kembalikan HANYA JSON murni dengan struktur persis berikut:
{
  "id_rhk": "...",
  "judul": "...",
  "tanggal": "",
  "jam": "08.00 s/d 08.30",
  "shift": "Pagi",
  "kuantitas": 1,
  "deskripsi": "..."
}`;

    const response = UrlFetchApp.fetch(url, {
      method: "post",
      contentType: "application/json",
      payload: JSON.stringify({
        contents: [{
          parts: [
            { text: prompt },
            { inline_data: { mime_type: mimeType, data: base64Clean } }
          ]
        }],
        generationConfig: {
          responseMimeType: "application/json"
        }
      }),
      muteHttpExceptions: true
    });

    const json = JSON.parse(response.getContentText());
    if (json.candidates && json.candidates[0].content) {
      const rawText = json.candidates[0].content.parts[0].text.trim();
      const parsed = JSON.parse(rawText);
      return { success: true, mode: "gemini-vision", data: parsed };
    } else {
      throw new Error(json.error ? json.error.message : "Gagal menganalisis gambar.");
    }
  } catch (e) {
    return { success: false, message: "Gagal membaca gambar bukti: " + e.message };
  }
}