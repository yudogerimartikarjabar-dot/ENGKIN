import React, { useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Download,
  FileJson,
  FileSpreadsheet,
  Pencil,
  Plus,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  AnalyzedAttachment,
  ExcelAnalysisData,
  JenisRhk,
  MasterRHK,
  RealisasiKinerja,
  UserProfile,
} from '../types/ekinerja';
import {
  analyzeTabularRows,
  buildRhkExportRows,
  computeRhkProgress,
  parseImportedRhkEntries,
} from '../utils/ekinerjaLogic';
import { AttachmentUploaderCard } from './AttachmentUploaderCard';

interface RhkViewProps {
  currentUser: UserProfile;
  rhkList: MasterRHK[];
  realisasiList: RealisasiKinerja[];
  attachments: AnalyzedAttachment[];
  onSaveRhk: (payload: Omit<MasterRHK, 'ID_RHK'> & { ID_RHK?: string }) => void;
  onImportRhk: (entries: Omit<MasterRHK, 'ID_RHK'>[]) => { addedCount: number; updatedCount: number };
  onDeleteRhk: (idRhk: string) => void;
  onAttachExcel: (idRhk: string, analisisJson: string) => void;
  onAddAttachment: (attachment: AnalyzedAttachment) => void;
  onRemoveAttachment: (idLampiran: string) => void;
  onNotify: (message: string, isError?: boolean) => void;
}

export const RhkView: React.FC<RhkViewProps> = ({
  currentUser,
  rhkList,
  realisasiList,
  attachments,
  onSaveRhk,
  onImportRhk,
  onDeleteRhk,
  onAttachExcel,
  onAddAttachment,
  onRemoveAttachment,
  onNotify,
}) => {
  const myRhk = rhkList.filter((r) => r.ID_User === currentUser.ID_User);

  const [editingId, setEditingId] = useState<string>('');
  const [tahun, setTahun] = useState<number>(2026);
  const [jenis, setJenis] = useState<JenisRhk>('Utama');
  const [rencana, setRencana] = useState('');
  const [rencanaAksi, setRencanaAksi] = useState('');
  const [target, setTarget] = useState<number>(12);
  const [satuan, setSatuan] = useState('Laporan');
  const [excelTargetRhkId, setExcelTargetRhkId] = useState<string>('');

  useEffect(() => {
    if (myRhk.length && (!excelTargetRhkId || !myRhk.some((r) => r.ID_RHK === excelTargetRhkId))) {
      setExcelTargetRhkId(myRhk[0].ID_RHK);
    }
  }, [myRhk, excelTargetRhkId]);

  const resetForm = () => {
    setEditingId('');
    setTahun(2026);
    setJenis('Utama');
    setRencana('');
    setRencanaAksi('');
    setTarget(12);
    setSatuan('Laporan');
  };

  const handleEditClick = (rhk: MasterRHK) => {
    setEditingId(rhk.ID_RHK);
    setTahun(rhk.Periode_Tahun);
    setJenis(rhk.Jenis_RHK);
    setRencana(rhk.Rencana_Hasil_Kerja);
    setRencanaAksi(rhk.Rencana_Aksi);
    setTarget(rhk.Target_Kuantitas);
    setSatuan(rhk.Satuan);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveRhk({
      ID_RHK: editingId || undefined,
      ID_User: currentUser.ID_User,
      Periode_Tahun: Number(tahun),
      Jenis_RHK: jenis,
      Rencana_Hasil_Kerja: rencana.trim(),
      Rencana_Aksi: rencanaAksi.trim(),
      Target_Kuantitas: Number(target),
      Satuan: satuan.trim(),
      Analisis_Excel_JSON: '',
    });
    onNotify(editingId ? 'Target RHK berhasil diperbarui.' : 'Target RHK baru berhasil ditambahkan.');
    resetForm();
  };

  const handleExcelUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!excelTargetRhkId) {
      onNotify('Pilih target RHK terlebih dahulu.', true);
      return;
    }

    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const buffer = ev.target?.result;
        if (!(buffer instanceof ArrayBuffer)) {
          throw new Error('Format berkas tidak terbaca.');
        }
        const data = new Uint8Array(buffer);
        const workbook = XLSX.read(data, { type: 'array' });
        const firstSheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[firstSheetName];
        const jsonRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, { defval: '' });
        const analysis = analyzeTabularRows(jsonRows, file.name, firstSheetName);
        onAttachExcel(excelTargetRhkId, JSON.stringify(analysis));
        onNotify(`Analisis Excel "${file.name}" berhasil dilampirkan ke akhir laporan.`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal membaca file Excel.';
        onNotify(msg, true);
      }
      e.target.value = '';
    };
    reader.readAsArrayBuffer(file);
  };

  const handleLoadSampleExcel = () => {
    if (!excelTargetRhkId) {
      onNotify('Buat atau pilih target RHK terlebih dahulu.', true);
      return;
    }
    const sampleRows = [
      { No: 1, Asrama: 'Asrama Putra A', Kehadiran_Apel_Persen: 96, Pelanggaran_Ringan: 1, Skor_Kebersihan: 92 },
      { No: 2, Asrama: 'Asrama Putra B', Kehadiran_Apel_Persen: 94, Pelanggaran_Ringan: 2, Skor_Kebersihan: 89 },
      { No: 3, Asrama: 'Asrama Putri A', Kehadiran_Apel_Persen: 98, Pelanggaran_Ringan: 0, Skor_Kebersihan: 96 },
      { No: 4, Asrama: 'Asrama Putri B', Kehadiran_Apel_Persen: 97, Pelanggaran_Ringan: 1, Skor_Kebersihan: 94 },
    ];
    const analysis = analyzeTabularRows(sampleRows, 'Rekap_Disiplin_Asrama_Desember.xlsx', 'Rekap_Bulanan');
    onAttachExcel(excelTargetRhkId, JSON.stringify(analysis));
    onNotify('Contoh analisis data Excel berhasil dilampirkan ke akhir laporan.');
  };

  const handleExportRhkExcel = () => {
    if (!myRhk.length) {
      onNotify('Belum ada Master RHK untuk diekspor.', true);
      return;
    }
    const rows = buildRhkExportRows(myRhk);
    const worksheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Master_RHK');
    const today = new Date().toISOString().slice(0, 10);
    const fileName = `Master-RHK-Rencana-Aksi-${today}.xlsx`;
    XLSX.writeFile(workbook, fileName);
    onNotify(`Master RHK & Rencana Aksi berhasil diekspor ke ${fileName}.`);
  };

  const handleExportRhkJson = () => {
    if (!myRhk.length) {
      onNotify('Belum ada Master RHK untuk diekspor.', true);
      return;
    }
    const rows = buildRhkExportRows(myRhk);
    const blob = new Blob([JSON.stringify(rows, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const today = new Date().toISOString().slice(0, 10);
    const fileName = `Master-RHK-Rencana-Aksi-${today}.json`;
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onNotify(`Master RHK & Rencana Aksi berhasil diekspor ke ${fileName}.`);
  };

  const handleImportRhkFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const isJson = file.name.toLowerCase().endsWith('.json') || file.type === 'application/json';
    const reader = new FileReader();

    reader.onload = (ev) => {
      try {
        let rawInput: unknown;
        if (isJson) {
          const text = typeof ev.target?.result === 'string' ? ev.target.result : '';
          rawInput = JSON.parse(text);
        } else {
          const buffer = ev.target?.result;
          if (!(buffer instanceof ArrayBuffer)) {
            throw new Error('Berkas impor RHK tidak terbaca.');
          }
          const workbook = XLSX.read(new Uint8Array(buffer), { type: 'array' });
          const firstSheet = workbook.SheetNames[0];
          if (!firstSheet) {
            throw new Error('Sheet Excel kosong.');
          }
          rawInput = XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets[firstSheet], {
            defval: '',
          });
        }

        const entries = parseImportedRhkEntries(rawInput, currentUser.ID_User);
        const { addedCount, updatedCount } = onImportRhk(entries);
        onNotify(
          `Impor RHK selesai: ${addedCount} RHK baru ditambahkan, ${updatedCount} RHK diperbarui.`,
        );
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Gagal mengimpor berkas Master RHK & Rencana Aksi.';
        onNotify(msg, true);
      }
      e.target.value = '';
    };

    if (isJson) {
      reader.readAsText(file);
    } else {
      reader.readAsArrayBuffer(file);
    }
  };

  const selectedRhkForExcel = myRhk.find((r) => r.ID_RHK === excelTargetRhkId);
  let parsedExcel: ExcelAnalysisData | null = null;
  if (selectedRhkForExcel?.Analisis_Excel_JSON) {
    try {
      parsedExcel = JSON.parse(selectedRhkForExcel.Analisis_Excel_JSON) as ExcelAnalysisData;
    } catch {
      parsedExcel = null;
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
            Master Rencana Hasil Kerja (RHK) &amp; Rencana Aksi
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Kelola target SKP Utama dan Tambahan beserta Rencana Aksi serta dokumen analisis data dukung yang dilampirkan pada akhir laporan.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            data-testid="btn-export-rhk-excel"
            onClick={handleExportRhkExcel}
            className="bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-bold px-3.5 py-2.5 rounded-xl transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
            <span>Ekspor RHK (Excel)</span>
          </button>
          <button
            type="button"
            data-testid="btn-export-rhk-json"
            onClick={handleExportRhkJson}
            className="bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-bold px-3.5 py-2.5 rounded-xl transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <FileJson className="w-3.5 h-3.5 text-blue-900" aria-hidden="true" />
            <span>Ekspor RHK (JSON)</span>
          </button>
          <label className="bg-blue-900 hover:bg-blue-800 text-white text-xs font-bold px-3.5 py-2.5 rounded-xl transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer">
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Impor RHK (.xlsx / .json)</span>
            <input
              type="file"
              data-testid="input-import-rhk"
              accept=".xlsx,.xls,.csv,.json,application/json"
              aria-label="Impor Master RHK dan Rencana Aksi"
              onChange={handleImportRhkFile}
              className="sr-only"
            />
          </label>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Form Tambah / Edit RHK */}
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 h-fit"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Plus className="w-4 h-4 text-blue-900" aria-hidden="true" />
              <h3 className="text-sm font-extrabold text-slate-900">
                {editingId ? 'Edit Target RHK' : 'Tambah RHK & Rencana Aksi'}
              </h3>
            </div>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs font-semibold text-slate-500 hover:text-slate-800 flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Batal</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="rhkTahun" className="block text-xs font-bold text-slate-700 mb-1.5">
                Tahun Periode
              </label>
              <input
                id="rhkTahun"
                type="number"
                value={tahun}
                onChange={(e) => setTahun(Number(e.target.value))}
                required
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 font-mono tabular-nums focus:outline-none focus:border-blue-900"
              />
            </div>
            <div>
              <label htmlFor="rhkJenis" className="block text-xs font-bold text-slate-700 mb-1.5">
                Jenis RHK
              </label>
              <select
                id="rhkJenis"
                value={jenis}
                onChange={(e) => setJenis(e.target.value as JenisRhk)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:border-blue-900"
              >
                <option value="Utama">Utama</option>
                <option value="Tambahan">Tambahan</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="rhkRencana" className="block text-xs font-bold text-slate-700 mb-1.5">
              Rencana Hasil Kerja (RHK)
            </label>
            <textarea
              id="rhkRencana"
              rows={3}
              required
              value={rencana}
              onChange={(e) => setRencana(e.target.value)}
              placeholder="Contoh: Tersedianya Laporan Penerapan Disiplin dan Tata Tertib Asrama..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-blue-900"
            />
          </div>

          <div>
            <label htmlFor="rhkRencanaAksi" className="block text-xs font-bold text-slate-700 mb-1.5">
              Rencana Aksi Tiap RHK
            </label>
            <textarea
              id="rhkRencanaAksi"
              rows={2}
              required
              value={rencanaAksi}
              onChange={(e) => setRencanaAksi(e.target.value)}
              placeholder="Contoh: Melakukan pengawasan ketertiban, inspeksi kamar, dan apel pembinaan"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-blue-900"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="rhkTarget" className="block text-xs font-bold text-slate-700 mb-1.5">
                Target Kuantitas
              </label>
              <input
                id="rhkTarget"
                type="number"
                min={1}
                required
                value={target}
                onChange={(e) => setTarget(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 font-mono tabular-nums focus:outline-none focus:border-blue-900"
              />
            </div>
            <div>
              <label htmlFor="rhkSatuan" className="block text-xs font-bold text-slate-700 mb-1.5">
                Satuan
              </label>
              <input
                id="rhkSatuan"
                type="text"
                required
                value={satuan}
                onChange={(e) => setSatuan(e.target.value)}
                placeholder="Laporan / Kegiatan"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-blue-900"
              />
            </div>
          </div>

          <button
            type="submit"
            className="w-full bg-blue-900 hover:bg-blue-800 text-white font-bold py-3 px-4 rounded-xl text-sm transition flex items-center justify-center gap-2 cursor-pointer"
          >
            <Save className="w-4 h-4" aria-hidden="true" />
            <span>{editingId ? 'Simpan Perubahan RHK' : 'Simpan RHK & Rencana Aksi'}</span>
          </button>
        </form>

        {/* Daftar RHK */}
        <div className="lg:col-span-2 space-y-4">
          {!myRhk.length ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
              Belum ada target RHK. Silakan tambahkan target SKP dan Rencana Aksi pada formulir di samping.
            </div>
          ) : (
            myRhk.map((r, idx) => {
              const progress = computeRhkProgress(r, realisasiList);
              const hasExcel = Boolean(r.Analisis_Excel_JSON);
              return (
                <article
                  key={r.ID_RHK}
                  className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-semibold">
                      <span className="font-extrabold text-slate-900">RHK {idx + 1}</span>
                      <span aria-hidden="true">·</span>
                      <span>{r.Jenis_RHK}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{r.Periode_Tahun}</span>
                      {hasExcel && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-emerald-700 font-bold">Lampiran Excel Aktif</span>
                        </>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleEditClick(r)}
                        aria-label={`Edit RHK ${idx + 1}`}
                        className="p-2 rounded-lg text-slate-500 hover:text-blue-900 hover:bg-blue-50 transition cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteRhk(r.ID_RHK);
                          onNotify(`RHK ${idx + 1} dihapus.`);
                        }}
                        aria-label={`Hapus RHK ${idx + 1}`}
                        className="p-2 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50 transition cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <div>
                    <h4 className="font-bold text-slate-900 text-sm leading-snug">
                      {r.Rencana_Hasil_Kerja}
                    </h4>
                    <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                      <span className="font-bold text-slate-800">Rencana Aksi:</span> {r.Rencana_Aksi}
                    </p>
                  </div>

                  <div className="pt-2 border-t border-slate-100">
                    <div className="flex justify-between text-xs font-bold mb-1.5">
                      <span className="text-slate-600 font-mono tabular-nums">
                        Realisasi: {progress.realized} / {progress.target} {r.Satuan}
                      </span>
                      <span className="text-blue-900 font-mono tabular-nums">{progress.percentage}%</span>
                    </div>
                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-blue-900 rounded-full transition-all duration-300"
                        style={{ width: `${progress.percentage}%` }}
                      />
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </div>
      </div>

      {/* Multi-Format Attachment Uploader (Gambar, Excel, PDF, Word) */}
      <AttachmentUploaderCard
        currentUser={currentUser}
        attachments={attachments}
        selectedDate={new Date().toISOString().slice(0, 10)}
        onAddAttachment={onAddAttachment}
        onRemoveAttachment={onRemoveAttachment}
        onNotify={onNotify}
      />

      {/* Panel Upload & Analisis Excel Khusus RHK */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
            <FileSpreadsheet className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-base font-extrabold text-slate-900">
              Analisis Statistik Excel (.xlsx / .xls / .csv) per RHK
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              Unggah file Excel data pendukung untuk RHK tertentu. Hasil statistik otomatis disatukan pada halaman lampiran akhir setelah rekap seluruh laporan harian.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
          <div className="md:col-span-2">
            <label htmlFor="excelTargetRhk" className="block text-xs font-bold text-slate-700 mb-1.5">
              Pilih Target RHK
            </label>
            <select
              id="excelTargetRhk"
              value={excelTargetRhkId}
              onChange={(e) => setExcelTargetRhkId(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:border-blue-900"
            >
              {!myRhk.length ? (
                <option value="">-- Belum ada RHK --</option>
              ) : (
                myRhk.map((r, idx) => (
                  <option key={r.ID_RHK} value={r.ID_RHK}>
                    RHK {idx + 1}: {r.Rencana_Hasil_Kerja}
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <label className="cursor-pointer w-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-4 py-2.5 rounded-xl transition flex items-center justify-center gap-2 whitespace-nowrap">
              <Upload className="w-4 h-4" aria-hidden="true" />
              <span>Upload &amp; Analisis Excel</span>
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                aria-label="Upload dan Analisis Excel"
                onChange={handleExcelUpload}
                className="sr-only"
              />
            </label>
          </div>

          <div>
            <button
              type="button"
              onClick={handleLoadSampleExcel}
              className="w-full bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold px-4 py-2.5 rounded-xl transition whitespace-nowrap cursor-pointer"
            >
              Muat Contoh Data Excel
            </button>
          </div>
        </div>

        {parsedExcel && (
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-extrabold text-emerald-800">
                Lampiran Analisis: {parsedExcel.fileName} ({parsedExcel.totalRows} Baris Data)
              </p>
              <button
                type="button"
                onClick={() => {
                  onAttachExcel(excelTargetRhkId, '');
                  onNotify('Lampiran analisis Excel dihapus.');
                }}
                className="text-xs font-bold text-rose-700 hover:underline cursor-pointer"
              >
                Hapus Lampiran
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-white border border-slate-200">
                <p className="text-[11px] font-semibold text-slate-500">Total Record</p>
                <p className="text-base font-extrabold font-mono tabular-nums text-slate-900 mt-0.5">
                  {parsedExcel.totalRows} Baris
                </p>
              </div>
              <div className="p-3 rounded-xl bg-white border border-slate-200">
                <p className="text-[11px] font-semibold text-slate-500">Jumlah Kolom</p>
                <p className="text-base font-extrabold font-mono tabular-nums text-blue-900 mt-0.5">
                  {parsedExcel.headers.length} Kolom
                </p>
              </div>
              {parsedExcel.numericStats.slice(0, 2).map((ns) => (
                <div key={ns.kolom} className="p-3 rounded-xl bg-white border border-slate-200">
                  <p className="text-[11px] font-semibold text-slate-500 truncate">
                    Rata-rata {ns.kolom}
                  </p>
                  <p className="text-base font-extrabold font-mono tabular-nums text-emerald-700 mt-0.5">
                    {ns.rataRata.toLocaleString('id-ID')}
                  </p>
                </div>
              ))}
            </div>

            <p className="text-xs text-slate-700 leading-relaxed">{parsedExcel.insight}</p>
          </div>
        )}
      </section>
    </div>
  );
};
